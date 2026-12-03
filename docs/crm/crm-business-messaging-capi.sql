-- Restricted social attribution and one claim per qualified lead / paid delivered order.
create table private.crm_capi_referrals(
 identity_id uuid primary key references public.crm_identities(id) on delete cascade,
 waba_id text not null check(waba_id ~ '^[0-9]{1,32}$'),
 click_id text not null check(length(click_id) between 1 and 512),
 ad_id text,
 occurred_at timestamptz not null
);
alter table private.crm_capi_referrals enable row level security;
revoke all on private.crm_capi_referrals from public,anon,authenticated;
create table public.crm_capi_events(
 id uuid primary key default gen_random_uuid(),
 source_id uuid not null,
 event_name text not null check(event_name in ('LeadSubmitted','Purchase')),
 channel text not null check(channel in ('messenger','whatsapp')),
 state text not null default 'sending' check(state in ('sending','accepted','rejected','uncertain')),
 event_time timestamptz not null,
 actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 unique(source_id,event_name)
);
create index crm_capi_events_actor_idx on public.crm_capi_events(actor_id);
alter table public.crm_capi_events enable row level security;
revoke all on public.crm_capi_events from public,anon,authenticated;
grant select on public.crm_capi_events to authenticated;
create policy crm_capi_owner_read on public.crm_capi_events for select to authenticated using(private.has_role((select auth.uid()),'super_admin'));
-- Only signed inbound webhook service can supply referrals; retain no ad text or media.
create function public.crm_capture_capi_referral(p_account text,p_sender text,p_message text,p_waba text,p_click text,p_ad text) returns boolean
language plpgsql security definer set search_path='' as $$
declare i uuid; t timestamptz;
begin
 if p_account is distinct from '1285058724701694' or p_waba is distinct from '28040959395587095' or coalesce(p_click,'') !~ '^[A-Za-z0-9._~-]{1,512}$' then return false;end if;
 select x.id,m.occurred_at into i,t from public.crm_identities x join public.crm_conversations c on c.identity_id=x.id join public.crm_messages m on m.conversation_id=c.id where x.channel='whatsapp' and x.account_key=p_account and x.external_id=p_sender and x.verified_at is not null and m.provider_message_id=p_message and m.direction='inbound' and not m.is_test;
 if i is null or t<now()-interval '7 days' or t>now()+interval '1 minute' then return false;end if;
 insert into private.crm_capi_referrals(identity_id,waba_id,click_id,ad_id,occurred_at) values(i,p_waba,p_click,case when p_ad~'^[0-9]{1,32}$' then p_ad else null end,t)
 on conflict(identity_id) do update set waba_id=excluded.waba_id,click_id=excluded.click_id,ad_id=excluded.ad_id,occurred_at=excluded.occurred_at where private.crm_capi_referrals.occurred_at<excluded.occurred_at;
 return true;
end $$;
revoke all on function public.crm_capture_capi_referral(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.crm_capture_capi_referral(text,text,text,text,text,text) to service_role;
-- Customer's own chat reply must follow the explicit measurement disclosure.
create function private.crm_capi_claim(p_source uuid,p_event text,p_channel text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); l public.crm_leads%rowtype; o public.crm_manual_orders%rowtype; i public.crm_identities%rowtype; r private.crm_capi_referrals%rowtype; v uuid; t timestamptz; consent_at timestamptz; choice text; notice_at timestamptz; eid uuid; ud jsonb; cd jsonb:='{}'::jsonb;
begin
 if actor is null or not private.has_role(actor,'super_admin') then raise exception 'Denied' using errcode='42501';end if;
 if p_event='LeadSubmitted' then
  select * into l from public.crm_leads where id=p_source and not is_test and capture_method='provider' and stage in ('qualified','awaiting_commitment','awaiting_confirmation','awaiting_payment');
  if l.id is null then return jsonb_build_object('state','not_qualified');end if;t=l.updated_at;
 elsif p_event='Purchase' then
  select * into o from public.crm_manual_orders where id=p_source and not is_test and status='delivered' and payment_status='verified' and total_amount>0 and subtotal+delivery_fee=total_amount;
  if o.id is null or o.lead_id is null then return jsonb_build_object('state','not_qualified');end if;
  select * into l from public.crm_leads where id=o.lead_id and not is_test and capture_method='provider' and source=o.source;
  if l.id is null then return jsonb_build_object('state','not_qualified');end if;
  select min(occurred_at) into t from public.crm_manual_order_events where order_id=o.id and action='delivered';
  cd=jsonb_build_object('currency','BDT','value',o.total_amount);
 else return jsonb_build_object('state','invalid');end if;
 if t is null or t<now()-interval '7 days' or t>now() or l.source is distinct from p_channel then return jsonb_build_object('state','stale');end if;
 select x.* into i from public.crm_identities x where x.contact_id=l.contact_id and x.channel=p_channel and x.verified_at is not null and ((x.channel='messenger' and x.account_key='222348314286085') or (x.channel='whatsapp' and x.account_key='1285058724701694')) order by x.id limit 1;
 if i.id is null or (select count(*) from public.crm_identities x where x.contact_id=l.contact_id and x.channel=p_channel and x.verified_at is not null)<>1 then return jsonb_build_object('state','no_identity');end if;
 select id into v from public.crm_conversations where identity_id=i.id;
 select upper(btrim(body)),occurred_at into choice,consent_at from public.crm_messages where conversation_id=v and direction='inbound' and not is_test and upper(btrim(body)) in ('2TBR ADS ALLOW','2TBR ADS STOP') and occurred_at<=now() order by occurred_at desc,id desc limit 1;
 if choice is distinct from '2TBR ADS ALLOW' or consent_at>t then return jsonb_build_object('state','no_consent');end if;
 select max(occurred_at) into notice_at from public.crm_messages where conversation_id=v and direction='outbound' and not is_test and body='Optional: 2TBR can share your messaging identifier, hashed mobile number when verified, and qualified enquiry or paid order value with Meta to measure ads. Reply 2TBR ADS ALLOW to agree, or 2TBR ADS STOP to withdraw. Shopping and support do not depend on agreement. Privacy: https://2takarbazar.com/privacy' and occurred_at<=consent_at;
 if notice_at is null then return jsonb_build_object('state','no_disclosure');end if;
 if p_channel='messenger' then
  if i.external_id!~'^[0-9]{1,64}$' then return jsonb_build_object('state','no_identity');end if;
  ud=jsonb_build_object('page_id',i.account_key,'page_scoped_user_id',i.external_id);
 else
  select * into r from private.crm_capi_referrals where identity_id=i.id and occurred_at<=t and occurred_at>=t-interval '7 days';
  if r.identity_id is null then return jsonb_build_object('state','no_ad_click');end if;
  ud=jsonb_build_object('whatsapp_business_account_id',r.waba_id,'ctwa_clid',r.click_id);
  if i.external_id~'^8801[3-9][0-9]{8}$' then ud=ud||jsonb_build_object('ph',jsonb_build_array(encode(sha256(convert_to(i.external_id,'UTF8')),'hex')));end if;
 end if;
 insert into public.crm_capi_events(source_id,event_name,channel,event_time,actor_id) values(p_source,p_event,p_channel,t,actor) on conflict do nothing returning id into eid;
 if eid is null then return jsonb_build_object('state','duplicate');end if;
 return jsonb_build_object('state','claimed','id',eid,'event',jsonb_build_object('event_name',p_event,'event_id',eid,'event_time',floor(extract(epoch from t))::bigint,'action_source','business_messaging','messaging_channel',p_channel,'user_data',ud,'custom_data',cd));
end $$;
revoke all on function private.crm_capi_claim(uuid,text,text) from public,anon,authenticated;
grant execute on function private.crm_capi_claim(uuid,text,text) to authenticated;
create function public.crm_capi_claim(p_source uuid,p_event text,p_channel text) returns jsonb
language sql security invoker set search_path='' as $$select private.crm_capi_claim(p_source,p_event,p_channel)$$;
revoke all on function public.crm_capi_claim(uuid,text,text) from public,anon,authenticated;
grant execute on function public.crm_capi_claim(uuid,text,text) to authenticated;
create function private.crm_capi_finish(p_id uuid,p_state text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.has_role(auth.uid(),'super_admin') or p_state not in ('accepted','rejected','uncertain') then raise exception 'Denied' using errcode='42501';end if;
 update public.crm_capi_events set state=p_state,finished_at=now() where id=p_id and actor_id=auth.uid() and state='sending';
end $$;
revoke all on function private.crm_capi_finish(uuid,text) from public,anon,authenticated;
grant execute on function private.crm_capi_finish(uuid,text) to authenticated;
create function public.crm_capi_finish(p_id uuid,p_state text) returns void language sql security invoker set search_path='' as $$select private.crm_capi_finish(p_id,p_state)$$;
revoke all on function public.crm_capi_finish(uuid,text) from public,anon,authenticated;
grant execute on function public.crm_capi_finish(uuid,text) to authenticated;
