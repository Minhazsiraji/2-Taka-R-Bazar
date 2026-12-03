alter table public.simple_sale_cycle_quotes add constraint shared_pickup_zero_delivery_fee check(fulfillment is distinct from 'pickup' or delivery_fee is null or delivery_fee=0);
alter table public.launch_orders add constraint launch_pickup_zero_delivery_fee check(fulfillment is distinct from 'pickup' or delivery_fee is null or delivery_fee=0);
alter table public.launch_orders add constraint launch_delivery_fee_limit check(delivery_fee is null or delivery_fee between 0 and 10000);
