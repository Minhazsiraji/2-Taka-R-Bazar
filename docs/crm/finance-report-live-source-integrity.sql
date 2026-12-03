-- Preserve legacy records; exclude only explicit demo products without actual fulfilment evidence.
do $$
declare d text; a text:='select count(*) into v_count from public.group_deal_commitments g where g.status=''fulfilled'' and not exists'; b text:='and (g.fulfilled_at is null or (g.fulfilled_at at time zone ''Asia/Dhaka'')::date>=p_month and (g.fulfilled_at at time zone ''Asia/Dhaka'')::date<v_end and not exists(select 1 from public.finance_customer_events s where s.source_kind=''group_commitment'' and s.source_id=g.id and s.status=''posted''));'; c text:='return jsonb_build_object(''month'',p_month,''basis'',''Accrual double-entry, verified inventory layers, physical Treasury cash'','; extra text;
begin
 select pg_get_functiondef('public.finance_integrated_report(date)'::regprocedure) into d;
 if position(a in d)=0 or position(b in d)=0 or position(c in d)=0 then raise exception 'Finance report definition changed';end if;
 d=replace(d,a,'select count(*) into v_count from public.group_deal_commitments g where g.status=''fulfilled'' and not (g.fulfilled_at is null and exists(select 1 from public.group_deals gd join public.products p on p.id=gd.product_id where gd.id=g.group_deal_id and p.is_demo)) and not exists');
 d=replace(d,b,'and (g.fulfilled_at is null or ((g.fulfilled_at at time zone ''Asia/Dhaka'')::date>=p_month and (g.fulfilled_at at time zone ''Asia/Dhaka'')::date<v_end)) and not exists(select 1 from public.finance_customer_events s where s.source_kind=''group_commitment'' and s.source_id=g.id and s.kind=''sale'' and s.status=''posted'');');
 extra=$body$
 select count(*) into v_count from public.launch_orders o
 left join lateral(select min(e.created_at) as delivered_at from public.launch_fulfillment_events e where e.order_id=o.id and e.action='delivered') e on true
 where not o.is_test and o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified'
 and (e.delivered_at is null or ((e.delivered_at at time zone 'Asia/Dhaka')::date>=p_month and (e.delivered_at at time zone 'Asia/Dhaka')::date<v_end))
 and not exists(select 1 from public.finance_customer_events s where s.source_kind='launch_order' and s.source_id=o.id and s.kind='sale' and s.status='posted');
 if v_count>0 then v_blockers=v_blockers||jsonb_build_array('LAUNCH_DELIVERIES_UNPOSTED:'||v_count); end if;
 select count(*) into v_count from public.crm_manual_orders o
 left join lateral(select min(e.occurred_at) as delivered_at from public.crm_manual_order_events e where e.order_id=o.id and e.action='delivered') e on true
 where not o.is_test and o.status='delivered' and o.payment_status='verified'
 and (e.delivered_at is null or ((e.delivered_at at time zone 'Asia/Dhaka')::date>=p_month and (e.delivered_at at time zone 'Asia/Dhaka')::date<v_end))
 and not exists(select 1 from public.finance_customer_events s where s.source_kind='crm_order' and s.source_id=o.id and s.kind='sale' and s.status='posted');
 if v_count>0 then v_blockers=v_blockers||jsonb_build_array('SOCIAL_DELIVERIES_UNPOSTED:'||v_count); end if;
 $body$;
 execute replace(d,c,extra||c);
end $$;
