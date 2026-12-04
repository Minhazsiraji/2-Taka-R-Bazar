-- Privacy-minimal website CAPI transport receipts. No visitor identity or payload retention.
create table private.meta_funnel_receipts(
 event_id uuid primary key,
 event_name text not null check(event_name in ('PageView','ViewContent','AddToCart','InitiateCheckout')),
 state text not null default 'claimed' check(state in ('claimed','accepted','rejected','uncertain')),
 claimed_at timestamptz not null default now(),
 finished_at timestamptz
);
alter table private.meta_funnel_receipts enable row level security;
revoke all on private.meta_funnel_receipts from public,anon,authenticated;
create index meta_funnel_receipts_claimed_at_idx on private.meta_funnel_receipts(claimed_at);
create function private.meta_funnel_claim(p_event_id uuid,p_event_name text,p_key text) returns text language plpgsql security definer set search_path='' as $$
begin
 if not private.meta_campaign_authorized(p_key) or p_event_id is null or p_event_name is null or p_event_name not in ('PageView','ViewContent','AddToCart','InitiateCheckout') then return 'denied';end if;
 insert into private.meta_funnel_receipts(event_id,event_name) values(p_event_id,p_event_name) on conflict do nothing;
 if found then return 'claimed';else return 'duplicate';end if;
end $$;
create function private.meta_funnel_finish(p_event_id uuid,p_state text,p_key text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not private.meta_campaign_authorized(p_key) or p_state is null or p_state not in ('accepted','rejected','uncertain') then return false;end if;
 update private.meta_funnel_receipts set state=p_state,finished_at=now() where event_id=p_event_id and state='claimed';
 return found;
end $$;
create function private.meta_website_health() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare f jsonb; c jsonb;
begin
 if auth.uid() is null or not private.has_role(auth.uid(),'super_admin') then raise exception 'Owner access required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into f from (select event_name,case when state='claimed' and claimed_at<now()-interval '5 minutes' then 'uncertain' else state end as state,count(*) as count from private.meta_funnel_receipts where claimed_at>=now()-interval '7 days' group by 1,2) x;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into c from (select event_name,case when delivery_state='claimed' and claimed_at<now()-interval '5 minutes' then 'uncertain' else delivery_state end as state,count(*) as count from private.meta_conversion_claims where claimed_at>=now()-interval '7 days' group by 1,2) x;
 return jsonb_build_object('funnel',f,'conversions',c,'enabled',coalesce((select enabled from private.meta_campaign_dispatch_config where singleton),false),'eligible_consent_count',(select count(*) from private.meta_campaign_measurement where revoked_at is null and expires_at>now()),'window_days',7);
end $$;
create function public.meta_funnel_claim(p_event_id uuid,p_event_name text,p_key text) returns text language sql security invoker set search_path='' as $$select private.meta_funnel_claim(p_event_id,p_event_name,p_key)$$;
create function public.meta_funnel_finish(p_event_id uuid,p_state text,p_key text) returns boolean language sql security invoker set search_path='' as $$select private.meta_funnel_finish(p_event_id,p_state,p_key)$$;
create function public.meta_website_health() returns jsonb language sql stable security invoker set search_path='' as $$select private.meta_website_health()$$;
revoke all on function private.meta_funnel_claim(uuid,text,text),public.meta_funnel_claim(uuid,text,text),private.meta_funnel_finish(uuid,text,text),public.meta_funnel_finish(uuid,text,text),private.meta_website_health(),public.meta_website_health() from public,anon,authenticated;
grant execute on function private.meta_funnel_claim(uuid,text,text),public.meta_funnel_claim(uuid,text,text),private.meta_funnel_finish(uuid,text,text),public.meta_funnel_finish(uuid,text,text) to anon,authenticated;
grant execute on function private.meta_website_health(),public.meta_website_health() to authenticated;
-- Existing server key required even for anonymous website traffic. Daily cleanup keeps free-tier footprint small.
select cron.schedule('2tbr-meta-funnel-receipt-cleanup','29 2 * * *','delete from private.meta_funnel_receipts where claimed_at<now()-interval ''8 days'';');
