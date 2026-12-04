-- Sandbox account RPCs are callable only by trusted Edge Function service role.
-- The Edge Function verifies the user's access token via Auth and passes its verified UUID.
-- Never accept p_user from a client request. Apply after billing_premium.sql.
begin;
create or replace function public.billing_sandbox_account_status(p_user uuid)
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
  from (select p_user as uid) u left join billing_private.sandbox_orders s on s.user_id=u.uid;
$$;
create or replace function billing_private.require_paid_account(p_user uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=p_user; s billing_private.sandbox_orders%rowtype;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into s from billing_private.sandbox_orders where user_id=u for share;
 if not found or s.status<>'active' or not s.paid or s.review_hold or s.period_start is null or s.period_end is null or not (s.period_start<=now() and now()<s.period_end) then
   raise exception 'Active sandbox membership required' using errcode='42501';
 end if;
 return u;
end $$;
create or replace function public.billing_sandbox_account_savings_read(p_user uuid)
returns table(month date,target_halalas bigint,saved_halalas bigint,updated_at timestamptz)
language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=billing_private.require_paid_account(p_user);
begin
 return query select s.month,s.target_halalas,s.saved_halalas,s.updated_at from billing_private.sandbox_savings s where s.user_id=u order by s.month desc limit 60;
end $$;
create or replace function public.billing_sandbox_account_savings_save(p_user uuid,p_month date,p_target bigint,p_saved bigint)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=billing_private.require_paid_account(p_user);
begin
 if p_month is null or extract(day from p_month)<>1 or p_month<date '2000-01-01' or p_month>date '2100-12-01' or p_target is null or p_saved is null or p_target not between 0 and 1000000000 or p_saved not between 0 and 1000000000 then raise exception 'Invalid savings data'; end if;
 -- Same user is serialized by a transaction lock to enforce bounded storage.
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 if not exists(select 1 from billing_private.sandbox_savings where user_id=u and month=p_month) and (select count(*) from billing_private.sandbox_savings where user_id=u)>=60 then raise exception 'Savings history limit reached'; end if;
 insert into billing_private.sandbox_savings(user_id,month,target_halalas,saved_halalas)
 values(u,p_month,p_target,p_saved)
 on conflict(user_id,month) do update set target_halalas=excluded.target_halalas,saved_halalas=excluded.saved_halalas,updated_at=now();
end $$;
create or replace function public.billing_sandbox_account_savings_delete(p_user uuid)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare u uuid:=p_user;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,0));
 delete from billing_private.sandbox_savings where user_id=u;
end $$;
revoke all on function billing_private.require_paid_account(uuid) from public,anon,authenticated,service_role;
revoke all on function public.billing_sandbox_my_status(),public.billing_sandbox_savings_read(),public.billing_sandbox_savings_save(date,bigint,bigint),public.billing_sandbox_savings_delete() from public,anon,authenticated,service_role;
revoke all on function public.billing_sandbox_account_status(uuid),public.billing_sandbox_account_savings_read(uuid),public.billing_sandbox_account_savings_save(uuid,date,bigint,bigint),public.billing_sandbox_account_savings_delete(uuid) from public,anon,authenticated,service_role;
grant execute on function public.billing_sandbox_account_status(uuid),public.billing_sandbox_account_savings_read(uuid),public.billing_sandbox_account_savings_save(uuid,date,bigint,bigint),public.billing_sandbox_account_savings_delete(uuid) to service_role;
commit;
