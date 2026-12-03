do $$
declare d text;
begin
 select pg_get_functiondef('private.crm_prepare_website_notice(text,uuid,text)'::regprocedure) into d;
 if position('on conflict(source_kind,source_id,event,revision) do nothing' in d)=0 then raise exception 'Unexpected notice definition';end if;
 execute replace(d,'on conflict(source_kind,source_id,event,revision) do nothing','on conflict do nothing');
end $$;
