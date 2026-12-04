-- Enable the auth hook before enabling anonymous sign-ins on the hosted project.
create role campaign_guest nologin noinherit;
grant campaign_guest to authenticator;
grant usage on schema public, private, auth to campaign_guest;
grant execute on function auth.uid(), auth.jwt() to campaign_guest;

create function public.campaign_guest_access_token(event jsonb) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('claims',
    case when event->'claims'->'is_anonymous' = 'true'::jsonb
      then jsonb_set(event->'claims', '{role}', '"campaign_guest"'::jsonb)
      else event->'claims' end)
$$;
revoke all on function public.campaign_guest_access_token(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.campaign_guest_access_token(jsonb) to supabase_auth_admin;
grant usage on schema public to supabase_auth_admin;

-- Guest sessions can read their own campaign order rows and item summaries.
-- Keeping the column grants narrow also excludes payment references and internal data.
grant select (id, customer_id, campaign_order, is_test, created_at, status,
  subtotal, discount_amount, delivery_fee, total_amount, payment_status,
  payment_method, fulfillment_stage, fulfillment, staff_note, address,
  contact_name, contact_phone) on public.launch_orders to campaign_guest;
create policy campaign_guest_own_orders on public.launch_orders
  for select to campaign_guest
  using (campaign_order and customer_id = (select auth.uid()));

grant select (order_id, product_name, package_size, quantity, unit_price)
  on public.launch_order_items to campaign_guest;
create policy campaign_guest_own_items on public.launch_order_items
  for select to campaign_guest
  using (exists (select 1 from public.launch_orders o where o.id = order_id
    and o.campaign_order and o.customer_id = (select auth.uid())));

grant select (product_id, enabled) on public.campaign_storefront_products to campaign_guest;
create policy campaign_guest_enabled_products on public.campaign_storefront_products
  for select to campaign_guest using (enabled);
grant execute on function public.get_public_launch_catalog(uuid) to campaign_guest;

-- Accept guest orders only from the Worker. The browser never receives this key.
create table private.campaign_guest_checkout_config (
  singleton boolean primary key default true check (singleton),
  key_hash bytea not null check (octet_length(key_hash) = 32)
);
alter table private.campaign_guest_checkout_config enable row level security;

create function private.campaign_guest_submit_order(
  p_items jsonb, p_request_key uuid, p_name text, p_phone text,
  p_address text, p_terms boolean, p_key text
) returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or auth.jwt()->>'role' is distinct from 'campaign_guest'
    or auth.jwt()->'is_anonymous' is distinct from 'true'::jsonb
    or p_key is null or p_key !~ '^[a-f0-9]{64}$'
    or not exists (select from private.campaign_guest_checkout_config
      where key_hash = pg_catalog.sha256(pg_catalog.convert_to(p_key, 'UTF8')))
  then
    raise exception 'Guest checkout unavailable' using errcode = '42501';
  end if;

  -- Serialize identical checkout attempts even if the browser started two sessions.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_key::text, 71541));
  if exists (select from public.launch_orders where request_key = p_request_key
      and campaign_order and customer_id <> auth.uid()) then
    raise exception 'This checkout was already submitted';
  end if;
  return private.campaign_submit_order(p_items, p_request_key, p_name, p_phone, p_address, p_terms);
end;
$$;

create function public.campaign_guest_submit_order(
  p_items jsonb, p_request_key uuid, p_name text, p_phone text,
  p_address text, p_terms boolean, p_key text
) returns uuid language sql set search_path = ''
as $$
  select private.campaign_guest_submit_order(p_items, p_request_key, p_name, p_phone, p_address, p_terms, p_key)
$$;
revoke all on function public.campaign_guest_submit_order(jsonb,uuid,text,text,text,boolean,text),
  private.campaign_guest_submit_order(jsonb,uuid,text,text,text,boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function public.campaign_guest_submit_order(jsonb,uuid,text,text,text,boolean,text),
  private.campaign_guest_submit_order(jsonb,uuid,text,text,text,boolean,text) to campaign_guest;

-- These existing payment RPCs check order ownership and state internally.
grant execute on function public.launch_payment_options(uuid),
  public.launch_customer_select_cod(uuid), private.launch_customer_select_cod(uuid) to campaign_guest;

create function private.campaign_guest_submit_payment(
  p_order uuid, p_recipient uuid, p_reference text
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.launch_orders
    where id = p_order and customer_id = auth.uid() and campaign_order
      and not is_test and status = 'confirmed' and fulfillment_stage = 'awaiting_packing'
      and payment_status = 'pending' and payment_method is distinct from 'cod'
    for update;
  if not found or not exists (select from public.pilot_payment_recipients
      where id = p_recipient and active and method = 'bkash') then
    raise exception 'This order is not awaiting bKash payment';
  end if;
  perform public.launch_submit_payment(p_order, p_recipient, p_reference);
end;
$$;

create function public.campaign_guest_submit_payment(
  p_order uuid, p_recipient uuid, p_reference text
) returns void language sql set search_path = ''
as $$
  select private.campaign_guest_submit_payment(p_order, p_recipient, p_reference)
$$;
revoke all on function public.campaign_guest_submit_payment(uuid,uuid,text),
  private.campaign_guest_submit_payment(uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.campaign_guest_submit_payment(uuid,uuid,text),
  private.campaign_guest_submit_payment(uuid,uuid,text) to campaign_guest;

-- Keep Meta registration tied to consent and the server key. A guest may claim
-- an eligible Lead for its own order. Purchase still requires a super-admin.
CREATE OR REPLACE FUNCTION private.meta_campaign_claim_order(p_order uuid, p_event text, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); r record; eid uuid; ids jsonb; owner boolean;
begin
 if not private.meta_campaign_authorized(p_key) or u is null or (coalesce(auth.jwt()->>'is_anonymous','false')='true' and (auth.jwt()->>'role' is distinct from 'campaign_guest' or p_event is distinct from 'Lead')) or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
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
end $function$;

create or replace function private.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype;
begin
 if not private.meta_campaign_authorized(p_key) or u is null or (coalesce(auth.jwt()->>'is_anonymous','false')='true' and auth.jwt()->>'role' is distinct from 'campaign_guest') or p_ip is null or p_agent is null or char_length(p_agent) not between 1 and 1024 then return false;end if;
 -- Discard malformed matching context without dropping a genuine, consented order.
 if p_fbp is not null and p_fbp !~ '^fb[.][0-9]{1,2}[.][0-9]{13}[.][0-9]{1,20}$' then p_fbp:=null;end if;
 if p_fbc is not null and p_fbc !~ '^fb[.][0-9]{1,2}[.][0-9]{13}[.][A-Za-z0-9._~-]{1,500}$' then p_fbc:=null;end if;
 select * into o from public.launch_orders where id=p_order and customer_id=u and campaign_order and not is_test and status='requested' and created_at between now()-interval '2 minutes' and now() for share;
 if not found or exists(select 1 from private.commerce_uat_customer_fixtures where actor_id=u) or exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null)) then return false;end if;
 insert into private.meta_campaign_measurement(order_id,customer_id,client_ip,client_agent,fbp,fbc) values(o.id,u,p_ip,p_agent,p_fbp,p_fbc) on conflict do nothing;
 return found;
end $$;

grant execute on function
  public.meta_campaign_register(uuid,inet,text,text,text,text),
  private.meta_campaign_register(uuid,inet,text,text,text,text),
  public.meta_campaign_claim_order(uuid,text,text),
  private.meta_campaign_claim_order(uuid,text,text),
  public.meta_campaign_finish(uuid,text,text),
  private.meta_campaign_finish(uuid,text,text),
  public.meta_campaign_permitted(uuid,text),
  private.meta_campaign_permitted(uuid,text),
  public.meta_campaign_revoke(), private.meta_campaign_revoke()
  to campaign_guest;

notify pgrst, 'reload schema';
