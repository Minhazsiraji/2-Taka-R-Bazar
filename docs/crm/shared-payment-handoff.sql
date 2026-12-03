-- A verified shared settlement inserts its canonical launch order directly.
-- Derive the payment label from the actual recipient instead of treating it as unselected.
create function private.launch_classify_inserted_transfer() returns trigger language plpgsql set search_path='' as $$
begin
 if new.payment_method is null and new.recipient_id is not null and new.payment_status in ('submitted','verified') then
  select case when p.method='bkash' then 'bkash' else 'legacy_transfer' end into new.payment_method from public.pilot_payment_recipients p where p.id=new.recipient_id;
 end if;
 return new;
end $$;
revoke all on function private.launch_classify_inserted_transfer() from public,anon,authenticated;
create trigger launch_classify_inserted_transfer before insert on public.launch_orders for each row execute function private.launch_classify_inserted_transfer();
