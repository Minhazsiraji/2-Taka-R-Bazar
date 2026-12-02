grant update(display_name,supplied_phone) on public.crm_contacts to authenticated;
create policy crm_owner_contact_update on public.crm_contacts for update to authenticated using(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role::text='super_admin')) with check(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role::text='super_admin'));
create function public.crm_update_conversation_contact(p_conversation uuid,p_name text,p_phone text)
returns void language plpgsql security invoker set search_path='' as $$
declare cid uuid;
begin
 if not exists(select 1 from public.user_roles where user_id=auth.uid() and role::text='super_admin') then raise exception 'Access denied' using errcode='42501';end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 120 or (p_phone is not null and p_phone !~ '^[+]8801[3-9][0-9]{8}$') then raise exception 'Invalid contact';end if;
 select i.contact_id into cid from public.crm_conversations c join public.crm_identities i on i.id=c.identity_id where c.id=p_conversation;
 if cid is null then raise exception 'Conversation unavailable';end if;
 update public.crm_contacts set display_name=btrim(p_name),supplied_phone=p_phone where id=cid;
 if not found then raise exception 'Contact unavailable';end if;
end $$;
revoke all on function public.crm_update_conversation_contact(uuid,text,text) from public,anon,authenticated;
grant execute on function public.crm_update_conversation_contact(uuid,text,text) to authenticated;
