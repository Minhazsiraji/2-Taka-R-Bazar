-- Pre-resolved SQL bodies allow the invoker to call the narrowly granted private helper without granting schema usage.
create or replace function public.meta_funnel_claim(p_event_id uuid,p_event_name text,p_key text) returns text language sql security invoker set search_path='' begin atomic select private.meta_funnel_claim(p_event_id,p_event_name,p_key); end;
create or replace function public.meta_funnel_finish(p_event_id uuid,p_state text,p_key text) returns boolean language sql security invoker set search_path='' begin atomic select private.meta_funnel_finish(p_event_id,p_state,p_key); end;
create or replace function public.meta_website_health() returns jsonb language sql stable security invoker set search_path='' begin atomic select private.meta_website_health(); end;
