-- Operational retail reconciliation; deliberately independent of locked formal accounting.
-- No journal, cash balance, supplier bill or order status is manufactured here.
create table private.crm_retail_actuals(
 source_kind text not null check(source_kind in ('website','social')),
 source_id uuid not null,
 revision integer not null check(revision>0),
 agreed_total numeric(14,2) not null check(agreed_total>0),
 collected numeric(14,2) not null check(collected>=0),
 supplier_cost numeric(14,2) not null check(supplier_cost>=0),
 courier_cost numeric(14,2) not null check(courier_cost>=0),
 commission_cost numeric(14,2) not null check(commission_cost>=0),
 other_direct_cost numeric(14,2) not null check(other_direct_cost>=0),
 receipt_reference text not null check(length(btrim(receipt_reference)) between 3 and 160),
 cost_reference text not null check(length(btrim(cost_reference)) between 3 and 300),
 reason text not null check(length(btrim(reason)) between 5 and 500),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 primary key(source_kind,source_id,revision)
);
alter table private.crm_retail_actuals enable row level security;
revoke all on private.crm_retail_actuals from public,anon,authenticated;
create function private.crm_retail_finance_sources()
returns table(source_kind text,source_id uuid,channel text,product_amount numeric,delivery_amount numeric,expected_total numeric,agreed_commission numeric,payment_method text,created_at timestamptz,completed_at timestamptz)
language sql stable security definer set search_path='' as $$
 select 'website'::text,o.id,case when o.campaign_order then 'campaign website' else 'website/app' end,o.subtotal,o.delivery_fee,o.total_amount,coalesce(a.commission,0),o.payment_method,o.created_at,(select min(e.created_at) from public.launch_fulfillment_events e where e.order_id=o.id and e.action='delivered')
 from public.launch_orders o left join public.campaign_order_adjustments a on a.order_id=o.id
 where not o.is_test and o.status='confirmed' and o.fulfillment_stage='delivered' and o.payment_status='verified' and o.delivery_fee is not null and o.subtotal+o.delivery_fee=o.total_amount and o.total_amount>0
 and not exists(select 1 from public.simple_sale_cycle_quotes q where q.order_id=o.id)
 and not exists(select 1 from public.launch_order_items i join public.simple_sale_offers s on s.id=i.offer_id where i.order_id=o.id and s.kind in ('GROUP_DEAL','COMMUNITY_POOL'))
 union all
 select 'social'::text,o.id,o.source,o.subtotal,o.delivery_fee,o.total_amount,0::numeric,o.payment_method,o.created_at,(select min(e.occurred_at) from public.crm_manual_order_events e where e.order_id=o.id and e.action='delivered')
 from public.crm_manual_orders o where not o.is_test and o.status='delivered' and o.payment_status='verified' and o.delivery_fee is not null and o.subtotal+o.delivery_fee=o.total_amount and o.total_amount>0
$$;
revoke all on function private.crm_retail_finance_sources() from public,anon,authenticated;
create function private.crm_retail_finance_queue(p_limit integer,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare rows jsonb; cnt bigint;
begin
 if auth.uid() is null or not private.has_role(auth.uid(),'super_admin') then raise exception 'Owner access required' using errcode='42501';end if;
 if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'Invalid page';end if;
 select count(*) into cnt from private.crm_retail_finance_sources();
 select coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('actuals',case when a.revision is null then null else jsonb_build_object('revision',a.revision,'agreed_total',a.agreed_total,'collected',a.collected,'supplier_cost',a.supplier_cost,'courier_cost',a.courier_cost,'commission_cost',a.commission_cost,'other_direct_cost',a.other_direct_cost,'receipt_reference',a.receipt_reference,'cost_reference',a.cost_reference,'reason',a.reason,'recorded_at',a.recorded_at) end,'state',case when a.revision is null then 'awaiting_actual_evidence' when a.agreed_total<>s.expected_total or a.collected<>s.expected_total then 'collection_mismatch' else 'operationally_reconciled' end,'contribution',case when a.agreed_total=s.expected_total and a.collected=s.expected_total then a.collected-a.supplier_cost-a.courier_cost-a.commission_cost-a.other_direct_cost else null end) order by coalesce(s.completed_at,s.created_at) desc,s.source_id),'[]'::jsonb) into rows
 from (select * from private.crm_retail_finance_sources() order by coalesce(completed_at,created_at) desc,source_id limit p_limit offset p_offset) s
 left join lateral(select * from private.crm_retail_actuals x where x.source_kind=s.source_kind and x.source_id=s.source_id order by revision desc limit 1) a on true;
 return jsonb_build_object('total',cnt,'rows',rows);
end $$;
create function private.crm_retail_record_actuals(p_source_kind text,p_source_id uuid,p_expected_revision integer,p_collected numeric,p_supplier_cost numeric,p_courier_cost numeric,p_commission_cost numeric,p_other_cost numeric,p_receipt_reference text,p_cost_reference text,p_reason text,p_attested boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s record; prev integer; amount numeric;
begin
 if u is null or not private.has_role(u,'super_admin') then raise exception 'Owner access required' using errcode='42501';end if;
 if p_attested is distinct from true or p_source_kind not in ('website','social') or p_source_id is null or p_expected_revision is null or p_expected_revision<0 then raise exception 'Confirm actual evidence';end if;
 foreach amount in array array[p_collected,p_supplier_cost,p_courier_cost,p_commission_cost,p_other_cost] loop
  if amount is null or amount::text in ('NaN','Infinity','-Infinity') or amount<0 or amount>100000000 or amount<>round(amount,2) then raise exception 'Invalid actual amount';end if;
 end loop;
 if length(btrim(coalesce(p_receipt_reference,''))) not between 3 and 160 or length(btrim(coalesce(p_cost_reference,''))) not between 3 and 300 or length(btrim(coalesce(p_reason,''))) not between 5 and 500 then raise exception 'Actual receipt, cost evidence and reason required';end if;
 perform pg_advisory_xact_lock(hashtextextended('retail-actuals:'||p_source_kind||':'||p_source_id,0));
 if p_source_kind='website' then perform 1 from public.launch_orders where id=p_source_id for share;else perform 1 from public.crm_manual_orders where id=p_source_id for share;end if;
 select * into s from private.crm_retail_finance_sources() where source_kind=p_source_kind and source_id=p_source_id;
 if not found then raise exception 'Genuine completed and paid direct retail order required';end if;
 select coalesce(max(revision),0) into prev from private.crm_retail_actuals where source_kind=p_source_kind and source_id=p_source_id;
 if prev<>p_expected_revision then raise exception 'Reconciliation changed; refresh';end if;
 insert into private.crm_retail_actuals(source_kind,source_id,revision,agreed_total,collected,supplier_cost,courier_cost,commission_cost,other_direct_cost,receipt_reference,cost_reference,reason,recorded_by)
 values(p_source_kind,p_source_id,prev+1,s.expected_total,p_collected,p_supplier_cost,p_courier_cost,p_commission_cost,p_other_cost,btrim(p_receipt_reference),btrim(p_cost_reference),btrim(p_reason),u);
 return prev+1;
end $$;
create function public.crm_retail_finance_queue(p_limit integer,p_offset integer) returns jsonb language sql stable security invoker set search_path='' as $$select private.crm_retail_finance_queue(p_limit,p_offset)$$;
create function public.crm_retail_record_actuals(p_source_kind text,p_source_id uuid,p_expected_revision integer,p_collected numeric,p_supplier_cost numeric,p_courier_cost numeric,p_commission_cost numeric,p_other_cost numeric,p_receipt_reference text,p_cost_reference text,p_reason text,p_attested boolean) returns integer language sql security invoker set search_path='' as $$select private.crm_retail_record_actuals(p_source_kind,p_source_id,p_expected_revision,p_collected,p_supplier_cost,p_courier_cost,p_commission_cost,p_other_cost,p_receipt_reference,p_cost_reference,p_reason,p_attested)$$;
revoke all on function private.crm_retail_finance_queue(integer,integer),public.crm_retail_finance_queue(integer,integer),private.crm_retail_record_actuals(text,uuid,integer,numeric,numeric,numeric,numeric,numeric,text,text,text,boolean),public.crm_retail_record_actuals(text,uuid,integer,numeric,numeric,numeric,numeric,numeric,text,text,text,boolean) from public,anon,authenticated;
grant execute on function private.crm_retail_finance_queue(integer,integer),public.crm_retail_finance_queue(integer,integer),private.crm_retail_record_actuals(text,uuid,integer,numeric,numeric,numeric,numeric,numeric,text,text,text,boolean),public.crm_retail_record_actuals(text,uuid,integer,numeric,numeric,numeric,numeric,numeric,text,text,text,boolean) to authenticated;
