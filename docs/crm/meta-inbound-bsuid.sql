-- Server-only ingestion, after provider HMAC and asset validation.
create or replace function public.crm_ingest_meta_text(p_channel text,p_account text,p_sender text,p_message text,p_body text,p_occurred timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
declare cid uuid; iid uuid; vid uuid; mid uuid;
begin
 if p_channel not in ('whatsapp','messenger') or coalesce(p_account,'') !~ '^[0-9]{1,64}$' or (coalesce(p_sender,'') !~ '^[0-9]{1,64} or length(coalesce(p_message,'')) not between 1 and 255 or length(coalesce(p_body,'')) not between 1 and 16000 or p_occurred is null then raise exception 'Invalid inbound message';end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_channel,p_account,p_sender)::text,71543));
 select id,contact_id into iid,cid from public.crm_identities where channel=p_channel and account_key=p_account and external_id=p_sender;
 if iid is null then
 insert into public.crm_contacts(display_name) values(case when p_channel='whatsapp' then 'WhatsApp contact' else 'Messenger contact' end) returning id into cid;
 insert into public.crm_identities(contact_id,channel,account_key,external_id,verified_at) values(cid,p_channel,p_account,p_sender,now()) returning id into iid;
 end if;
 insert into public.crm_conversations(identity_id) values(iid) on conflict(identity_id) do update set state='open' returning id into vid;
 insert into public.crm_messages(conversation_id,provider_message_id,direction,body,occurred_at) values(vid,p_message,'inbound',p_body,p_occurred) on conflict(conversation_id,provider_message_id) do nothing returning id into mid;
 if mid is null then return false;end if;
 if not exists(select 1 from public.crm_leads where contact_id=cid and source=p_channel and stage<>'lost' and not exists(select 1 from public.crm_manual_orders o where o.lead_id=crm_leads.id)) then
 insert into public.crm_leads(contact_id,source,capture_method,interest) values(cid,p_channel,'provider',left(p_body,500));
 end if;
 return true;
end $$;
 and (p_channel <> 'whatsapp' or coalesce(p_sender,'') !~ '^[A-Z]{2}[.][A-Za-z0-9]{1,128} or length(coalesce(p_message,'')) not between 1 and 255 or length(coalesce(p_body,'')) not between 1 and 16000 or p_occurred is null then raise exception 'Invalid inbound message';end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_channel,p_account,p_sender)::text,71543));
 select id,contact_id into iid,cid from public.crm_identities where channel=p_channel and account_key=p_account and external_id=p_sender;
 if iid is null then
 insert into public.crm_contacts(display_name) values(case when p_channel='whatsapp' then 'WhatsApp contact' else 'Messenger contact' end) returning id into cid;
 insert into public.crm_identities(contact_id,channel,account_key,external_id,verified_at) values(cid,p_channel,p_account,p_sender,now()) returning id into iid;
 end if;
 insert into public.crm_conversations(identity_id) values(iid) on conflict(identity_id) do update set state='open' returning id into vid;
 insert into public.crm_messages(conversation_id,provider_message_id,direction,body,occurred_at) values(vid,p_message,'inbound',p_body,p_occurred) on conflict(conversation_id,provider_message_id) do nothing returning id into mid;
 if mid is null then return false;end if;
 if not exists(select 1 from public.crm_leads where contact_id=cid and source=p_channel and stage<>'lost' and not exists(select 1 from public.crm_manual_orders o where o.lead_id=crm_leads.id)) then
 insert into public.crm_leads(contact_id,source,capture_method,interest) values(cid,p_channel,'provider',left(p_body,500));
 end if;
 return true;
end $$;
)) or length(coalesce(p_message,'')) not between 1 and 255 or length(coalesce(p_body,'')) not between 1 and 16000 or p_occurred is null then raise exception 'Invalid inbound message';end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_channel,p_account,p_sender)::text,71543));
 select id,contact_id into iid,cid from public.crm_identities where channel=p_channel and account_key=p_account and external_id=p_sender;
 if iid is null then
 insert into public.crm_contacts(display_name) values(case when p_channel='whatsapp' then 'WhatsApp contact' else 'Messenger contact' end) returning id into cid;
 insert into public.crm_identities(contact_id,channel,account_key,external_id,verified_at) values(cid,p_channel,p_account,p_sender,now()) returning id into iid;
 end if;
 insert into public.crm_conversations(identity_id) values(iid) on conflict(identity_id) do update set state='open' returning id into vid;
 insert into public.crm_messages(conversation_id,provider_message_id,direction,body,occurred_at) values(vid,p_message,'inbound',p_body,p_occurred) on conflict(conversation_id,provider_message_id) do nothing returning id into mid;
 if mid is null then return false;end if;
 if not exists(select 1 from public.crm_leads where contact_id=cid and source=p_channel and stage<>'lost' and not exists(select 1 from public.crm_manual_orders o where o.lead_id=crm_leads.id)) then
 insert into public.crm_leads(contact_id,source,capture_method,interest) values(cid,p_channel,'provider',left(p_body,500));
 end if;
 return true;
end $$;

revoke all on function public.crm_ingest_meta_text(text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.crm_ingest_meta_text(text,text,text,text,text,timestamptz) to service_role;
