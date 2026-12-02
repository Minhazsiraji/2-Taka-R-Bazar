alter table public.crm_manual_orders alter column community_id drop not null;
create or replace function private.crm_record_manual_order(p_id uuid,p_lead uuid,p_source text,p_name text,p_phone text,p_address text,p_community uuid,p_method text,p_fee numeric,p_lines jsonb,p_confirmed boolean)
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
 if p_community is not null and not exists(select 1 from public.communities where id=p_community and active) then raise exception 'Select an active community';end if;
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
 if c->'community_ids' is not null and jsonb_typeof(c->'community_ids')='array' and jsonb_array_length(c->'community_ids')>0 and (p_community is null or not (c->'community_ids' ? p_community::text)) then raise exception 'Select an eligible community for this area-specific product';end if;
 if (c->>'community_id') is not null and (case when jsonb_typeof(c->'community_ids')='array' then jsonb_array_length(c->'community_ids') else 0 end)=0 and p_community is distinct from (c->>'community_id')::uuid then raise exception 'Select the required community for this product';end if;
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
