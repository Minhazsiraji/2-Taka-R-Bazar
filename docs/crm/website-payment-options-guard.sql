-- Guard old website builds too: never disclose payment instructions after COD, submission or fulfillment.
create or replace function public.launch_payment_options(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'method',p.method,'account_name',p.account_name,'account_number',p.account_number,'bank_name',p.bank_name,'branch_name',p.branch_name)),'[]'::jsonb)
 from public.pilot_payment_recipients p where p.active and p.method='bkash' and exists(select 1 from public.launch_orders o where o.id=p_order and o.customer_id=auth.uid() and o.status='confirmed' and o.payment_status='pending' and o.fulfillment_stage='awaiting_packing' and o.payment_method is distinct from 'cod')
 and not exists(select 1 from public.launch_order_items i join public.simple_sale_offers s on s.id=i.offer_id where i.order_id=p_order and s.kind in ('GROUP_DEAL','COMMUNITY_POOL'));
$$;
revoke all on function public.launch_payment_options(uuid) from public,anon;
grant execute on function public.launch_payment_options(uuid) to authenticated;
