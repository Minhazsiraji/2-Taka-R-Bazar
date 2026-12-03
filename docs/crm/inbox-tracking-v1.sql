-- Owner-specific read receipts. No changes to message contents or sending.
create table public.crm_inbox_reads(
 message_id uuid not null references public.crm_messages(id) on delete cascade,
 reader_id uuid not null references auth.users(id) on delete cascade,
 read_at timestamptz not null default now(),
 primary key(reader_id,message_id)
);
alter table public.crm_inbox_reads enable row level security;
revoke all on public.crm_inbox_reads from public,anon,authenticated;
grant select,insert,delete on public.crm_inbox_reads to authenticated;
create policy crm_reads_select on public.crm_inbox_reads for select to authenticated using(reader_id=(select auth.uid()) and exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='super_admin'));
create policy crm_reads_insert on public.crm_inbox_reads for insert to authenticated with check(reader_id=(select auth.uid()) and exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='super_admin') and exists(select 1 from public.crm_messages m where m.id=message_id and m.direction='inbound'));
create policy crm_reads_delete on public.crm_inbox_reads for delete to authenticated using(reader_id=(select auth.uid()) and exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='super_admin'));
create index crm_inbox_reads_message_idx on public.crm_inbox_reads(message_id);
create function public.crm_mark_inbox_read(p_conversation uuid,p_messages uuid[]) returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=auth.uid() and role='super_admin') then raise exception 'Access denied' using errcode='42501';end if;
 if coalesce(cardinality(p_messages),0)>100 then raise exception 'Too many messages';end if;
 insert into public.crm_inbox_reads(reader_id,message_id)
 select auth.uid(),m.id from public.crm_messages m where m.conversation_id=p_conversation and m.direction='inbound' and m.id=any(p_messages)
 on conflict do nothing;
 get diagnostics n=row_count;return n;
end $$;
create function public.crm_mark_inbox_unread(p_conversation uuid) returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.user_roles where user_id=auth.uid() and role='super_admin') then raise exception 'Access denied' using errcode='42501';end if;
 delete from public.crm_inbox_reads where reader_id=auth.uid() and message_id=(select m.id from public.crm_messages m where m.conversation_id=p_conversation and m.direction='inbound' order by m.occurred_at desc,m.received_at desc,m.id desc limit 1);
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.crm_mark_inbox_read(uuid,uuid[]) from public,anon,authenticated;
revoke all on function public.crm_mark_inbox_unread(uuid) from public,anon,authenticated;
grant execute on function public.crm_mark_inbox_read(uuid,uuid[]) to authenticated;
grant execute on function public.crm_mark_inbox_unread(uuid) to authenticated;
create view public.crm_inbox_queue with(security_invoker=true) as
select c.id,c.state,c.created_at,i.channel,i.contact_id,p.display_name,p.supplied_phone,
 coalesce(lastmsg.occurred_at,c.created_at) as last_activity,
 lastmsg.direction as last_direction,left(lastmsg.body,180) as preview,lastmsg.is_test as latest_is_test,
 coalesce(s.unread,0)::integer as unread_count,s.last_inbound,s.last_outbound,
 coalesce(s.last_inbound>s.last_outbound,s.last_inbound is not null) as needs_reply,
 (s.last_outbound is not null and (s.last_inbound is null or s.last_outbound>=s.last_inbound)) as replied,
 exists(select 1 from public.crm_outbound_requests o where o.conversation_id=c.id and o.state in ('sending','uncertain')) as send_pending
from public.crm_conversations c join public.crm_identities i on i.id=c.identity_id join public.crm_contacts p on p.id=i.contact_id
left join lateral(select count(*) filter(where m.direction='inbound' and r.message_id is null) as unread,max(m.occurred_at) filter(where m.direction='inbound') as last_inbound,max(m.occurred_at) filter(where m.direction='outbound') as last_outbound from public.crm_messages m left join public.crm_inbox_reads r on r.message_id=m.id and r.reader_id=(select auth.uid()) where m.conversation_id=c.id) s on true
left join lateral(select m.occurred_at,m.direction,m.body,m.is_test from public.crm_messages m where m.conversation_id=c.id order by m.occurred_at desc,m.received_at desc,m.id desc limit 1) lastmsg on true
where exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='super_admin');
revoke all on public.crm_inbox_queue from public,anon,authenticated;
grant select on public.crm_inbox_queue to authenticated;
