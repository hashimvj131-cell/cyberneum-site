-- Dedicated hosted SANDBOX project only; no static worker secret needed.
begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- These networking/cron schemas are internal to this dedicated project.
revoke usage on schema net,cron from public,anon,authenticated;
create table if not exists billing_private.worker_challenges (
 digest bytea primary key,
 expires_at timestamptz not null
);
alter table billing_private.worker_challenges enable row level security;
revoke all on billing_private.worker_challenges from public,anon,authenticated,service_role;
create or replace function public.billing_sandbox_consume_worker_token(p_token text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
 delete from billing_private.worker_challenges where digest=sha256(convert_to(p_token,'UTF8')) and expires_at>now();
 return found;
end $$;
revoke all on function public.billing_sandbox_consume_worker_token(text) from public,anon,authenticated,service_role;
grant execute on function public.billing_sandbox_consume_worker_token(text) to service_role;
create or replace function billing_private.schedule_sandbox_drain()
returns bigint language plpgsql security definer set search_path=pg_catalog as $$
declare token text; request_id bigint;
begin
 delete from billing_private.worker_challenges where expires_at<=now();
 if not exists(select 1 from billing_private.sandbox_inbox i where not i.done and i.attempts<12 and i.next_attempt<=now() and (i.lease_until is null or i.lease_until<=now())) then return null; end if;
 -- 244 random UUID bits; only the hash remains in persistent storage.
 token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into billing_private.worker_challenges(digest,expires_at) values(sha256(convert_to(token,'UTF8')),now()+interval '2 minutes');
 select net.http_post(url:='https://fpnzwibbobbokdvmnicz.supabase.co/functions/v1/billing?action=drain',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),
 body:='{}'::jsonb,timeout_milliseconds:=10000) into request_id;
 return request_id;
end $$;
revoke all on function billing_private.schedule_sandbox_drain() from public,anon,authenticated,service_role;
select cron.schedule('cyberneum-sandbox-drain','* * * * *','select billing_private.schedule_sandbox_drain()');
commit;
