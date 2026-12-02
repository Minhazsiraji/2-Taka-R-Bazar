-- CRM V1.1 candidate for isolated database testing. Do not apply to production
-- before review, role tests and approval of the release. No existing table altered.
begin;
create table public.crm_contacts (
 id uuid primary key default gen_random_uuid(),
 display_name text not null check (length(btrim(display_name)) between 1 and 120),
 supplied_phone text check (supplied_phone is null or supplied_phone ~ '^\+8801[3-9][0-9]{8}$'),
 profile_id uuid unique references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
create table public.crm_identities (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references public.crm_contacts(id) on delete cascade,
 channel text not null check (channel in ('messenger','whatsapp','website','app')),
 account_key text not null check (length(account_key) between 1 and 255),
 external_id text not null check (length(external_id) between 1 and 255),
 verified_at timestamptz,
 unique(channel,account_key,external_id)
);
create table public.crm_conversations (
 id uuid primary key default gen_random_uuid(),
 identity_id uuid not null references public.crm_identities(id) on delete cascade,
 state text not null default 'open' check (state in ('open','resolved')),
 created_at timestamptz not null default now(),
 unique(identity_id)
);
create table public.crm_messages (
 id uuid primary key default gen_random_uuid(),
 conversation_id uuid not null references public.crm_conversations(id) on delete cascade,
 provider_message_id text not null check (length(provider_message_id) between 1 and 255),
 direction text not null check (direction in ('inbound','outbound')),
 body text check (length(body)<=16000),
 occurred_at timestamptz not null,
 received_at timestamptz not null default now(),
 unique(conversation_id,provider_message_id)
);
create table public.crm_leads (
 id uuid primary key default gen_random_uuid(),
 contact_id uuid not null references public.crm_contacts(id) on delete cascade,
 source text not null check (source in ('messenger','whatsapp','website','app','manual','unknown')),
 capture_method text not null default 'manual' check (capture_method in ('manual','provider','first_party')),
 interest text not null check(length(btrim(interest)) between 1 and 500),
 stage text not null default 'new' check (stage in ('new','contacted','qualified','awaiting_commitment','awaiting_confirmation','awaiting_payment','lost')),
 created_by uuid references auth.users(id) on delete set null default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table public.crm_followups (
 id uuid primary key default gen_random_uuid(),
 lead_id uuid not null references public.crm_leads(id) on delete cascade,
 due_at timestamptz not null,
 note text not null check(length(btrim(note)) between 1 and 1000),
 completed_at timestamptz,
 created_at timestamptz not null default now()
);
create index crm_leads_contact_idx on public.crm_leads(contact_id);
create index crm_leads_created_idx on public.crm_leads(created_at desc);
create index crm_identities_contact_idx on public.crm_identities(contact_id);
create index crm_messages_timeline_idx on public.crm_messages(conversation_id,occurred_at desc);
create index crm_followups_due_idx on public.crm_followups(due_at) where completed_at is null;
create index crm_followups_lead_idx on public.crm_followups(lead_id);
-- Existing self-readable user_roles; no editable metadata and no definer bypass.
do $$
declare t text;
begin
 foreach t in array array['crm_contacts','crm_identities','crm_conversations','crm_messages','crm_leads','crm_followups'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy crm_super_admin_read on public.%I for select to authenticated using (exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text=''super_admin''))',t);
 end loop;
end $$;
grant insert(id,display_name,supplied_phone) on public.crm_contacts to authenticated;
grant insert(id,contact_id,source,interest) on public.crm_leads to authenticated;
grant update(stage,updated_at) on public.crm_leads to authenticated;
grant insert(lead_id,due_at,note), update(completed_at) on public.crm_followups to authenticated;
create policy crm_super_admin_contact_insert on public.crm_contacts for insert to authenticated
 with check (profile_id is null and exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'));
create policy crm_super_admin_lead_insert on public.crm_leads for insert to authenticated
 with check (capture_method='manual' and stage='new' and created_by=(select auth.uid()) and exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'));
create policy crm_super_admin_lead_update on public.crm_leads for update to authenticated
 using (exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'))
 with check (exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'));
create policy crm_super_admin_followup_insert on public.crm_followups for insert to authenticated
 with check (completed_at is null and exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'));
create policy crm_super_admin_followup_update on public.crm_followups for update to authenticated
 using (exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'))
 with check (exists (select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin'));
-- Atomic, replay-safe manual contact + lead. A supplied phone is not verified.
create function public.crm_create_manual_lead(p_id uuid,p_name text,p_phone text,p_source text,p_interest text)
returns uuid language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.user_roles ur where ur.user_id=(select auth.uid()) and ur.role::text='super_admin') then
  raise exception 'CRM access denied' using errcode='42501';
 end if;
 if p_id is null or p_name is null or p_interest is null or p_source is null then
  raise exception 'Invalid lead' using errcode='22023';
 end if;
 insert into public.crm_contacts(id,display_name,supplied_phone)
 values(p_id,btrim(p_name),nullif(btrim(p_phone),'')) on conflict(id) do nothing;
 if not exists(select 1 from public.crm_contacts c where c.id=p_id and c.display_name=btrim(p_name) and c.supplied_phone is not distinct from nullif(btrim(p_phone),'')) then
  raise exception 'Request identity conflict' using errcode='22023';
 end if;
 insert into public.crm_leads(id,contact_id,source,interest)
 values(p_id,p_id,p_source,btrim(p_interest)) on conflict(id) do nothing;
 if not exists(select 1 from public.crm_leads l where l.id=p_id and l.contact_id=p_id and l.source=p_source and l.interest=btrim(p_interest) and l.created_by=(select auth.uid())) then
  raise exception 'Request payload conflict' using errcode='22023';
 end if;
 return p_id;
end $$;
revoke all on function public.crm_create_manual_lead(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.crm_create_manual_lead(uuid,text,text,text,text) to authenticated;
commit;
