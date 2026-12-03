-- Consent-gated customer-session conversions. No browser-supplied amount or event ID.
-- An attempt is a durable at-most-once claim, not a provider receipt.
create table private.meta_conversion_claims(
 order_id uuid not null references public.launch_orders(id) on delete cascade,
 event_name text not null check(event_name in ('Lead','Purchase')),
 event_id uuid not null unique default gen_random_uuid(),
 claimed_at timestamptz not null default now(),
 primary key(order_id,event_name)
);
alter table private.meta_conversion_claims enable row level security;
revoke all on private.meta_conversion_claims from public,anon,authenticated;
create table private.meta_conversion_release(
 singleton boolean primary key default true check(singleton),
 enabled_from timestamptz not null default now()
);
insert into private.meta_conversion_release default values;
alter table private.meta_conversion_release enable row level security;
revoke all on private.meta_conversion_release from public,anon,authenticated;
create function private.meta_claim_order_event(p_order uuid,p_event text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype; t timestamptz; start_at timestamptz; eid uuid; ids jsonb;
begin
 if u is null or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
 select enabled_from into start_at from private.meta_conversion_release where singleton;
 select * into o from public.launch_orders where id=p_order and customer_id=u and not is_test for share;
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
end $$;
revoke all on function private.meta_claim_order_event(uuid,text) from public,anon,authenticated;
grant execute on function private.meta_claim_order_event(uuid,text) to authenticated;
create function public.meta_claim_order_event(p_order uuid,p_event text) returns jsonb
language sql security invoker set search_path='' as $$select private.meta_claim_order_event(p_order,p_event)$$;
revoke all on function public.meta_claim_order_event(uuid,text) from public,anon,authenticated;
grant execute on function public.meta_claim_order_event(uuid,text) to authenticated;
