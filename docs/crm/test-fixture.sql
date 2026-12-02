-- Isolated PostgreSQL fixture only. Never run against 2TBR production.
-- This database must be empty and disposable.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
create table public.profiles(id uuid primary key);
create table public.user_roles(user_id uuid not null,role text not null,primary key(user_id,role));
alter table public.user_roles enable row level security;
grant select on public.user_roles to authenticated;
create policy roles_self_read on public.user_roles for select to authenticated using(user_id=(select auth.uid()));
insert into auth.users values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002'),('10000000-0000-0000-0000-000000000003');
insert into public.user_roles values ('10000000-0000-0000-0000-000000000001','super_admin'),('10000000-0000-0000-0000-000000000002','customer'),('10000000-0000-0000-0000-000000000003','admin');
