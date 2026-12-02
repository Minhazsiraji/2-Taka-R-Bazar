-- Outbound requests are durable and never automatically retried after uncertainty.
create table public.crm_outbound_requests(
 id uuid primary key, conversation_id uuid not null references public.crm_conversations(id),
 actor_id uuid not null references auth.users(id), body text not null check(length(btrim(body)) between 1 and 1000),
 state text not null default 'sending' check(state in ('sending','accepted','rejected','uncertain')),
 provider_message_id text, created_at timestamptz not null default now(), finished_at timestamptz
);
alter table public.crm_outbound_requests enable row level security;
revoke all on public.crm_outbound_requests from public,anon,authenticated;
grant select on public.crm_outbound_requests to authenticated;
grant select,insert,update on public.crm_outbound_requests to service_role;
create policy crm_owner_read on public.crm_outbound_requests for select to authenticated using(exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role::text='super_admin'));
create index crm_outbound_conversation_time_idx on public.crm_outbound_requests(conversation_id,created_at desc);
create function public.crm_claim_reply(p_id uuid,p_conversation uuid,p_actor uuid,p_body text,p_account text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.user_roles where user_id=p_actor and role::text='super_admin') then raise exception 'Unauthorized';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_conversation::text,71544));
 if not exists(select 1 from public.crm_conversations c join public.crm_identities i on i.id=c.identity_id where c.id=p_conversation and c.state='open' and i.channel in ('whatsapp','messenger') and i.account_key=p_account) then raise exception 'Wrong account';end if;
 if not exists(select 1 from public.crm_messages where conversation_id=p_conversation and direction='inbound' and occurred_at between now()-interval '23 hours 55 minutes' and now()) then raise exception 'Reply window closed';end if;
 if exists(select 1 from public.crm_outbound_requests where id=p_id or (conversation_id=p_conversation and (state in ('sending','uncertain') or created_at>now()-interval '10 seconds'))) then return false;end if;
 insert into public.crm_outbound_requests(id,conversation_id,actor_id,body) values(p_id,p_conversation,p_actor,p_body);
 return true;
end $$;
create function public.crm_finish_reply(p_id uuid,p_state text,p_message text)
returns void language plpgsql security invoker set search_path='' as $$
declare o public.crm_outbound_requests%rowtype;
begin
 if p_state not in ('accepted','rejected','uncertain') then raise exception 'Invalid result';end if;
 select * into o from public.crm_outbound_requests where id=p_id and state='sending' for update;
 if not found then raise exception 'Request already finalized';end if;
 if p_state='accepted' then
 if length(coalesce(p_message,'')) not between 1 and 255 then raise exception 'Invalid provider receipt';end if;
 insert into public.crm_messages(conversation_id,provider_message_id,direction,body,occurred_at) values(o.conversation_id,p_message,'outbound',o.body,now()) on conflict(conversation_id,provider_message_id) do nothing;
 end if;
 update public.crm_outbound_requests set state=p_state,provider_message_id=p_message,finished_at=now() where id=p_id;
end $$;
revoke all on function public.crm_claim_reply(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.crm_claim_reply(uuid,uuid,uuid,text,text) to service_role;
revoke all on function public.crm_finish_reply(uuid,text,text) from public,anon,authenticated;
grant execute on function public.crm_finish_reply(uuid,text,text) to service_role;
