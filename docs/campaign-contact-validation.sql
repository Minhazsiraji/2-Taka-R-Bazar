-- Campaign-only contact validation, preserve all existing order data.
create function private.campaign_contact_valid(p_name text,p_phone text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(char_length(btrim(p_name)) between 4 and 100
 and char_length(regexp_replace(btrim(p_name),'[[:space:].''-]','','g'))>=4
 and btrim(p_name) ~ '^[[:alpha:]ঀ-৿ .''-]+$'
 and btrim(p_name) !~ '[0-9০-৯]'
 and btrim(p_name) ~ '[[:alpha:]]'
 and p_phone ~ '^01[3-9][0-9]{8}$',false)
$$;
revoke all on function private.campaign_contact_valid(text,text) from public,anon,authenticated;
create function private.campaign_contact_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.campaign_order and not new.is_test and
 (tg_op='INSERT' or new.campaign_order is distinct from old.campaign_order or new.contact_name is distinct from old.contact_name or new.contact_phone is distinct from old.contact_phone or (old.status='requested' and new.status='confirmed'))
 and not private.campaign_contact_valid(new.contact_name,new.contact_phone)
 then raise exception 'Enter a name of at least 4 characters and valid 11-digit Bangladesh mobile number';end if;
 return new;
end $$;
revoke all on function private.campaign_contact_guard() from public,anon,authenticated;
create trigger campaign_contact_guard before insert or update on public.launch_orders for each row execute function private.campaign_contact_guard();

CREATE OR REPLACE FUNCTION private.campaign_submit_order(p_items jsonb, p_request_key uuid, p_name text, p_phone text, p_address text, p_terms boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();o public.launch_orders%rowtype;oid uuid;v jsonb;
begin
 if u is null then raise exception 'Sign in to place your order'; end if;
 if not private.campaign_contact_valid(p_name,p_phone) then raise exception 'Enter a name of at least 4 characters and valid 11-digit Bangladesh mobile number';end if;
 if p_request_key is null or p_terms is distinct from true then raise exception 'Accept terms';end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 6 then raise exception 'Invalid campaign cart';end if;
 if p_address is null or char_length(p_address) not between 10 and 350 or
 not(p_address like '[Dhaka City — verify boundary] %' or p_address like '[Outside Dhaka City] %' or p_address like '[Delivery zone — review] %') then raise exception 'Enter complete delivery address';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,71439));
 select * into o from public.launch_orders where customer_id=u and request_key=p_request_key;
 if o.id is not null then
  if not o.campaign_order then raise exception 'Checkout key already used';end if;
  return public.launch_submit_order(p_items,p_request_key,p_name,p_phone,p_address,'home_delivery',p_terms);
 end if;
 for v in select value from jsonb_array_elements(p_items) order by value->>'product_id' loop
  if nullif(v->>'offer_id','') is not null or v->>'product_id' is null then raise exception 'Direct products only';end if;
  perform 1 from public.campaign_storefront_products where product_id=(v->>'product_id')::uuid and enabled for share;
  if not found then raise exception 'Campaign product unavailable';end if;
 end loop;
 oid:=public.launch_submit_order(p_items,p_request_key,p_name,p_phone,p_address,'home_delivery',p_terms);
 update public.launch_orders set campaign_order=true where id=oid and customer_id=u and status='requested';
 if not found then raise exception 'Campaign order unavailable';end if;
 return oid;
end $function$
;
CREATE OR REPLACE FUNCTION private.meta_claim_order_event(p_order uuid, p_event text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype; t timestamptz; start_at timestamptz; eid uuid; ids jsonb;
begin
 if u is null or p_event is null or p_event not in ('Lead','Purchase') then return null; end if;
 select enabled_from into start_at from private.meta_conversion_release where singleton;
 select * into o from public.launch_orders where id=p_order and customer_id=u and not is_test for share;
 if not found or o.status not in ('requested','confirmed') then return null; end if;
 if o.campaign_order and (o.status<>'confirmed' or not private.campaign_contact_valid(o.contact_name,o.contact_phone)) then return null;end if;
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
end $function$
;
