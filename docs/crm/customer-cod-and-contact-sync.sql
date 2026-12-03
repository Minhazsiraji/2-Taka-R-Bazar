create function private.launch_customer_select_cod(p_order uuid) returns void language plpgsql security definer set search_path='' as $$
declare o public.launch_orders%rowtype;u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sign in';end if;
 select * into o from public.launch_orders where id=p_order and customer_id=u for update;
 if o.id is null or o.status<>'confirmed' or o.fulfillment_stage<>'awaiting_packing' or o.payment_status<>'pending' or o.recipient_id is not null or o.payment_method is not null then raise exception 'Payment choice unavailable';end if;
 if exists(select 1 from public.launch_order_items i join public.simple_sale_offers s on s.id=i.offer_id where i.order_id=o.id and s.kind in ('GROUP_DEAL','COMMUNITY_POOL')) then raise exception 'Shared quote settlement required';end if;
 update public.launch_orders set payment_method='cod' where id=o.id;
 insert into public.launch_fulfillment_events(order_id,actor,action,note) values(o.id,u,'select_cod','Customer selected COD for confirmed total');
end $$;
revoke all on function private.launch_customer_select_cod(uuid) from public,anon,authenticated;
grant execute on function private.launch_customer_select_cod(uuid) to authenticated;
create function public.launch_customer_select_cod(p_order uuid) returns void language sql security invoker set search_path='' as $$select private.launch_customer_select_cod(p_order)$$;
revoke all on function public.launch_customer_select_cod(uuid) from public,anon,authenticated;
grant execute on function public.launch_customer_select_cod(uuid) to authenticated;
-- Only verified production WhatsApp identities; never infer Messenger numbers or merge contacts.
with trusted as(select contact_id,min(external_id) phone from public.crm_identities where channel='whatsapp' and account_key='1285058724701694' and external_id ~ '^8801[3-9][0-9]{8}$' group by contact_id having count(distinct external_id)=1)
update public.crm_contacts c set supplied_phone='+'||t.phone from trusted t where c.id=t.contact_id and c.supplied_phone is null;
