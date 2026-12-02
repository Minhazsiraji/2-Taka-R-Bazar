-- Enrich only the same provider identity; no phone-based cross-channel merging.
grant update(display_name,supplied_phone) on public.crm_contacts to service_role;
create function public.crm_ingest_meta_profile(p_channel text,p_account text,p_sender text,p_message text,p_body text,p_occurred timestamptz,p_name text,p_phone text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare accepted boolean; cid uuid;
begin
 accepted:=public.crm_ingest_meta_text(p_channel,p_account,p_sender,p_message,p_body,p_occurred);
 select contact_id into cid from public.crm_identities where channel=p_channel and account_key=p_account and external_id=p_sender;
 if cid is not null then
 update public.crm_contacts set
 display_name=case when display_name in ('WhatsApp contact','Messenger contact') and length(btrim(coalesce(p_name,''))) between 1 and 120 then btrim(p_name) else display_name end,
 supplied_phone=case when supplied_phone is null and p_channel='whatsapp' and p_phone=('+'||p_sender) and p_phone ~ '^[+]8801[3-9][0-9]{8}$' then p_phone else supplied_phone end
 where id=cid;
 end if;
 return accepted;
end $$;
revoke all on function public.crm_ingest_meta_profile(text,text,text,text,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.crm_ingest_meta_profile(text,text,text,text,text,timestamptz,text,text) to service_role;
