-- Sandbox-only hosted billing foundation. Apply after schema.sql in a TEST database.
-- All mutation RPCs are trusted-server-only. Never give service_role credentials to clients.
begin;
create schema if not exists billing_private;
revoke all on schema billing_private from public, anon, authenticated, service_role;
create table if not exists billing_private.sandbox_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  checkout_txn text not null unique check (checkout_txn ~ '^txn_[a-z0-9]{26}$'),
  customer_id text unique check (customer_id ~ '^ctm_[a-z0-9]{26}$'),
  subscription_id text unique check (subscription_id ~ '^sub_[a-z0-9]{26}$'),
  status text not null default 'inactive' check (status in ('inactive','active','trialing','past_due','paused','canceled')),
  period_start timestamptz,
  period_end timestamptz,
  paid boolean not null default false,
  review_hold boolean not null default false,
  observed_at timestamptz,
  check ((customer_id is null) = (subscription_id is null)),
  check ((period_start is null) = (period_end is null)),
  check (period_start is null or period_start < period_end)
);
create table if not exists billing_private.sandbox_events (
  event_id text primary key check (event_id ~ '^evt_[a-z0-9]{26}$'),
  order_id uuid not null references billing_private.sandbox_orders(id) on delete cascade,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
alter table billing_private.sandbox_orders enable row level security;
alter table billing_private.sandbox_events enable row level security;
revoke all on all tables in schema billing_private from public, anon, authenticated, service_role;

-- Called only after the server authenticates the user and creates the sandbox
-- transaction itself. Never use a transaction identifier supplied by the browser.
create or replace function public.billing_sandbox_record_order(p_user uuid, p_txn text)
returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare v_id uuid; v_txn text;
begin
  if p_user is null or p_txn is null or p_txn !~ '^txn_[a-z0-9]{26}$' then
    raise exception 'Invalid order';
  end if;
  insert into billing_private.sandbox_orders(user_id,checkout_txn)
    values(p_user,p_txn) on conflict(user_id) do nothing;
  select id,checkout_txn into strict v_id,v_txn from billing_private.sandbox_orders where user_id=p_user;
  if v_txn<>p_txn then raise exception 'Existing order needs reconciliation'; end if;
  return v_id;
end $$;

-- Only after trusted server-side provider verification of the original transaction
-- and associated customer/subscription. This is not a public claim-by-email API.
create or replace function public.billing_sandbox_bind_order(p_order uuid,p_txn text,p_customer text,p_sub text)
returns void language plpgsql security definer set search_path = pg_catalog as $$
declare v billing_private.sandbox_orders%rowtype;
begin
  if p_txn is null or p_customer is null or p_sub is null or
     p_customer !~ '^ctm_[a-z0-9]{26}$' or p_sub !~ '^sub_[a-z0-9]{26}$' then raise exception 'Invalid binding'; end if;
  select * into strict v from billing_private.sandbox_orders where id=p_order for update;
  if v.checkout_txn<>p_txn or (v.subscription_id is not null and (v.subscription_id<>p_sub or v.customer_id<>p_customer)) then
    raise exception 'Order binding mismatch';
  end if;
  update billing_private.sandbox_orders set customer_id=p_customer,subscription_id=p_sub where id=p_order;
end $$;

-- Server must verify the raw webhook signature and reconcile the authoritative
-- provider subscription, exact allowed catalog price, completed payment period,
-- amounts/discounts and adjustments before calling this RPC. It does not trust raw
-- client input; p_paid means the server verified the whole current billing period.
-- Sandbox projection is deliberately separate from production member_entitlements.
create or replace function public.billing_sandbox_apply_snapshot(
 p_event text,p_sub text,p_customer text,p_occurred timestamptz,p_status text,
 p_start timestamptz,p_end timestamptz,p_price text,p_currency text,p_paid boolean,p_hold boolean
) returns text language plpgsql security definer set search_path = pg_catalog as $$
declare v billing_private.sandbox_orders%rowtype; v_event_order uuid; v_paid boolean;
begin
  if p_event is null or p_event !~ '^evt_[a-z0-9]{26}$' or p_occurred is null or p_occurred>now()+interval '5 minutes' or
     p_status is null or p_status not in ('active','trialing','past_due','paused','canceled') or
     p_paid is null or p_hold is null or (p_start is null)<>(p_end is null) or
     (p_start is not null and p_start>=p_end) then raise exception 'Invalid snapshot'; end if;
  select * into strict v from billing_private.sandbox_orders where subscription_id=p_sub and customer_id=p_customer for update;
  insert into billing_private.sandbox_events(event_id,order_id,occurred_at) values(p_event,v.id,p_occurred)
    on conflict(event_id) do nothing;
  if not found then
    select order_id into strict v_event_order from billing_private.sandbox_events where event_id=p_event;
    if v_event_order<>v.id then raise exception 'Event ownership mismatch'; end if;
    return 'duplicate';
  end if;
  -- Holds are sticky even when an older refund event arrives late. A later
  -- administrative reconciliation procedure (not provided) must explicitly clear.
  if p_hold then update billing_private.sandbox_orders set review_hold=true where id=v.id; end if;
  if v.observed_at is not null and p_occurred<v.observed_at then return 'stale'; end if;
  v_paid:=p_paid and coalesce(p_price='pri_01m90h3qygrxr55p2pzn7h5b41',false) and coalesce(p_currency='USD',false) and p_start is not null;
  if v.observed_at=p_occurred then
    if v.status is distinct from p_status or v.period_start is distinct from p_start or v.period_end is distinct from p_end or v.paid is distinct from v_paid then
      update billing_private.sandbox_orders set paid=false,review_hold=true where id=v.id;
    end if;
    return 'same_timestamp';
  end if;
  update billing_private.sandbox_orders set status=p_status,period_start=p_start,period_end=p_end,paid=v_paid,observed_at=p_occurred
    where id=v.id;
  return 'recorded';
end $$;

-- Authenticated user can read only their own effective sandbox status.
-- No customer ID, subscription ID, email, event payload or service credential returned.
create or replace function public.billing_sandbox_my_status()
returns table(access boolean, reason text, valid_until timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(s.status='active' and s.paid and not s.review_hold and
    s.period_start<=now() and now()<s.period_end,false),
    case when s.id is null then 'no_order'
      when s.review_hold then 'review_hold'
      when s.subscription_id is null then 'pending_binding'
      when s.status<>'active' then s.status
      when not s.paid then 'awaiting_verified_payment'
      when s.period_start is null or now()<s.period_start or now()>=s.period_end then 'outside_paid_period'
      else 'sandbox_paid_period' end,
    case when s.status='active' and s.paid and not s.review_hold and s.period_start<=now() and now()<s.period_end then s.period_end else null end
  from (select auth.uid() as uid) u left join billing_private.sandbox_orders s on s.user_id=u.uid;
$$;
revoke all on function public.billing_sandbox_record_order(uuid,text), public.billing_sandbox_bind_order(uuid,text,text,text),
public.billing_sandbox_apply_snapshot(text,text,text,timestamptz,text,timestamptz,timestamptz,text,text,boolean,boolean),
public.billing_sandbox_my_status() from public, anon, authenticated, service_role;
grant execute on function public.billing_sandbox_record_order(uuid,text),public.billing_sandbox_bind_order(uuid,text,text,text),
public.billing_sandbox_apply_snapshot(text,text,text,timestamptz,text,timestamptz,timestamptz,text,text,boolean,boolean) to service_role;
grant execute on function public.billing_sandbox_my_status() to authenticated;
commit;
