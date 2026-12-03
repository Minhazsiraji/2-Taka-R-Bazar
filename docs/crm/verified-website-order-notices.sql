alter table public.crm_verified_customer_links add column notice_opted_in_at timestamptz;
create function private.crm_customer_notice_preference(p_channel text,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); l public.crm_verified_customer_links%rowtype;
begin
 if u is null or p_channel is null or p_channel not in ('whatsapp','messenger') then raise exception 'Invalid request' using errcode='42501';end if;
 select * into l from public.crm_verified_customer_links where profile_id=u and channel=p_channel and revoked_at is null for update;
 if l.id is null then return jsonb_build_object('linked',false,'enabled',false);end if;
 if p_enabled is not null then
  update public.crm_verified_customer_links set notice_opted_in_at=case when p_enabled then coalesce(notice_opted_in_at,now()) else null end where id=l.id returning * into l;
 end if;
 return jsonb_build_object('linked',true,'enabled',l.notice_opted_in_at is not null);
end $$;
revoke all on function private.crm_customer_notice_preference(text,boolean) from public,anon,authenticated;
grant execute on function private.crm_customer_notice_preference(text,boolean) to authenticated;
create function public.crm_customer_notice_preference(p_channel text,p_enabled boolean default null) returns jsonb
language sql security invoker set search_path='' as $$select private.crm_customer_notice_preference(p_channel,p_enabled)$$;
revoke all on function public.crm_customer_notice_preference(text,boolean) from public,anon,authenticated;
grant execute on function public.crm_customer_notice_preference(text,boolean) to authenticated;

create table public.crm_website_notice_attempts(
 id uuid primary key default gen_random_uuid(),
 source_kind text not null check(source_kind in ('order','quote')),
 source_id uuid not null,
 event text not null,
 revision text not null default '',
 profile_id uuid not null references public.profiles(id) on delete cascade,
 conversation_id uuid not null references public.crm_conversations(id) on delete cascade,
 actor_id uuid not null references auth.users(id),
 state text not null default 'prepared' check(state in ('prepared','accepted','rejected','uncertain','blocked')),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 unique(source_kind,source_id,event,revision)
);
create index crm_website_notice_profile on public.crm_website_notice_attempts(profile_id);
create index crm_website_notice_conversation on public.crm_website_notice_attempts(conversation_id);
create index crm_website_notice_actor on public.crm_website_notice_attempts(actor_id);
alter table public.crm_website_notice_attempts enable row level security;
revoke all on public.crm_website_notice_attempts from public,anon,authenticated;
grant select on public.crm_website_notice_attempts to authenticated,service_role;
create policy crm_website_notice_owner_read on public.crm_website_notice_attempts for select to authenticated using(private.has_role((select auth.uid()),'super_admin'));

create function private.crm_prepare_website_notice(p_source_kind text,p_source_id uuid,p_event text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype; q public.simple_sale_cycle_quotes%rowtype; customer uuid; conv uuid; rid uuid; message text; revision text:='';
begin
 if u is null or not private.has_role(u,'super_admin') then raise exception 'CRM access denied' using errcode='42501';end if;
 if p_source_kind='order' then
  select * into o from public.launch_orders where id=p_source_id and not is_test for share;
  if o.id is null then return jsonb_build_object('state','not_linked');end if;
  customer=o.customer_id;
  message=case
   when p_event='confirmed' and o.status='confirmed' and o.fulfillment_stage='awaiting_packing' then 'আপনার অর্ডার অনুমোদিত হয়েছে। মোট BDT '||o.total_amount::text||'।'
   when p_event='cancelled' and o.status='cancelled' then 'আপনার অর্ডার বাতিল হয়েছে।'
   when p_event='cod_selected' and o.status='confirmed' and o.fulfillment_stage='awaiting_packing' and o.payment_method='cod' then 'ক্যাশ অন ডেলিভারি নিশ্চিত হয়েছে।'
   when p_event='payment_verified' and o.status='confirmed' and o.payment_status='verified' and o.fulfillment_stage<>'delivered' then 'আপনার পেমেন্ট যাচাই হয়েছে।'
   when p_event='packing' and o.status='confirmed' and o.fulfillment_stage='packing' then 'আপনার অর্ডারের প্যাকিং চলছে।'
   when p_event='packed' and o.status='confirmed' and o.fulfillment_stage='packed' then 'আপনার অর্ডার প্রস্তুত হয়েছে।'
   when p_event='dispatched' and o.status='confirmed' and o.fulfillment_stage='dispatched' then case when o.fulfillment='pickup' then 'আপনার অর্ডার সংগ্রহের জন্য প্রস্তুত।' else 'আপনার অর্ডার ডেলিভারির জন্য পাঠানো হয়েছে।' end
   when p_event='delivered' and o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified' then 'আপনার অর্ডার সম্পন্ন হয়েছে। ধন্যবাদ!'
  end;
  if message is not null then message='2-TAKA-R-BAZAR · Order #'||upper(left(o.id::text,8))||E'\n'||message||E'\nhttps://2takarbazar.com/account/orders';end if;
 elsif p_source_kind='quote' then
  select * into q from public.simple_sale_cycle_quotes where id=p_source_id and not is_test for share;
  if q.id is null then return jsonb_build_object('state','not_linked');end if;
  customer=q.customer_id;
  if p_event='quote_ready' and q.status='quoted' and q.delivery_fee is not null and q.quoted_at is not null then
   revision=q.quoted_at::text;message='আপনার চূড়ান্ত মূল্য ও ডেলিভারি চার্জ প্রস্তুত। মোট BDT '||(q.product_total+q.delivery_fee)::text||'। অ্যাকাউন্টে দেখে গ্রহণ বা বাতিল করুন।';
  elsif p_event='payment_correction' and q.status='accepted' then
   select id::text into revision from public.simple_sale_payment_review_events where quote_id=q.id and action='request_correction' order by created_at desc,id desc limit 1;
   if revision is not null then message='আপনার পেমেন্টের তথ্য সংশোধন প্রয়োজন। অ্যাকাউন্টে নির্দেশনা দেখুন।';end if;
  elsif p_event='shared_verified' and q.status='verified' and q.order_id is not null then message='আপনার কমিউনিটি কেনাকাটার পেমেন্ট যাচাই হয়েছে এবং অর্ডার নিশ্চিত হয়েছে।';
  end if;
  if message is not null then message='2-TAKA-R-BAZAR · Quote #'||upper(left(q.id::text,8))||E'\n'||message||E'\nhttps://2takarbazar.com/account/commitments';end if;
 else return jsonb_build_object('state','invalid');end if;
 if message is null then return jsonb_build_object('state','stale');end if;
 if not exists(select 1 from public.crm_verified_customer_links where profile_id=customer and revoked_at is null and notice_opted_in_at is not null) then return jsonb_build_object('state','not_enabled');end if;
 select c.id into conv from public.crm_verified_customer_links l join public.crm_identities i on i.id=l.identity_id and i.channel=l.channel join public.crm_conversations c on c.identity_id=i.id and c.state='open'
 where l.profile_id=customer and l.revoked_at is null and l.notice_opted_in_at is not null and i.verified_at is not null and i.external_id ~ '^[0-9]+$'
 and ((i.channel='whatsapp' and i.account_key='1285058724701694') or (i.channel='messenger' and i.account_key='222348314286085'))
 and exists(select 1 from public.crm_messages m where m.conversation_id=c.id and m.direction='inbound' and not m.is_test and m.occurred_at between now()-interval '23 hours 55 minutes' and now())
 order by case i.channel when 'whatsapp' then 0 else 1 end,c.id limit 1;
 if conv is null then return jsonb_build_object('state','window_closed');end if;
 rid=gen_random_uuid();
 insert into public.crm_website_notice_attempts(id,source_kind,source_id,event,revision,profile_id,conversation_id,actor_id)
 values(rid,p_source_kind,p_source_id,p_event,revision,customer,conv,u) on conflict(source_kind,source_id,event,revision) do nothing;
 if not found then return jsonb_build_object('state','duplicate');end if;
 return jsonb_build_object('state','prepared','id',rid,'conversation',conv,'text',message);
end $$;
revoke all on function private.crm_prepare_website_notice(text,uuid,text) from public,anon,authenticated;
grant execute on function private.crm_prepare_website_notice(text,uuid,text) to authenticated;
create function public.crm_prepare_website_notice(p_source_kind text,p_source_id uuid,p_event text) returns jsonb
language sql security invoker set search_path='' as $$select private.crm_prepare_website_notice(p_source_kind,p_source_id,p_event)$$;
revoke all on function public.crm_prepare_website_notice(text,uuid,text) from public,anon,authenticated;
grant execute on function public.crm_prepare_website_notice(text,uuid,text) to authenticated;

create function private.crm_finish_website_notice(p_id uuid,p_state text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not private.has_role(auth.uid(),'super_admin') or p_state is null or p_state not in ('accepted','rejected','uncertain','blocked') then raise exception 'Denied' using errcode='42501';end if;
 update public.crm_website_notice_attempts a set state=case
 when exists(select 1 from public.crm_outbound_requests r where r.id=a.id and r.conversation_id=a.conversation_id and r.state='accepted') then 'accepted'
 when exists(select 1 from public.crm_outbound_requests r where r.id=a.id and r.conversation_id=a.conversation_id and r.state='rejected') then 'rejected'
 when exists(select 1 from public.crm_outbound_requests r where r.id=a.id and r.conversation_id=a.conversation_id and r.state in ('sending','uncertain')) or p_state='accepted' then 'uncertain' else p_state end,finished_at=now()
 where a.id=p_id and a.actor_id=auth.uid() and a.state='prepared';
end $$;
revoke all on function private.crm_finish_website_notice(uuid,text) from public,anon,authenticated;
grant execute on function private.crm_finish_website_notice(uuid,text) to authenticated;
create function public.crm_finish_website_notice(p_id uuid,p_state text) returns void
language sql security invoker set search_path='' as $$select private.crm_finish_website_notice(p_id,p_state)$$;
revoke all on function public.crm_finish_website_notice(uuid,text) from public,anon,authenticated;
grant execute on function public.crm_finish_website_notice(uuid,text) to authenticated;

-- Recheck active consent at the final provider claim; preserve ordinary manual replies.
do $$
declare d text; needle text:=' perform pg_advisory_xact_lock(hashtextextended(p_conversation::text,71544));';
begin
 select pg_get_functiondef('public.crm_claim_reply(uuid,uuid,uuid,text,text)'::regprocedure) into d;
 if position(needle in d)=0 then raise exception 'Reply claim definition changed';end if;
 d=replace(d,needle,needle||E'\n if exists(select 1 from public.crm_website_notice_attempts a where a.id=p_id) and not exists(select 1 from public.crm_website_notice_attempts a join public.crm_conversations c on c.id=a.conversation_id join public.crm_verified_customer_links l on l.identity_id=c.identity_id and l.profile_id=a.profile_id where a.id=p_id and a.actor_id=p_actor and a.conversation_id=p_conversation and a.state=''prepared'' and l.revoked_at is null and l.notice_opted_in_at is not null) then return false;end if;');
 execute d;
end $$;
