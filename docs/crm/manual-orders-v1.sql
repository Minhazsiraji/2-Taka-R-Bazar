
create table public.crm_manual_orders (
 id uuid primary key,
 lead_id uuid unique references public.crm_leads(id),
 source text not null check(source in ('whatsapp','messenger','manual')),
 customer_name text not null check(length(btrim(customer_name)) between 2 and 120),
 customer_phone text not null check(customer_phone ~ '^01[3-9][0-9]{8}$'),
 delivery_address text not null check(length(btrim(delivery_address)) between 10 and 350),
 community_id uuid not null references public.communities(id),
 payment_method text not null check(payment_method in ('cod','bkash')),
 status text not null default 'confirmed' check(status in ('confirmed','packing','dispatched','delivered','cancelled')),
 payment_status text not null default 'pending' check(payment_status in ('pending','verified')),
 payment_reference text unique,
 subtotal numeric(12,2) not null check(subtotal>0),
 delivery_fee numeric(12,2) not null check(delivery_fee>=0 and delivery_fee<=10000),
 total_amount numeric(12,2) generated always as (subtotal+delivery_fee) stored,
 created_by uuid not null references auth.users(id),
 request_payload jsonb not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.crm_manual_order_items (
 order_id uuid not null references public.crm_manual_orders(id),
 product_id uuid not null references public.products(id),
 product_name text not null,
 package_size text not null,
 quantity integer not null check(quantity between 1 and 100),
 unit_price numeric(12,2) not null check(unit_price>0),
 stock_source text not null check(stock_source in ('vendor','launch')),
 primary key(order_id,product_id)
);
create table public.crm_manual_order_events (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.crm_manual_orders(id),
 action text not null,
 actor uuid not null references auth.users(id),
 note text not null default '' check(length(note)<=500),
 occurred_at timestamptz not null default now()
);
create index crm_manual_orders_created_idx on public.crm_manual_orders(created_at desc);
create index crm_manual_events_order_idx on public.crm_manual_order_events(order_id,occurred_at);
create index crm_manual_items_product_idx on public.crm_manual_order_items(product_id);
do $$
declare t text;
begin
 foreach t in array array['crm_manual_orders','crm_manual_order_items','crm_manual_order_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy crm_owner_read on public.%I for select to authenticated using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role::text=''super_admin''))',t);
 end loop;
end $$;
-- A staff-assisted order is not an authenticated website customer's order.
-- Use the existing shared inventory advisory lock; never impersonate a customer.
create function private.crm_record_manual_order(p_id uuid,p_lead uuid,p_source text,p_name text,p_phone text,p_address text,p_community uuid,p_method text,p_fee numeric,p_lines jsonb,p_confirmed boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); prior public.crm_manual_orders%rowtype; r record; c jsonb; payload jsonb; total numeric:=0; qty integer; stock text;
begin
 if u is null or not exists(select 1 from public.user_roles where user_id=u and role::text='super_admin') then raise exception 'CRM access denied' using errcode='42501'; end if;
 if p_id is null or p_confirmed is distinct from true or p_source is null or p_source not in ('whatsapp','messenger','manual') or p_method is null or p_method not in ('cod','bkash') or coalesce(p_phone,'') !~ '^01[3-9][0-9]{8}$' or length(btrim(coalesce(p_name,''))) not between 2 and 120 or length(btrim(coalesce(p_address,''))) not between 10 and 350 or p_fee is null or p_fee::text in ('NaN','Infinity','-Infinity') or p_fee<0 or p_fee>10000 or p_fee<>round(p_fee,2) then raise exception 'Invalid or unconfirmed order'; end if;
 if p_lines is null or jsonb_typeof(p_lines)<>'array' then raise exception 'Invalid basket'; end if;
 if jsonb_array_length(p_lines) not between 1 and 6 or (select count(distinct (x->>'product_id')::uuid) from jsonb_array_elements(p_lines)x)<>jsonb_array_length(p_lines) then raise exception 'Select one to six distinct products'; end if;
 payload=jsonb_build_object('lead',p_lead,'source',p_source,'name',btrim(p_name),'phone',p_phone,'address',btrim(p_address),'community',p_community,'method',p_method,'fee',p_fee,'lines',p_lines);
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,71541));
 select * into prior from public.crm_manual_orders where id=p_id;
 if prior.id is not null then if prior.request_payload<>payload then raise exception 'Duplicate request with changed details';end if;return prior.id;end if;
 if not exists(select 1 from public.communities where id=p_community and active) then raise exception 'Select an active community';end if;
 if p_lead is not null then
 perform 1 from public.crm_leads where id=p_lead and source=p_source and stage<>'lost' for update;
 if not found then raise exception 'Invalid lead';end if;
 if exists(select 1 from public.crm_manual_orders where lead_id=p_lead) then raise exception 'Lead already converted';end if;
 end if;
 -- Only ordinary direct retail catalog prices, never pending shared-tier prices.
 perform 1 from public.simple_sale_offers o where o.kind='SOLO' and exists(select 1 from public.simple_sale_offer_items i where i.offer_id=o.id and i.product_id in (select (x->>'product_id')::uuid from jsonb_array_elements(p_lines)x)) order by o.id for share;
 for r in select (x->>'product_id')::uuid pid,(x->>'quantity')::integer qty,(x->>'unit_price')::numeric expected from jsonb_array_elements(p_lines)x order by 1 loop
 if r.qty is null or r.qty not between 1 and 100 or r.expected is null or r.expected::text in ('NaN','Infinity','-Infinity') then raise exception 'Invalid quantity or price';end if;
 perform pg_advisory_xact_lock(hashtextextended(r.pid::text,71540));
 perform 1 from public.pilot_vendor_product_listings where product_id=r.pid and launch_enabled for update;
 perform 1 from public.launch_product_stock where product_id=r.pid for update;
 c=private.launch_order_product(r.pid,null);
 if c is null or coalesce((c->>'launch_enabled')::boolean,false) is not true or coalesce((c->>'available_quantity')::integer,0)<r.qty or (c->>'approved_unit_price')::numeric is distinct from r.expected then raise exception 'Stock or retail price changed; refresh and reconfirm';end if;
 if c->'community_ids' is not null and jsonb_typeof(c->'community_ids')='array' and jsonb_array_length(c->'community_ids')>0 and not (c->'community_ids' ? p_community::text) then raise exception 'Product unavailable in this community';end if;
 total=total+r.expected*r.qty;
 end loop;
 insert into public.crm_manual_orders(id,lead_id,source,customer_name,customer_phone,delivery_address,community_id,payment_method,subtotal,delivery_fee,created_by,request_payload) values(p_id,p_lead,p_source,btrim(p_name),p_phone,btrim(p_address),p_community,p_method,total,p_fee,u,payload);
 for r in select (x->>'product_id')::uuid pid,(x->>'quantity')::integer qty,(x->>'unit_price')::numeric expected from jsonb_array_elements(p_lines)x order by 1 loop
 c=private.launch_order_product(r.pid,null);
 update public.pilot_vendor_product_listings set available_quantity=available_quantity-r.qty where product_id=r.pid and launch_enabled and available_quantity>=r.qty;
 if found then stock='vendor';else
 if exists(select 1 from public.pilot_vendor_product_listings where product_id=r.pid and launch_enabled) then raise exception 'Insufficient stock';end if;
 update public.launch_product_stock set available_quantity=available_quantity-r.qty where product_id=r.pid and available_quantity>=r.qty;
 if not found then raise exception 'Insufficient stock';end if;stock='launch';
 end if;
 insert into public.crm_manual_order_items values(p_id,r.pid,c->>'name',c->>'package_size',r.qty,r.expected,stock);
 end loop;
 insert into public.crm_manual_order_events(order_id,action,actor) values(p_id,'confirmed',u);
 if p_lead is not null then update public.crm_leads set stage='awaiting_payment',updated_at=now() where id=p_lead;end if;
 return p_id;
end $$;
revoke all on function private.crm_record_manual_order(uuid,uuid,text,text,text,text,uuid,text,numeric,jsonb,boolean) from public,anon,authenticated;
grant execute on function private.crm_record_manual_order(uuid,uuid,text,text,text,text,uuid,text,numeric,jsonb,boolean) to authenticated;
create function public.crm_record_manual_order(p_id uuid,p_lead uuid,p_source text,p_name text,p_phone text,p_address text,p_community uuid,p_method text,p_fee numeric,p_lines jsonb,p_confirmed boolean)
returns uuid language sql security invoker set search_path='' as $$select private.crm_record_manual_order(p_id,p_lead,p_source,p_name,p_phone,p_address,p_community,p_method,p_fee,p_lines,p_confirmed)$$;
revoke all on function public.crm_record_manual_order(uuid,uuid,text,text,text,text,uuid,text,numeric,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.crm_record_manual_order(uuid,uuid,text,text,text,text,uuid,text,numeric,jsonb,boolean) to authenticated;
-- Payment collection itself is outside the application. No automatic money movement.
create function private.crm_advance_manual_order(p_id uuid,p_expected text,p_action text,p_note text,p_attested boolean)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();o public.crm_manual_orders%rowtype;r record;next_status text;next_payment text;
begin
 if u is null or not exists(select 1 from public.user_roles where user_id=u and role::text='super_admin') then raise exception 'CRM access denied' using errcode='42501';end if;
 if length(coalesce(p_note,''))>500 then raise exception 'Note too long';end if;
 select * into o from public.crm_manual_orders where id=p_id for update;
 if o.id is null or o.status is distinct from p_expected or o.status in ('delivered','cancelled') then raise exception 'Order changed; refresh';end if;
 next_status=o.status;next_payment=o.payment_status;
 case p_action
 when 'packing' then
 if o.status<>'confirmed' or (o.payment_method='bkash' and o.payment_status<>'verified') then raise exception 'Cannot pack before payment confirmation';end if;next_status='packing';
 when 'dispatched' then if o.status<>'packing' then raise exception 'Pack before dispatch';end if;next_status='dispatched';
 when 'delivered' then
 if o.status<>'dispatched' or p_attested is distinct from true or length(btrim(coalesce(p_note,'')))<3 then raise exception 'Confirm actual delivery and receipt';end if;
 if o.payment_method='bkash' and o.payment_status<>'verified' then raise exception 'Payment not verified';end if;
 if o.payment_method='cod' then next_payment='verified';end if;next_status='delivered';
 when 'verify_bkash' then
 if o.payment_method<>'bkash' or o.status<>'confirmed' or o.payment_status<>'pending' or p_attested is distinct from true or coalesce(p_note,'') !~ '^[A-Za-z0-9/_-]{6,80};end if;
 if exists(select 1 from public.launch_orders where payment_reference=p_note and payment_status in ('submitted','verified')) or exists(select 1 from public.simple_sale_cycle_quotes where payment_reference=p_note and status in ('payment_submitted','verified')) then raise exception 'Reference already recorded in website orders';end if;
 next_payment='verified';
 when 'cancel' then
 if o.status not in ('confirmed','packing') or o.payment_status<>'pending' or length(btrim(coalesce(p_note,'')))<3 then raise exception 'Cannot cancel paid/dispatched orders; review separately';end if;
 for r in select * from public.crm_manual_order_items where order_id=p_id order by product_id loop
 perform pg_advisory_xact_lock(hashtextextended(r.product_id::text,71540));
 if r.stock_source='vendor' then update public.pilot_vendor_product_listings set available_quantity=available_quantity+r.quantity where product_id=r.product_id;
 else update public.launch_product_stock set available_quantity=available_quantity+r.quantity where product_id=r.product_id;end if;
 if not found then raise exception 'Stock source missing; review manually';end if;
 end loop;next_status='cancelled';
 else raise exception 'Unknown action';
 end case;
 update public.crm_manual_orders set status=next_status,payment_status=next_payment,payment_reference=case when p_action='verify_bkash' then p_note else payment_reference end,updated_at=now() where id=p_id;
 insert into public.crm_manual_order_events(order_id,action,actor,note) values(p_id,p_action,u,coalesce(p_note,''));
end $$;
revoke all on function private.crm_advance_manual_order(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function private.crm_advance_manual_order(uuid,text,text,text,boolean) to authenticated;
create function public.crm_advance_manual_order(p_id uuid,p_expected text,p_action text,p_note text,p_attested boolean)
returns void language sql security invoker set search_path='' as $$select private.crm_advance_manual_order(p_id,p_expected,p_action,p_note,p_attested)$$;
revoke all on function public.crm_advance_manual_order(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.crm_advance_manual_order(uuid,text,text,text,boolean) to authenticated;
 then raise exception 'Confirm actual received transfer and reference';end if;
 next_payment='verified';
 when 'cancel' then
 if o.status not in ('confirmed','packing') or o.payment_status<>'pending' or length(btrim(coalesce(p_note,'')))<3 then raise exception 'Cannot cancel paid/dispatched orders; review separately';end if;
 for r in select * from public.crm_manual_order_items where order_id=p_id order by product_id loop
 perform pg_advisory_xact_lock(hashtextextended(r.product_id::text,71540));
 if r.stock_source='vendor' then update public.pilot_vendor_product_listings set available_quantity=available_quantity+r.quantity where product_id=r.product_id;
 else update public.launch_product_stock set available_quantity=available_quantity+r.quantity where product_id=r.product_id;end if;
 if not found then raise exception 'Stock source missing; review manually';end if;
 end loop;next_status='cancelled';
 else raise exception 'Unknown action';
 end case;
 update public.crm_manual_orders set status=next_status,payment_status=next_payment,updated_at=now() where id=p_id;
 insert into public.crm_manual_order_events(order_id,action,actor,note) values(p_id,p_action,u,coalesce(p_note,''));
end $$;
revoke all on function private.crm_advance_manual_order(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function private.crm_advance_manual_order(uuid,text,text,text,boolean) to authenticated;
create function public.crm_advance_manual_order(p_id uuid,p_expected text,p_action text,p_note text,p_attested boolean)
returns void language sql security invoker set search_path='' as $$select private.crm_advance_manual_order(p_id,p_expected,p_action,p_note,p_attested)$$;
revoke all on function public.crm_advance_manual_order(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.crm_advance_manual_order(uuid,text,text,text,boolean) to authenticated;
