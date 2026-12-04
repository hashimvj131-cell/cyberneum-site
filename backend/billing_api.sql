-- Apply after billing_sandbox.sql, test database only.
begin;
create table if not exists billing_private.checkout_reservations (
 user_id uuid primary key references auth.users(id) on delete cascade,
 id uuid unique not null default gen_random_uuid(),
 created_at timestamptz not null default now()
);
alter table billing_private.checkout_reservations enable row level security;
revoke all on billing_private.checkout_reservations from public,anon,authenticated,service_role;
create or replace function public.billing_sandbox_reserve(p_user uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare v uuid;
begin
 if exists(select 1 from billing_private.sandbox_orders where user_id=p_user) then return null; end if;
 insert into billing_private.checkout_reservations(user_id) values(p_user) on conflict do nothing returning id into v;
 return v;
end $$;
create or replace function public.billing_sandbox_finish(p_user uuid,p_reservation uuid,p_txn text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare v uuid;
begin
 select id into strict v from billing_private.checkout_reservations where user_id=p_user for update;
 if v is distinct from p_reservation then raise exception 'Reservation mismatch'; end if;
 return public.billing_sandbox_record_order(p_user,p_txn);
end $$;
create or replace function public.billing_sandbox_find(p_user uuid default null,p_txn text default null,p_sub text default null)
returns table(order_id uuid,user_id uuid,checkout_txn text,customer_id text,subscription_id text)
language sql security definer stable set search_path=pg_catalog as $$
 select s.id,s.user_id,s.checkout_txn,s.customer_id,s.subscription_id from billing_private.sandbox_orders s
 where num_nonnulls(p_user,p_txn,p_sub)=1 and
 ((p_user is not null and s.user_id=p_user) or (p_txn is not null and s.checkout_txn=p_txn) or (p_sub is not null and s.subscription_id=p_sub));
$$;
create or replace function public.billing_sandbox_admin_summary()
returns table(total_orders bigint,active_paid bigint,review_holds bigint,canceled bigint,past_due bigint)
language sql security definer stable set search_path=pg_catalog as $$
 select count(*),count(*) filter(where status='active' and paid and not review_hold and period_start<=now() and now()<period_end),
 count(*) filter(where review_hold),count(*) filter(where status='canceled'),count(*) filter(where status='past_due')
 from billing_private.sandbox_orders;
$$;
revoke all on function public.billing_sandbox_reserve(uuid),public.billing_sandbox_finish(uuid,uuid,text),public.billing_sandbox_find(uuid,text,text),public.billing_sandbox_admin_summary() from public,anon,authenticated,service_role;
grant execute on function public.billing_sandbox_reserve(uuid),public.billing_sandbox_finish(uuid,uuid,text),public.billing_sandbox_find(uuid,text,text),public.billing_sandbox_admin_summary() to service_role;
commit;
