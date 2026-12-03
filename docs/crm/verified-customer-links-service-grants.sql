-- Keep the service-role webhook's grant scoped to a dedicated non-exposed schema.
create schema crm_link_private;
revoke all on schema crm_link_private from public,anon,authenticated;
grant usage on schema crm_link_private to service_role;
alter table private.crm_customer_link_challenges set schema crm_link_private;
grant select,update on crm_link_private.crm_customer_link_challenges to service_role;
grant select on public.crm_verified_customer_links to service_role;
do $$
declare d text;
begin
 select pg_get_functiondef('private.crm_customer_link(text,text)'::regprocedure) into d;
 execute replace(d,'private.crm_customer_link_challenges','crm_link_private.crm_customer_link_challenges');
 select pg_get_functiondef('public.crm_ingest_meta_profile(text,text,text,text,text,timestamptz,text,text)'::regprocedure) into d;
 execute replace(d,'private.crm_customer_link_challenges','crm_link_private.crm_customer_link_challenges');
end $$;
