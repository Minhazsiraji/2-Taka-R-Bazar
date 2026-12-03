
-- Isolated campaign controls; existing community modules and ordinary checkout remain unchanged.
create table public.campaign_storefront_products (
 product_id uuid primary key references public.products(id) on delete restrict,
 enabled boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table public.campaign_storefront_products enable row level security;
revoke all on public.campaign_storefront_products from public,anon,authenticated;
grant select on public.campaign_storefront_products to anon,authenticated;
create policy campaign_anon_enabled on public.campaign_storefront_products for select to anon using (enabled);
create policy campaign_public_enabled on public.campaign_storefront_products for select to authenticated
 using (enabled or private.has_role((select auth.uid()),'super_admin'));
insert into public.campaign_storefront_products(product_id)
 select (v->>'product_id')::uuid from jsonb_array_elements(public.get_public_launch_catalog(null)) v
 where coalesce((v->>'launch_enabled')::boolean,false) and nullif(v->>'offer_id','') is null
 and (v->>'approved_unit_price')::numeric>0 on conflict do nothing;

alter table public.launch_orders add column campaign_order boolean not null default false,
 add column discount_amount numeric(14,2) not null default 0 check(discount_amount>=0);
create table public.campaign_order_adjustments (
 order_id uuid primary key references public.launch_orders(id) on delete restrict,
 original_subtotal numeric(14,2) not null check(original_subtotal>0),
 discount_amount numeric(14,2) not null check(discount_amount>=0 and discount_amount<original_subtotal),
 delivery_fee numeric(14,2) not null check(delivery_fee between 0 and 10000),
 commission numeric(14,2) not null check(commission>=0 and commission<=10000),
 confirmed_by uuid not null references auth.users(id),
 confirmed_at timestamptz not null default now(),
 note text not null check(char_length(note) between 3 and 500)
);
alter table public.campaign_order_adjustments enable row level security;
revoke all on public.campaign_order_adjustments from public,anon,authenticated;
grant select on public.campaign_order_adjustments to authenticated;
create policy campaign_adjustment_owner_read on public.campaign_order_adjustments for select to authenticated
 using(private.has_role((select auth.uid()),'super_admin'));

create function private.campaign_set_products(p_ids uuid[]) returns void
 language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not private.has_role(u,'super_admin') then raise exception 'Owner access required'; end if;
 if p_ids is null or cardinality(p_ids)>100 or exists(select 1 from unnest(p_ids) i where i is null)
 or cardinality(p_ids)<>(select count(distinct i) from unnest(p_ids) i) then raise exception 'Invalid product selection'; end if;
 perform pg_advisory_xact_lock(9247051);
 if exists(select 1 from unnest(p_ids) i where not exists(
  select 1 from jsonb_array_elements(public.get_public_launch_catalog(null)) v
  where (v->>'product_id')::uuid=i and coalesce((v->>'launch_enabled')::boolean,false)
  and nullif(v->>'offer_id','') is null and (v->>'approved_unit_price')::numeric>0
 )) then raise exception 'Select only published direct-sale products'; end if;
 update public.campaign_storefront_products set enabled=false,updated_at=now() where enabled and not(product_id=any(p_ids));
 insert into public.campaign_storefront_products(product_id,enabled)
 select i,true from unnest(p_ids) i on conflict(product_id) do update set enabled=true,updated_at=now();
end $$;
create function public.campaign_set_products(p_ids uuid[]) returns void language sql security invoker set search_path='' as $$select private.campaign_set_products(p_ids)$$;
revoke all on function private.campaign_set_products(uuid[]),public.campaign_set_products(uuid[]) from public,anon,authenticated,service_role;
grant execute on function private.campaign_set_products(uuid[]),public.campaign_set_products(uuid[]) to authenticated;

create function private.campaign_submit_order(p_items jsonb,p_request_key uuid,p_name text,p_phone text,p_address text,p_terms boolean)
 returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();o public.launch_orders%rowtype;oid uuid;v jsonb;
begin
 if u is null then raise exception 'Sign in to place your order'; end if;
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
end $$;
create function public.campaign_submit_order(p_items jsonb,p_request_key uuid,p_name text,p_phone text,p_address text,p_terms boolean)
 returns uuid language sql security invoker set search_path='' as $$select private.campaign_submit_order(p_items,p_request_key,p_name,p_phone,p_address,p_terms)$$;
revoke all on function private.campaign_submit_order(jsonb,uuid,text,text,text,boolean),public.campaign_submit_order(jsonb,uuid,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.campaign_submit_order(jsonb,uuid,text,text,text,boolean),public.campaign_submit_order(jsonb,uuid,text,text,text,boolean) to authenticated;

create function private.campaign_confirm_cod(p_order uuid,p_discount numeric,p_delivery numeric,p_commission numeric,p_note text,p_attested boolean)
 returns numeric language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();o public.launch_orders%rowtype;result numeric;
begin
 if u is null or not private.has_role(u,'super_admin') then raise exception 'Owner access required';end if;
 if p_attested is distinct from true or char_length(btrim(coalesce(p_note,''))) not between 3 and 500 then raise exception 'Record customer agreement and reason';end if;
 if p_discount is null or p_delivery is null or p_commission is null
 or p_discount::text in ('NaN','Infinity','-Infinity') or p_delivery::text in ('NaN','Infinity','-Infinity') or p_commission::text in ('NaN','Infinity','-Infinity')
 or p_discount<0 or p_delivery not between 0 and 10000 or p_commission not between 0 and 10000
 or p_discount<>round(p_discount,2) or p_delivery<>round(p_delivery,2) or p_commission<>round(p_commission,2)
 then raise exception 'Invalid amounts';end if;
 select * into o from public.launch_orders where id=p_order for update;
 if o.id is null or not o.campaign_order or o.is_test or o.status<>'requested' or o.fulfillment<>'home_delivery' or o.payment_status<>'pending' or o.payment_method is not null or o.fulfillment_stage<>'awaiting_packing'
 or p_discount>=o.subtotal or exists(select 1 from public.launch_order_items where order_id=o.id and offer_id is not null)
 then raise exception 'Campaign order or amount unavailable';end if;
 insert into public.campaign_order_adjustments(order_id,original_subtotal,discount_amount,delivery_fee,commission,confirmed_by,note)
 values(o.id,o.subtotal,p_discount,p_delivery,p_commission,u,btrim(p_note));
 update public.launch_orders set subtotal=o.subtotal-p_discount,discount_amount=p_discount,delivery_fee=p_delivery,status='confirmed',payment_method='cod',reviewed_by=u,staff_note='Agreed COD confirmed by staff.' where id=o.id returning total_amount into result;
 return result;
end $$;
create function public.campaign_confirm_cod(p_order uuid,p_discount numeric,p_delivery numeric,p_commission numeric,p_note text,p_attested boolean)
 returns numeric language sql security invoker set search_path='' as $$select private.campaign_confirm_cod(p_order,p_discount,p_delivery,p_commission,p_note,p_attested)$$;
revoke all on function private.campaign_confirm_cod(uuid,numeric,numeric,numeric,text,boolean),public.campaign_confirm_cod(uuid,numeric,numeric,numeric,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.campaign_confirm_cod(uuid,numeric,numeric,numeric,text,boolean),public.campaign_confirm_cod(uuid,numeric,numeric,numeric,text,boolean) to authenticated;

-- Existing generic order review cannot approve a campaign order without an agreement record.
create function private.campaign_order_price_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.campaign_order and not new.campaign_order then raise exception 'Campaign origin locked';end if;
 if old.campaign_order and old.status<>'requested' and
  (new.subtotal is distinct from old.subtotal or new.discount_amount is distinct from old.discount_amount or new.delivery_fee is distinct from old.delivery_fee)
 then raise exception 'Confirmed campaign amount locked';end if;
 if new.campaign_order and old.status='requested' and new.status='confirmed' and not exists(
 select 1 from public.campaign_order_adjustments a where a.order_id=new.id
 and a.original_subtotal-a.discount_amount=new.subtotal and a.discount_amount=new.discount_amount and a.delivery_fee=new.delivery_fee and new.payment_method='cod'
 ) then raise exception 'Use campaign COD confirmation after customer agreement';end if;
 return new;
end $$;
revoke all on function private.campaign_order_price_guard() from public,anon,authenticated;
create trigger campaign_order_price_guard before update on public.launch_orders for each row execute function private.campaign_order_price_guard();
