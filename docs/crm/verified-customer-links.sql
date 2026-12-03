-- Verified social linking. No phone-number inference or destructive contact merges.
create table public.crm_verified_customer_links(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.profiles(id) on delete cascade,
 identity_id uuid not null references public.crm_identities(id) on delete cascade,
 channel text not null check(channel in ('messenger','whatsapp')),
 linked_at timestamptz not null default now(),
 revoked_at timestamptz
);
create unique index crm_verified_link_identity_active on public.crm_verified_customer_links(identity_id) where revoked_at is null;
create unique index crm_verified_link_profile_channel_active on public.crm_verified_customer_links(profile_id,channel) where revoked_at is null;
create index crm_verified_link_identity_history on public.crm_verified_customer_links(identity_id);
create index crm_verified_link_profile_history on public.crm_verified_customer_links(profile_id);
alter table public.crm_verified_customer_links enable row level security;
revoke all on public.crm_verified_customer_links from public,anon,authenticated;
grant select on public.crm_verified_customer_links to authenticated;
create policy crm_verified_link_owner_read on public.crm_verified_customer_links for select to authenticated using(private.has_role((select auth.uid()),'super_admin'));

create table private.crm_customer_link_challenges(
 profile_id uuid not null references public.profiles(id) on delete cascade,
 channel text not null check(channel in ('messenger','whatsapp')),
 digest bytea not null unique,
 issued_at timestamptz not null,
 expires_at timestamptz not null,
 identity_id uuid references public.crm_identities(id) on delete cascade,
 received_at timestamptz,
 consumed_at timestamptz,
 primary key(profile_id,channel)
);
create index crm_customer_link_challenge_identity on private.crm_customer_link_challenges(identity_id);
alter table private.crm_customer_link_challenges enable row level security;
revoke all on private.crm_customer_link_challenges from public,anon,authenticated;

create function private.crm_customer_link(p_action text,p_channel text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ch private.crm_customer_link_challenges%rowtype; code text; now_at timestamptz:=now(); linked boolean;
begin
 if u is null or p_channel is null or p_channel not in ('whatsapp','messenger') or p_action is null or p_action not in ('issue','status','confirm','revoke') then raise exception 'Invalid link request' using errcode='42501';end if;
 if not exists(select 1 from public.profiles where id=u) then raise exception 'Profile required';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||':'||p_channel,81460));
 select exists(select 1 from public.crm_verified_customer_links where profile_id=u and channel=p_channel and revoked_at is null) into linked;
 select * into ch from private.crm_customer_link_challenges where profile_id=u and channel=p_channel for update;
 if p_action='status' then
  return jsonb_build_object('state',case when linked then 'linked' when ch.expires_at>now_at and ch.consumed_at is null then case when ch.received_at is not null then 'received' else 'pending' end else 'unlinked' end);
 elsif p_action='revoke' then
  update public.crm_verified_customer_links set revoked_at=now_at where profile_id=u and channel=p_channel and revoked_at is null;
  update private.crm_customer_link_challenges set consumed_at=now_at where profile_id=u and channel=p_channel and consumed_at is null;
  return jsonb_build_object('state','unlinked');
 elsif linked then return jsonb_build_object('state','linked');
 elsif p_action='issue' then
  if ch.issued_at>now_at-interval '30 seconds' then return jsonb_build_object('state','wait');end if;
  code=replace(gen_random_uuid()::text,'-','');
  insert into private.crm_customer_link_challenges(profile_id,channel,digest,issued_at,expires_at)
  values(u,p_channel,sha256(convert_to(code,'UTF8')),now_at,now_at+interval '10 minutes')
  on conflict(profile_id,channel) do update set digest=excluded.digest,issued_at=excluded.issued_at,expires_at=excluded.expires_at,identity_id=null,received_at=null,consumed_at=null;
  return jsonb_build_object('state','pending','code','2TBR LINK '||code);
 elsif ch.identity_id is null or ch.received_at is null or ch.expires_at<=now_at or ch.consumed_at is not null then return jsonb_build_object('state','not_ready');
 end if;
 if not exists(select 1 from public.crm_identities i where i.id=ch.identity_id and i.channel=p_channel and i.verified_at is not null) then return jsonb_build_object('state','not_ready');end if;
 insert into public.crm_verified_customer_links(profile_id,identity_id,channel) values(u,ch.identity_id,p_channel) on conflict do nothing;
 if not found then return jsonb_build_object('state','conflict');end if;
 update private.crm_customer_link_challenges set consumed_at=now_at where profile_id=u and channel=p_channel;
 return jsonb_build_object('state','linked');
end $$;
revoke all on function private.crm_customer_link(text,text) from public,anon,authenticated;
grant execute on function private.crm_customer_link(text,text) to authenticated;
create function public.crm_customer_link(p_action text,p_channel text) returns jsonb
language sql security invoker set search_path='' as $$select private.crm_customer_link(p_action,p_channel)$$;
revoke all on function public.crm_customer_link(text,text) from public,anon,authenticated;
grant execute on function public.crm_customer_link(text,text) to authenticated;

-- Service-role-only webhook entrypoint. Linking messages are not sales enquiries.
-- Normal message ingestion remains unchanged. Codes are never saved in CRM message/lead bodies.
create or replace function public.crm_ingest_meta_profile(p_channel text,p_account text,p_sender text,p_message text,p_body text,p_occurred timestamptz,p_name text,p_phone text)
returns boolean language plpgsql set search_path='' as $$
declare accepted boolean; cid uuid; iid uuid; vid uuid; mid uuid; ch private.crm_customer_link_challenges%rowtype;
begin
 if left(upper(btrim(coalesce(p_body,''))),10)='2TBR LINK ' then
  if btrim(p_body) !~ '^2TBR LINK [a-f0-9]{32}$' or p_channel is null or p_account is null or not ((p_channel='whatsapp' and p_account='1285058724701694') or (p_channel='messenger' and p_account='222348314286085')) or coalesce(p_sender,'') !~ '^[0-9]{1,64}$' or length(coalesce(p_message,'')) not between 1 and 255 or p_occurred is null or p_occurred>now()+interval '1 minute' then return false;end if;
  select * into ch from private.crm_customer_link_challenges where digest=sha256(convert_to(substr(btrim(p_body),11),'UTF8')) and channel=p_channel and expires_at>now() and issued_at<=p_occurred and received_at is null and consumed_at is null for update;
  if not found then return false;end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_channel,p_account,p_sender)::text,71543));
  select id,contact_id into iid,cid from public.crm_identities where channel=p_channel and account_key=p_account and external_id=p_sender;
  if iid is null then
   insert into public.crm_contacts(display_name) values(case when p_channel='whatsapp' then 'WhatsApp contact' else 'Messenger contact' end) returning id into cid;
   insert into public.crm_identities(contact_id,channel,account_key,external_id,verified_at) values(cid,p_channel,p_account,p_sender,now()) returning id into iid;
  end if;
  if exists(select 1 from public.crm_verified_customer_links where identity_id=iid and revoked_at is null and profile_id<>ch.profile_id) then return false;end if;
  insert into public.crm_conversations(identity_id) values(iid) on conflict(identity_id) do update set state='open' returning id into vid;
  insert into public.crm_messages(conversation_id,provider_message_id,direction,body,occurred_at) values(vid,p_message,'inbound','[Website account linking requested; code redacted]',p_occurred) on conflict(conversation_id,provider_message_id) do nothing returning id into mid;
  if mid is null then return false;end if;
  update private.crm_customer_link_challenges set identity_id=iid,received_at=now() where profile_id=ch.profile_id and channel=p_channel;
  return true;
 end if;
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
