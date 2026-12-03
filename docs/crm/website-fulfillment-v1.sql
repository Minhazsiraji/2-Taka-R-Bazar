-- Additive fulfillment state; legacy approval state remains compatible with existing clients.
alter table public.launch_orders add column payment_method text check(payment_method in ('cod','bkash','legacy_transfer')),
 add column fulfillment_stage text not null default 'awaiting_packing' check(fulfillment_stage in ('awaiting_packing','packing','packed','dispatched','delivered'));
update public.launch_orders set payment_method=case when p.method='bkash' then 'bkash' else 'legacy_transfer' end from public.pilot_payment_recipients p where p.id=launch_orders.recipient_id;
create table public.launch_fulfillment_events(
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.launch_orders(id) on delete cascade,
 actor uuid references auth.users(id), action text not null, note text not null default '', created_at timestamptz not null default now()
);
alter table public.launch_fulfillment_events enable row level security;
revoke all on public.launch_fulfillment_events from public,anon,authenticated;
grant select on public.launch_fulfillment_events to authenticated;
create policy launch_fulfillment_events_staff on public.launch_fulfillment_events for select to authenticated using(private.has_role((select auth.uid()),'super_admin'));
create index launch_fulfillment_events_order_idx on public.launch_fulfillment_events(order_id,created_at);
-- Preserve historical recipients; activate exactly the newly approved destination.
do $$ declare actor uuid; begin
 select configured_by into actor from public.pilot_payment_recipients where method='bkash' and active order by configured_at desc limit 1;
 if actor is null then raise exception 'No established payment configuration owner';end if;
 update public.pilot_payment_recipients set active=false where active and (method<>'bkash' or account_number<>'01404385101');
 if not exists(select 1 from public.pilot_payment_recipients where method='bkash' and account_number='01404385101' and active) then
 insert into public.pilot_payment_recipients(method,account_name,account_number,active,configured_by) values('bkash','2TBR approved bKash Send Money','01404385101',true,actor);
 end if;
end $$;
-- Compatibility guard also protects old website-admin RPCs.
create function private.launch_fulfillment_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.fulfillment_stage='delivered' then raise exception 'Delivered orders are locked';end if;
 if new.status='cancelled' and old.status<>'cancelled' and old.fulfillment_stage<>'awaiting_packing' then raise exception 'Packing or dispatched order requires separate exception review';end if;
 if new.status='confirmed' and new.fulfillment='pickup' and new.delivery_fee<>0 then raise exception 'Pickup delivery fee must be zero';end if;
 if new.recipient_id is distinct from old.recipient_id or new.payment_reference is distinct from old.payment_reference then
  if old.fulfillment_stage<>'awaiting_packing' or old.payment_status='verified' or old.payment_method='cod' then raise exception 'Payment method or reference is locked';end if;
  if new.payment_status='submitted' then
   if not exists(select 1 from public.pilot_payment_recipients p where p.id=new.recipient_id and p.active and p.method='bkash') then raise exception 'Only active bKash recipient allowed';end if;
   new.payment_method='bkash';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.launch_fulfillment_guard() from public,anon,authenticated;
create trigger launch_fulfillment_guard before update on public.launch_orders for each row execute function private.launch_fulfillment_guard();
create function private.launch_advance_fulfillment(p_order uuid,p_expected text,p_action text,p_note text,p_attested boolean) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();o public.launch_orders%rowtype; nxt text;pay text;method text;notice text;
begin
 if u is null or not private.has_role(u,'super_admin') then raise exception 'CRM access denied' using errcode='42501';end if;
 if p_attested is distinct from true or length(coalesce(p_note,''))>500 then raise exception 'Confirm actual customer agreement or action';end if;
 select * into o from public.launch_orders where id=p_order for update;
 if o.id is null or o.status<>'confirmed' or o.fulfillment_stage is distinct from p_expected or o.fulfillment_stage='delivered' then raise exception 'Order changed; refresh';end if;
 if exists(select 1 from public.launch_order_items i join public.simple_sale_offers s on s.id=i.offer_id where i.order_id=o.id and s.kind in ('GROUP_DEAL','COMMUNITY_POOL')) then raise exception 'Shared quote settlement required';end if;
 nxt=o.fulfillment_stage;pay=o.payment_status;method=o.payment_method;
 case p_action
 when 'select_cod' then
  if nxt<>'awaiting_packing' or pay<>'pending' or o.recipient_id is not null or method is not null then raise exception 'Payment choice locked';end if;method='cod';notice='Cash on delivery confirmed / ক্যাশ অন ডেলিভারি নিশ্চিত';
 when 'packing' then
  if nxt<>'awaiting_packing' or not coalesce(method='cod' or (method in ('bkash','legacy_transfer') and pay='verified'),false) then raise exception 'Select COD or verify advance payment first';end if;nxt='packing';notice='Packing started / প্যাকিং শুরু হয়েছে';
 when 'packed' then if nxt<>'packing' then raise exception 'Start packing first';end if;nxt='packed';notice='Packed and ready / প্যাকিং সম্পন্ন';
 when 'dispatched' then if nxt<>'packed' then raise exception 'Finish packing first';end if;nxt='dispatched';notice=case when o.fulfillment='pickup' then 'Ready for pickup / সংগ্রহের জন্য প্রস্তুত' else 'Dispatched / ডেলিভারির জন্য পাঠানো হয়েছে' end;
 when 'delivered' then
  if nxt<>'dispatched' or length(btrim(coalesce(p_note,'')))<3 or not coalesce(method='cod' or pay='verified',false) then raise exception 'Confirm actual handover and payment receipt';end if;
  nxt='delivered';if method='cod' then pay='verified';end if;notice='Order completed / অর্ডার সম্পন্ন';
 else raise exception 'Unknown action';end case;
 update public.launch_orders set fulfillment_stage=nxt,payment_method=method,payment_status=pay,reviewed_by=u where id=o.id;
 insert into public.launch_fulfillment_events(order_id,actor,action,note) values(o.id,u,p_action,coalesce(p_note,''));
 insert into public.notifications(user_id,kind,title,body,href,dedupe_key) values(o.customer_id,'launch_order_update',notice,'Order #'||upper(left(o.id::text,8)),'/launch-orders/'||o.id,'launch:'||o.id||':'||p_action) on conflict(user_id,dedupe_key) do nothing;
end $$;
revoke all on function private.launch_advance_fulfillment(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function private.launch_advance_fulfillment(uuid,text,text,text,boolean) to authenticated;
create function public.launch_advance_fulfillment(p_order uuid,p_expected text,p_action text,p_note text,p_attested boolean) returns void language sql security invoker set search_path='' as $$select private.launch_advance_fulfillment(p_order,p_expected,p_action,p_note,p_attested)$$;
revoke all on function public.launch_advance_fulfillment(uuid,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.launch_advance_fulfillment(uuid,text,text,text,boolean) to authenticated;
-- In-app notices for original approval / cancellation / verified transfer, independent of social messaging.
create function private.launch_review_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare evt text;ttl text;
begin
 if old.status is distinct from new.status then evt=new.status;ttl=case new.status when 'confirmed' then 'Order approved / অর্ডার অনুমোদিত' when 'cancelled' then 'Order cancelled / অর্ডার বাতিল' end;
 elsif old.payment_status<>'verified' and new.payment_status='verified' and new.fulfillment_stage<>'delivered' then evt='payment_verified';ttl='Payment verified / পেমেন্ট যাচাই হয়েছে';end if;
 if ttl is not null then insert into public.notifications(user_id,kind,title,body,href,dedupe_key) values(new.customer_id,'launch_order_update',ttl,'Order #'||upper(left(new.id::text,8)),'/launch-orders/'||new.id,'launch:'||new.id||':'||evt) on conflict(user_id,dedupe_key) do nothing;end if;
 return new;
end $$;
revoke all on function private.launch_review_notice() from public,anon,authenticated;
create trigger launch_review_notice after update on public.launch_orders for each row execute function private.launch_review_notice();
