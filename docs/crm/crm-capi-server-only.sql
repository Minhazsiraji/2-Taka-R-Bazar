-- Only server-side delivery code may claim or certify the provider receipt.
do $$
declare d text;
begin
 select pg_get_functiondef('private.crm_capi_claim(uuid,text,text)'::regprocedure) into d;
 d=replace(d,'private.crm_capi_claim(p_source uuid, p_event text, p_channel text)','private.crm_capi_claim_server(p_actor uuid, p_source uuid, p_event text, p_channel text)');
 d=replace(d,'actor uuid:=auth.uid()','actor uuid:=p_actor');
 if position('crm_capi_claim_server(' in d)=0 or position('actor uuid:=p_actor' in d)=0 then raise exception 'Claim anchor changed';end if;
 execute d;
 select pg_get_functiondef('private.crm_capi_finish(uuid,text)'::regprocedure) into d;
 d=replace(d,'private.crm_capi_finish(p_id uuid, p_state text)','private.crm_capi_finish_server(p_actor uuid, p_id uuid, p_state text)');
 d=replace(d,'auth.uid()','p_actor');
 if position('crm_capi_finish_server(' in d)=0 then raise exception 'Finish anchor changed';end if;
 execute d;
end $$;
revoke all on function private.crm_capi_claim_server(uuid,uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function private.crm_capi_finish_server(uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function private.crm_capi_claim(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function private.crm_capi_finish(uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.crm_capi_claim(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function public.crm_capi_finish(uuid,text) from public,anon,authenticated,service_role;
create function public.crm_capi_claim_server(p_actor uuid,p_source uuid,p_event text,p_channel text) returns jsonb language sql security definer set search_path='' as $$select private.crm_capi_claim_server(p_actor,p_source,p_event,p_channel)$$;
create function public.crm_capi_finish_server(p_actor uuid,p_id uuid,p_state text) returns void language sql security definer set search_path='' as $$select private.crm_capi_finish_server(p_actor,p_id,p_state)$$;
revoke all on function public.crm_capi_claim_server(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.crm_capi_finish_server(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.crm_capi_claim_server(uuid,uuid,text,text) to service_role;
grant execute on function public.crm_capi_finish_server(uuid,uuid,text) to service_role;
