alter table public.launch_orders add column is_test boolean not null default false;
-- Explicit owner UAT order only; never infer test status from name or date.
update public.launch_orders set is_test=true where id='7bcbf109-0296-4a47-803f-59a099812a0d' and status='cancelled' and payment_status='pending' and staff_note like 'Owner UAT cleanup:%';
