-- Sandbox only, after billing_inbox.sql. Paid cloud savings tracker and monitoring.
begin;
create table if not exists billing_private.sandbox_savings (
 user_id uuid not null references auth.users(id) on delete cascade,
 month date not null check(extract(day from month)=1),
 target_halalas bigint not null check(target_halalas between 0 and 1000000000),
 saved_halalas bigint not null check(saved_halalas between 0 and 1000000000),
 updated_at timestamptz not null default now(),
 primary key(user_id,month)
);
alter table billing_private.sandbox_savings enable row level security;
revoke all on billing_private.sandbox_savings from public,anon,authenticated,service_role;
-- Lock the entitlement row for the duration of the operation. This helper is
-- private and only called by SECURITY DEFINER functions below.
create or replace function billing_private.require_paid_sandbox()
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid(); s billing_private.sandbox_orders%rowtype;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into s from billing_private.sandbox_orders where user_id=u for share;
 if not found or s.status<>'active' or not s.paid or s.review_hold or s.period_start is null or s.period_end is null or not (s.period_start<=now() and now()<s.period_end) then
   raise exception 'Active sandbox membership required' using errcode='42501';
 end if;
 return u;
end $$;
revoke all on function billing_private.require_paid_sandbox() from public,anon,authenticated,service_role;
create or replace function public.billing_sandbox_savings_read()
returns table(month date,target_halalas bigint,saved_halalas bigint,updated_at timestamptz)
language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=billing_private.require_paid_sandbox();
begin
 return query select s.month,s.target_halalas,s.saved_halalas,s.updated_at from billing_private.sandbox_savings s where s.user_id=u order by s.month desc limit 60;
end $$;
create or replace function public.billing_sandbox_savings_save(p_month date,p_target bigint,p_saved bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=billing_private.require_paid_sandbox();
begin
 if p_month is null or extract(day from p_month)<>1 or p_month<date '2000-01-01' or p_month>date '2100-12-01' or p_target is null or p_saved is null or p_target not between 0 and 1000000000 or p_saved not between 0 and 1000000000 then raise exception 'Invalid savings data'; end if;
 -- Same user is serialized by a transaction lock to enforce bounded storage.
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if not exists(select 1 from billing_private.sandbox_savings where user_id=u and month=p_month) and (select count(*) from billing_private.sandbox_savings where user_id=u)>=60 then raise exception 'Savings history limit reached'; end if;
 insert into billing_private.sandbox_savings(user_id,month,target_halalas,saved_halalas)
 values(u,p_month,p_target,p_saved)
 on conflict(user_id,month) do update set target_halalas=excluded.target_halalas,saved_halalas=excluded.saved_halalas,updated_at=now();
end $$;
-- Deletion remains available after expiry; no payment is required to erase data.
create or replace function public.billing_sandbox_savings_delete()
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 delete from billing_private.sandbox_savings where user_id=u;
end $$;
create or replace function public.billing_sandbox_health()
returns table(pending bigint,leased bigint,exhausted bigint,completed bigint,oldest_pending_at timestamptz,unresolved_reservations bigint)
language sql stable security definer set search_path=pg_catalog as $$
 select count(*) filter(where not i.done and i.attempts<12),
 count(*) filter(where not i.done and i.lease_until>now()),
 count(*) filter(where not i.done and i.attempts>=12 and (i.lease_until is null or i.lease_until<=now())),
 count(*) filter(where i.done),min(i.received_at) filter(where not i.done),
 (select count(*) from billing_private.checkout_reservations r where not exists(select 1 from billing_private.sandbox_orders s where s.user_id=r.user_id))
 from billing_private.sandbox_inbox i;
$$;
revoke all on function public.billing_sandbox_savings_read(),public.billing_sandbox_savings_save(date,bigint,bigint),public.billing_sandbox_savings_delete(),public.billing_sandbox_health() from public,anon,authenticated,service_role;
grant execute on function public.billing_sandbox_savings_read(),public.billing_sandbox_savings_save(date,bigint,bigint),public.billing_sandbox_savings_delete() to authenticated;
grant execute on function public.billing_sandbox_health() to service_role;
commit;
