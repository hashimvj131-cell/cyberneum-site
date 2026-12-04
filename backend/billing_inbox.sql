-- Durable sandbox notification inbox. No raw payload, email or payment card data.
begin;
create table if not exists billing_private.sandbox_inbox (
 event_id text primary key check(event_id ~ '^evt_[a-z0-9]{26}$'),
 event jsonb not null check(jsonb_typeof(event)='object' and octet_length(event::text)<=4096),
 received_at timestamptz not null default now(),
 next_attempt timestamptz not null default now(),
 lease_until timestamptz,
 lease_token uuid,
 attempts integer not null default 0,
 done boolean not null default false,
 last_result text
);
alter table billing_private.sandbox_inbox enable row level security;
revoke all on billing_private.sandbox_inbox from public,anon,authenticated,service_role;
create or replace function public.billing_sandbox_enqueue(p_event jsonb)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_event is null or coalesce(p_event->>'event_id','') !~ '^evt_[a-z0-9]{26}$' then raise exception 'Invalid notification'; end if;
 insert into billing_private.sandbox_inbox(event_id,event) values(p_event->>'event_id',p_event) on conflict do nothing;
 return found;
end $$;
create or replace function public.billing_sandbox_claim()
returns table(event jsonb,lease_token uuid)
language plpgsql security definer set search_path=pg_catalog as $$
begin
 return query
 with candidate as (
 select i.event_id from billing_private.sandbox_inbox i
 where not i.done and i.next_attempt<=now() and (i.lease_until is null or i.lease_until<=now()) and i.attempts<12
 order by i.received_at limit 1 for update skip locked
 )
 update billing_private.sandbox_inbox i set lease_until=now()+interval '3 minutes',lease_token=gen_random_uuid(),attempts=i.attempts+1
 from candidate c where i.event_id=c.event_id returning i.event,i.lease_token;
end $$;
create or replace function public.billing_sandbox_finish_event(p_event text,p_lease uuid,p_ok boolean,p_result text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_ok is null or p_lease is null or p_result is null or p_result not in ('recorded','duplicate','stale','same_timestamp','ignored','unbound','unrelated','retry') then raise exception 'Invalid completion'; end if;
 update billing_private.sandbox_inbox set done=p_ok,lease_until=null,lease_token=null,last_result=p_result,
 next_attempt=now()+least(attempts,12)*interval '1 minute'
 where event_id=p_event and lease_token=p_lease;
 return found;
end $$;
revoke all on function public.billing_sandbox_enqueue(jsonb),public.billing_sandbox_claim(),public.billing_sandbox_finish_event(text,uuid,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.billing_sandbox_enqueue(jsonb),public.billing_sandbox_claim(),public.billing_sandbox_finish_event(text,uuid,boolean,text) to service_role;
commit;
