-- Non-destructive test classification. No stock or financial movement.
alter table public.crm_manual_orders add column is_test boolean not null default false;
alter table public.crm_messages add column is_test boolean not null default false;
alter table public.crm_leads add column is_test boolean not null default false;
