-- Daily aggregate event counts independent of advertising settings.
create table private.website_funnel_daily (
  day date not null,
  event_name text not null check (event_name in ('PageView','ViewContent','AddToCart','InitiateCheckout')),
  event_count bigint not null default 0,
  primary key (day, event_name)
);
create table private.website_funnel_receipts (
  event_id uuid primary key,
  day date not null
);
create index website_funnel_receipts_expiry on private.website_funnel_receipts(day);
alter table private.website_funnel_daily enable row level security;
alter table private.website_funnel_receipts enable row level security;
revoke all on private.website_funnel_daily, private.website_funnel_receipts from public, anon, authenticated;

create function private.website_funnel_count(p_event text, p_id uuid, p_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare local_day date := timezone('Asia/Dhaka', now())::date;
begin
  -- The shared website-to-database key is independent of Meta dataset, token and event delivery.
  if p_key is null or char_length(p_key) <> 64 or not exists (
      select 1 from private.meta_campaign_dispatch_config
      where singleton and key_sha256 = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')
    ) or p_id is null or p_event is null
      or p_event not in ('PageView','ViewContent','AddToCart','InitiateCheckout') then
    return false;
  end if;

  insert into private.website_funnel_receipts(event_id, day) values (p_id, local_day)
    on conflict do nothing;
  if found then
    insert into private.website_funnel_daily as daily(day, event_name, event_count)
      values (local_day, p_event, 1)
      on conflict (day, event_name) do update set event_count = daily.event_count + 1;
  end if;
  return true;
end $$;

create function public.website_funnel_count(p_event text, p_id uuid, p_key text) returns boolean
language sql security invoker set search_path = ''
begin atomic
  select private.website_funnel_count(p_event, p_id, p_key);
end;

create function private.website_funnel_report() returns table (
  day date, page_views bigint, product_views bigint, cart_additions bigint,
  checkout_starts bigint, order_requests bigint, purchases bigint, purchase_bdt numeric
)
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := timezone('Asia/Dhaka', now())::date;
  start_at timestamptz := (today - 6)::timestamp at time zone 'Asia/Dhaka';
  end_at timestamptz := (today + 1)::timestamp at time zone 'Asia/Dhaka';
begin
  if auth.uid() is null or private.has_role(auth.uid(), 'super_admin') is not true then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  return query
  with genuine_orders as (
    select o.id, o.created_at, o.status, o.payment_status, o.fulfillment_stage,
      o.subtotal, o.delivery_fee, o.total_amount
    from public.launch_orders o
    where not o.is_test and (o.created_at >= start_at or o.fulfillment_stage = 'delivered')
      and not exists (select 1 from private.commerce_uat_customer_fixtures f where f.actor_id = o.customer_id)
      and exists (select 1 from public.launch_order_items i where i.order_id = o.id)
      and not exists (
        select 1 from public.launch_order_items i join public.products p on p.id = i.product_id
        where i.order_id = o.id and p.is_demo
      )
  ), requests as (
    select timezone('Asia/Dhaka', o.created_at)::date as local_day, count(*) as total
    from genuine_orders o where o.created_at >= start_at and o.created_at < end_at
    group by 1
  ), paid as (
    select timezone('Asia/Dhaka', delivered.created_at)::date as local_day,
      count(*) as total, sum(o.total_amount) as bdt
    from genuine_orders o
    cross join lateral (
      select min(f.created_at) as created_at from public.launch_fulfillment_events f
      where f.order_id = o.id and f.action = 'delivered'
    ) delivered
    where o.status = 'confirmed' and o.payment_status = 'verified' and o.fulfillment_stage = 'delivered'
      and o.total_amount > 0 and o.total_amount = o.subtotal + o.delivery_fee
      and delivered.created_at >= start_at and delivered.created_at < end_at
    group by 1
  ), activity as (
    select d.day as local_day,
      max(d.event_count) filter (where d.event_name = 'PageView') as views,
      max(d.event_count) filter (where d.event_name = 'ViewContent') as products,
      max(d.event_count) filter (where d.event_name = 'AddToCart') as carts,
      max(d.event_count) filter (where d.event_name = 'InitiateCheckout') as checkouts
    from private.website_funnel_daily d where d.day between today - 6 and today
    group by d.day
  )
  select today - n.i, coalesce(a.views, 0), coalesce(a.products, 0), coalesce(a.carts, 0),
    coalesce(a.checkouts, 0), coalesce(r.total, 0), coalesce(p.total, 0), coalesce(p.bdt, 0)
  from generate_series(0, 6) as n(i)
  left join activity a on a.local_day = today - n.i
  left join requests r on r.local_day = today - n.i
  left join paid p on p.local_day = today - n.i
  order by n.i;
end $$;

create function public.website_funnel_report() returns table (
  day date, page_views bigint, product_views bigint, cart_additions bigint,
  checkout_starts bigint, order_requests bigint, purchases bigint, purchase_bdt numeric
)
language sql stable security invoker set search_path = ''
begin atomic
  select * from private.website_funnel_report();
end;

revoke all on function private.website_funnel_count(text,uuid,text), public.website_funnel_count(text,uuid,text),
  private.website_funnel_report(), public.website_funnel_report() from public, anon, authenticated;
grant execute on function private.website_funnel_count(text,uuid,text), public.website_funnel_count(text,uuid,text) to anon;
grant execute on function private.website_funnel_report(), public.website_funnel_report() to authenticated;

select cron.schedule('2tbr-website-funnel-cleanup', '43 2 * * *', $job$
  delete from private.website_funnel_receipts where day < timezone('Asia/Dhaka', now())::date - 1;
  delete from private.website_funnel_daily where day < timezone('Asia/Dhaka', now())::date - 89;
$job$);

-- Keep genuine Facebook ad-click formats in the original order matching context.
create or replace function private.meta_campaign_register(p_order uuid,p_ip inet,p_agent text,p_fbp text,p_fbc text,p_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.launch_orders%rowtype;
begin
 if not private.meta_campaign_authorized(p_key) or u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or p_ip is null or p_agent is null or char_length(p_agent) not between 1 and 1024 then return false;end if;
 -- Discard malformed matching context without dropping a genuine, consented order.
 if p_fbp is not null and p_fbp !~ '^fb[.][0-9]{1,2}[.][0-9]{13}[.][0-9]{1,20}$' then p_fbp:=null;end if;
 if p_fbc is not null and p_fbc !~ '^fb[.][0-9]{1,2}[.][0-9]{13}[.][A-Za-z0-9._~-]{1,500}$' then p_fbc:=null;end if;
 select * into o from public.launch_orders where id=p_order and customer_id=u and campaign_order and not is_test and status='requested' and created_at between now()-interval '2 minutes' and now() for share;
 if not found or exists(select 1 from private.commerce_uat_customer_fixtures where actor_id=u) or exists(select 1 from public.launch_order_items i join public.products p on p.id=i.product_id where i.order_id=o.id and (p.is_demo or i.offer_id is not null)) then return false;end if;
 insert into private.meta_campaign_measurement(order_id,customer_id,client_ip,client_agent,fbp,fbc) values(o.id,u,p_ip,p_agent,p_fbp,p_fbc) on conflict do nothing;
 return found;
end $$;
