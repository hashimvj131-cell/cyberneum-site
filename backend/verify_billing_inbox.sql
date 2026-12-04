\set ON_ERROR_STOP on
begin;
do $$ begin
 if has_function_privilege('authenticated','public.billing_sandbox_enqueue(jsonb)','EXECUTE') or has_function_privilege('anon','public.billing_sandbox_claim()','EXECUTE') then raise exception 'Inbox exposed'; end if;
end $$;
set local role service_role;
do $$ declare e jsonb; l uuid; x jsonb;
begin
 e:=jsonb_build_object('event_id','evt_'||repeat('q',26),'event_type','subscription.updated','occurred_at',now(),'data',jsonb_build_object('id','sub_'||repeat('a',26)));
 if not public.billing_sandbox_enqueue(e) or public.billing_sandbox_enqueue(e) then raise exception 'Enqueue deduplication failed'; end if;
 select c.event,c.lease_token into x,l from public.billing_sandbox_claim() c;
 if x is distinct from e or l is null then raise exception 'Claim failed'; end if;
 if exists(select 1 from public.billing_sandbox_claim()) then raise exception 'Concurrent claim'; end if;
 if public.billing_sandbox_finish_event(e->>'event_id',gen_random_uuid(),true,'recorded') then raise exception 'Wrong lease accepted'; end if;
 if not public.billing_sandbox_finish_event(e->>'event_id',l,true,'recorded') then raise exception 'Completion failed'; end if;
 if exists(select 1 from public.billing_sandbox_claim()) then raise exception 'Completed event claimed'; end if;
end $$;
reset role;
rollback;
\echo PASS durable sandbox webhook inbox, deduplication and lease isolation
