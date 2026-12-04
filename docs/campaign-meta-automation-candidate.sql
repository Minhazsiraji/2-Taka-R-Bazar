-- Qualification candidate only. Apply on isolated staging before release.
-- Existing claims are preserved; campaign server events share the same primary key.
begin;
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
create function private.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype;
begin
 if u is null or p_ip is null or p_agent is null or char_length(p_agent) not between 1 and 1024 then return false;end if;
 if p_fbp is not null and p_fbp !~ '^fb[.]1[.][0-9]{10,16}[.][A-Za-z0-9._-]{1,200}$' then return false;end if;
 if p_fbc is not null and p_fbc !~ '^fb[.]1[.][0-9]{10,16}[.][A-Za-z0-9._-]{1,200}$' then return false;end if;
 select * into o from public.launch_orders where id=p_order and customer_id=u and campaign_order and not is_test and status='requested' and created_at between now()-interval '2 minutes' and now() for share;
 if not found or exists(select 1 from private.commerce_uat_customer_fixtures where actor_id=u) or exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null)) then return false;end if;
 insert into private.meta_campaign_measurement(order_id,customer_id,client_ip,client_agent,fbp,fbc) values(o.id,u,p_ip,p_agent,p_fbp,p_fbc) on conflict do nothing;
 return found;
end $$;
create function public.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text) returns boolean
language sql security invoker set search_path='' as $$select private.meta_campaign_register(p_order,p_ip,p_agent,p_fbp,p_fbc)$$;
revoke all on function private.meta_campaign_register(uuid,inet,text,text,text),public.meta_campaign_register(uuid,inet,text,text,text) from public,anon,authenticated;
grant execute on function private.meta_campaign_register(uuid,inet,text,text,text),public.meta_campaign_register(uuid,inet,text,text,text) to authenticated;
create function private.meta_campaign_revoke() returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign-in required';end if;
 update private.meta_campaign_measurement set revoked_at=now(),client_ip=null,client_agent=null,fbp=null,fbc=null where customer_id=auth.uid() and revoked_at is null;
end $$;
create function public.meta_campaign_revoke() returns void language sql security invoker set search_path='' as $$select private.meta_campaign_revoke()$$;
revoke all on function private.meta_campaign_revoke(),public.meta_campaign_revoke() from public,anon,authenticated;
grant execute on function private.meta_campaign_revoke(),public.meta_campaign_revoke() to authenticated;
create function private.meta_campaign_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; eid uuid; ids jsonb;
begin
 -- Remove expired matching context without removing the audit or deduplication record.
 update private.meta_campaign_measurement set client_ip=null,client_agent=null,fbp=null,fbc=null where expires_at<=now() and client_agent is not null;
 select c.order_id,c.client_ip,c.client_agent,c.fbp,c.fbc,e.event_name,e.event_time,o.total_amount into r
 from private.meta_campaign_measurement c join public.launch_orders o on o.id=c.order_id and o.customer_id=c.customer_id
 cross join lateral (values ('Lead'::text,o.created_at),('Purchase'::text,case when o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified' and o.delivery_fee is not null and o.subtotal+o.delivery_fee=o.total_amount and o.total_amount>0 then (select min(f.created_at) from public.launch_fulfillment_events f where f.order_id=o.id and f.action='delivered') end)) e(event_name,event_time)
 join private.meta_conversion_release release on release.singleton
 where c.revoked_at is null and c.expires_at>now() and c.client_agent is not null and c.client_ip is not null and o.campaign_order and not o.is_test and o.status in ('requested','confirmed')
 and not exists(select 1 from private.commerce_uat_customer_fixtures f where f.actor_id=o.customer_id)
 and not exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null))
 and (select count(*) from public.launch_order_items i where i.order_id=o.id) between 1 and 6
 and e.event_time between greatest(release.enabled_from,now()-interval '7 days') and now()
 and not exists(select 1 from private.meta_conversion_claims x where x.order_id=o.id and x.event_name=e.event_name)
 order by e.event_time,c.order_id,e.event_name limit 1 for update of c skip locked;
 if not found then return null;end if;
 select jsonb_agg(i.product_id order by i.product_id) into ids from public.launch_order_items i where i.order_id=r.order_id;
 insert into private.meta_conversion_claims(order_id,event_name,delivery_state) values(r.order_id,r.event_name,'claimed') on conflict do nothing returning event_id into eid;
 if eid is null then return null;end if;
 return jsonb_build_object('event_id',eid,'event_name',r.event_name,'event_time',floor(extract(epoch from r.event_time))::bigint,'content_ids',ids,'value',case when r.event_name='Purchase' then r.total_amount end,'user_data',jsonb_strip_nulls(jsonb_build_object('client_ip_address',host(r.client_ip),'client_user_agent',r.client_agent,'fbp',r.fbp,'fbc',r.fbc)));
end $$;
create function private.meta_campaign_finish(p_event_id uuid,p_state text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_state is null or p_state not in ('accepted','rejected','uncertain','cancelled') then raise exception 'Invalid receipt state';end if;
 update private.meta_conversion_claims set delivery_state=p_state,finished_at=now() where event_id=p_event_id and delivery_state='claimed';
 return found;
end $$;
create function private.meta_campaign_permitted(p_event_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.meta_conversion_claims x join private.meta_campaign_measurement c on c.order_id=x.order_id where x.event_id=p_event_id and x.delivery_state='claimed' and c.revoked_at is null and c.expires_at>now())
$$;
create function public.meta_campaign_claim() returns jsonb language sql security invoker set search_path='' as $$select private.meta_campaign_claim()$$;
create function public.meta_campaign_finish(p_event_id uuid,p_state text) returns boolean language sql security invoker set search_path='' as $$select private.meta_campaign_finish(p_event_id,p_state)$$;
create function public.meta_campaign_permitted(p_event_id uuid) returns boolean language sql stable security invoker set search_path='' as $$select private.meta_campaign_permitted(p_event_id)$$;
revoke all on function private.meta_campaign_claim(),public.meta_campaign_claim(),private.meta_campaign_finish(uuid,text),public.meta_campaign_finish(uuid,text),private.meta_campaign_permitted(uuid),public.meta_campaign_permitted(uuid) from public,anon,authenticated;
grant execute on function private.meta_campaign_claim(),public.meta_campaign_claim(),private.meta_campaign_finish(uuid,text),public.meta_campaign_finish(uuid,text),private.meta_campaign_permitted(uuid),public.meta_campaign_permitted(uuid) to service_role;
-- Disable the browser-session conversion path only for campaign orders at coordinated cutover.
create or replace function public.meta_claim_order_event(p_order uuid,p_event text) returns jsonb
language sql security invoker set search_path='' as $$
select case when exists(select 1 from public.launch_orders where id=p_order and customer_id=auth.uid() and campaign_order) then null::jsonb else private.meta_claim_order_event(p_order,p_event) end
$$;
create or replace function private.meta_claim_order_event(p_order uuid,p_event text) returns jsonb
language plpgsql security definer set search_path='' as $
declare u uuid:=auth.uid(); o public.launch_orders%rowtype; t timestamptz; start_at timestamptz; eid uuid; ids jsonb;
begin
 if u is null or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
 select enabled_from into start_at from private.meta_conversion_release where singleton;
 select * into o from public.launch_orders where id=p_order and customer_id=u and not is_test and not campaign_order for share;
 if not found or o.status not in ('requested','confirmed') then return null; end if;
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
end $;
commit;
