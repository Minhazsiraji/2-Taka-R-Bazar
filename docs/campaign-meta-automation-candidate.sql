-- Consent-gated checkout and CRM transition dispatch. No historical backfill.
create table private.meta_campaign_dispatch_config(singleton boolean primary key default true check(singleton), key_sha256 text not null check(key_sha256 ~ '^[a-f0-9]{64}$'), enabled boolean not null default false);
alter table private.meta_campaign_dispatch_config enable row level security;
revoke all on private.meta_campaign_dispatch_config from public,anon,authenticated;
create function private.meta_campaign_authorized(p_key text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(char_length(p_key)=64 and exists(select 1 from private.meta_campaign_dispatch_config where singleton and enabled and key_sha256=encode(sha256(convert_to(p_key,'UTF8')),'hex')),false)
$$;
revoke all on function private.meta_campaign_authorized(text) from public,anon,authenticated;
create table private.meta_campaign_measurement (
 order_id uuid primary key references public.launch_orders(id) on delete cascade,
 customer_id uuid not null,
 consented_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '30 days',
 revoked_at timestamptz,
 client_ip inet,
 client_agent text,
 fbp text,
 fbc text
);
alter table private.meta_campaign_measurement enable row level security;
revoke all on private.meta_campaign_measurement from public,anon,authenticated;
alter table private.meta_conversion_claims add column delivery_state text not null default 'legacy_unknown' check(delivery_state in ('legacy_unknown','claimed','accepted','rejected','uncertain','cancelled'));
alter table private.meta_conversion_claims add column finished_at timestamptz;
alter table private.meta_conversion_claims add column claimed_by uuid;
create function private.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype;
begin
 if not private.meta_campaign_authorized(p_key) or u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or p_ip is null or p_agent is null or char_length(p_agent) not between 1 and 1024 then return false;end if;
 if p_fbp is not null and p_fbp !~ '^fb[.]1[.][0-9]{10,16}[.][A-Za-z0-9._-]{1,200}$' then return false;end if;
 if p_fbc is not null and p_fbc !~ '^fb[.]1[.][0-9]{10,16}[.][A-Za-z0-9._-]{1,200}$' then return false;end if;
 select * into o from public.launch_orders where id=p_order and customer_id=u and campaign_order and not is_test and status='requested' and created_at between now()-interval '2 minutes' and now() for share;
 if not found or exists(select 1 from private.commerce_uat_customer_fixtures where actor_id=u) or exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null)) then return false;end if;
 insert into private.meta_campaign_measurement(order_id,customer_id,client_ip,client_agent,fbp,fbc) values(o.id,u,p_ip,p_agent,p_fbp,p_fbc) on conflict do nothing;
 return found;
end $$;
create function public.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text,p_key text) returns boolean
language sql security invoker set search_path='' as $$select private.meta_campaign_register(p_order,p_ip,p_agent,p_fbp,p_fbc,p_key)$$;
revoke all on function private.meta_campaign_register(uuid,inet,text,text,text,text),public.meta_campaign_register(uuid,inet,text,text,text,text) from public,anon,authenticated;
grant execute on function private.meta_campaign_register(uuid,inet,text,text,text,text),public.meta_campaign_register(uuid,inet,text,text,text,text) to authenticated;
create function private.meta_campaign_revoke() returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign-in required';end if;
 update private.meta_campaign_measurement set revoked_at=now(),client_ip=null,client_agent=null,fbp=null,fbc=null where customer_id=auth.uid() and revoked_at is null;
end $$;
create function public.meta_campaign_revoke() returns void language sql security invoker set search_path='' as $$select private.meta_campaign_revoke()$$;
revoke all on function private.meta_campaign_revoke(),public.meta_campaign_revoke() from public,anon,authenticated;
grant execute on function private.meta_campaign_revoke(),public.meta_campaign_revoke() to authenticated;
create function private.meta_campaign_claim_order(p_order uuid,p_event text,p_key text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r record; eid uuid; ids jsonb; owner boolean;
begin
 if not private.meta_campaign_authorized(p_key) or u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
 owner=private.has_role(u,'super_admin');
 select c.order_id,c.client_ip,c.client_agent,c.fbp,c.fbc,e.event_time,o.total_amount into r
 from private.meta_campaign_measurement c join public.launch_orders o on o.id=c.order_id and o.customer_id=c.customer_id
 cross join lateral (select case when p_event='Lead' then o.created_at when o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified' and o.delivery_fee is not null and o.subtotal+o.delivery_fee=o.total_amount and o.total_amount>0 then (select min(f.created_at) from public.launch_fulfillment_events f where f.order_id=o.id and f.action='delivered') end as event_time) e
 join private.meta_conversion_release release on release.singleton
 where o.id=p_order and (owner or (p_event='Lead' and o.customer_id=u))
 and c.revoked_at is null and c.expires_at>now() and c.client_agent is not null and c.client_ip is not null and o.campaign_order and not o.is_test and o.status in ('requested','confirmed')
 and not exists(select 1 from private.commerce_uat_customer_fixtures f where f.actor_id=o.customer_id)
 and not exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null))
 and (select count(*) from public.launch_order_items i where i.order_id=o.id) between 1 and 6
 and e.event_time between greatest(release.enabled_from,now()-interval '7 days') and now()
 for update of c;
 if not found then return null;end if;
 select jsonb_agg(i.product_id order by i.product_id) into ids from public.launch_order_items i where i.order_id=r.order_id;
 insert into private.meta_conversion_claims(order_id,event_name,delivery_state,claimed_by) values(r.order_id,p_event,'claimed',u) on conflict do nothing returning event_id into eid;
 if eid is null then return null;end if;
 return jsonb_build_object('event_id',eid,'event_name',p_event,'event_time',floor(extract(epoch from r.event_time))::bigint,'content_ids',ids,'value',case when p_event='Purchase' then r.total_amount end,'user_data',jsonb_strip_nulls(jsonb_build_object('client_ip_address',host(r.client_ip),'client_user_agent',r.client_agent,'fbp',r.fbp,'fbc',r.fbc)));
end $$;
create function private.meta_campaign_finish(p_event_id uuid,p_state text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not private.meta_campaign_authorized(p_key) or auth.uid() is null or p_state is null or p_state not in ('accepted','rejected','uncertain','cancelled') then return false;end if;
 update private.meta_conversion_claims set delivery_state=p_state,finished_at=now() where event_id=p_event_id and delivery_state='claimed' and claimed_by=auth.uid();
 return found;
end $$;
create function private.meta_campaign_permitted(p_event_id uuid,p_key text) returns boolean
language sql stable security definer set search_path='' as $$
 select private.meta_campaign_authorized(p_key) and exists(select 1 from private.meta_conversion_claims x join private.meta_campaign_measurement c on c.order_id=x.order_id where x.event_id=p_event_id and x.claimed_by=auth.uid() and x.delivery_state='claimed' and c.revoked_at is null and c.expires_at>now())
$$;
create function private.meta_campaign_order_status(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare o public.launch_orders%rowtype; c private.meta_campaign_measurement%rowtype; result jsonb;
begin
 if auth.uid() is null or not private.has_role(auth.uid(),'super_admin') then raise exception 'Owner access required';end if;
 select * into o from public.launch_orders where id=p_order and campaign_order and not is_test;
 if not found then return jsonb_build_object('eligibility','excluded');end if;
 select * into c from private.meta_campaign_measurement where order_id=o.id;
 select coalesce(jsonb_object_agg(event_name,case when delivery_state='claimed' and claimed_at<now()-interval '5 minutes' then 'uncertain' else delivery_state end),'{}'::jsonb) into result from private.meta_conversion_claims where order_id=o.id;
 return result||jsonb_build_object('eligibility',case when c.order_id is null then 'no_recorded_order_consent' when c.revoked_at is not null then 'withdrawn' when c.expires_at<=now() then 'expired' else 'consented' end,'purchase_eligible',o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified');
end $$;
create function public.meta_campaign_claim_order(p_order uuid,p_event text,p_key text) returns jsonb language sql security invoker set search_path='' as $$select private.meta_campaign_claim_order(p_order,p_event,p_key)$$;
create function public.meta_campaign_finish(p_event_id uuid,p_state text,p_key text) returns boolean language sql security invoker set search_path='' as $$select private.meta_campaign_finish(p_event_id,p_state,p_key)$$;
create function public.meta_campaign_permitted(p_event_id uuid,p_key text) returns boolean language sql stable security invoker set search_path='' as $$select private.meta_campaign_permitted(p_event_id,p_key)$$;
create function public.meta_campaign_order_status(p_order uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.meta_campaign_order_status(p_order)$$;
revoke all on function private.meta_campaign_claim_order(uuid,text,text),public.meta_campaign_claim_order(uuid,text,text),private.meta_campaign_finish(uuid,text,text),public.meta_campaign_finish(uuid,text,text),private.meta_campaign_permitted(uuid,text),public.meta_campaign_permitted(uuid,text),private.meta_campaign_order_status(uuid),public.meta_campaign_order_status(uuid) from public,anon,authenticated;
grant execute on function private.meta_campaign_claim_order(uuid,text,text),public.meta_campaign_claim_order(uuid,text,text),private.meta_campaign_finish(uuid,text,text),public.meta_campaign_finish(uuid,text,text),private.meta_campaign_permitted(uuid,text),public.meta_campaign_permitted(uuid,text),private.meta_campaign_order_status(uuid),public.meta_campaign_order_status(uuid) to authenticated;
-- Expire matching context without changing claim IDs or order facts.
create function private.meta_campaign_cleanup() returns void language sql security definer set search_path='' as $$
 update private.meta_campaign_measurement set client_ip=null,client_agent=null,fbp=null,fbc=null where expires_at<=now() and client_agent is not null
$$;
revoke all on function private.meta_campaign_cleanup() from public,anon,authenticated;

create or replace function private.meta_claim_order_event(p_order uuid,p_event text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype; t timestamptz; start_at timestamptz; eid uuid; ids jsonb;
begin
 if u is null or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
 select enabled_from into start_at from private.meta_conversion_release where singleton;
 select * into o from public.launch_orders where id=p_order and customer_id=u and not is_test for share;
 if not found or o.status not in ('requested','confirmed') then return null; end if;
 if exists(select 1 from private.meta_campaign_measurement c where c.order_id=o.id) then return null;end if;
 if exists(select 1 from private.commerce_uat_customer_fixtures where actor_id=u) then return null;end if;
 if exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and p.is_demo) then return null;end if;
 select jsonb_agg(distinct i.product_id) into ids from public.launch_order_items i where i.order_id=o.id;
 if ids is null or jsonb_array_length(ids)>20 then return null;end if;
 -- A pre-settlement shared commitment is not an order. A verified final shared quote is.
 if exists(select 1 from public.launch_order_items i join public.simple_sale_offers s on s.id=i.offer_id where i.order_id=o.id and s.kind in ('GROUP_DEAL','COMMUNITY_POOL')) and not exists(select 1 from public.simple_sale_cycle_quotes q where q.order_id=o.id and q.customer_id=u and q.status='verified' and not q.is_test) then return null;end if;
 if p_event='Lead' then
  t=o.created_at;
 else
  if o.status<>'confirmed' or o.payment_status<>'verified' or o.fulfillment_stage<>'delivered' or o.delivery_fee is null or o.total_amount<=0 or o.subtotal+o.delivery_fee<>o.total_amount then return null;end if;
  select min(e.created_at) into t from public.launch_fulfillment_events e where e.order_id=o.id and e.action='delivered';
 end if;
 if t is null or start_at is null or t<start_at or t<now()-interval '7 days' or t>now() then return null;end if;
 insert into private.meta_conversion_claims(order_id,event_name) values(o.id,p_event) on conflict do nothing returning event_id into eid;
 if eid is null then return null;end if;
 return jsonb_build_object('event_id',eid,'event_time',floor(extract(epoch from t))::bigint,'content_ids',ids,'value',case when p_event='Purchase' then o.total_amount else null end);
end $$;
