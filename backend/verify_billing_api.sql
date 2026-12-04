\set ON_ERROR_STOP on
begin;
do $$ begin
 if has_function_privilege('authenticated','public.billing_sandbox_reserve(uuid)','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_find(uuid,text,text)','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_admin_summary()','EXECUTE') or has_function_privilege('anon','public.billing_sandbox_finish(uuid,uuid,text)','EXECUTE') then raise exception 'Client billing RPC privilege'; end if;
end $$;
set local role service_role;
select public.billing_sandbox_reserve('00000000-0000-4000-8000-000000000001') as reservation \gset
do $$ begin
 if public.billing_sandbox_reserve('00000000-0000-4000-8000-000000000001') is not null then raise exception 'Duplicate reservation'; end if;
end $$;
select public.billing_sandbox_finish('00000000-0000-4000-8000-000000000001',:'reservation','txn_'||repeat('a',26));
do $$ begin
 if (select count(*) from public.billing_sandbox_find(p_user=>'00000000-0000-4000-8000-000000000001'))<>1 then raise exception 'Order not bound'; end if;
 if (select count(*) from public.billing_sandbox_find(p_user=>'00000000-0000-4000-8000-000000000002'))<>0 then raise exception 'Wrong owner'; end if;
 if (select total_orders from public.billing_sandbox_admin_summary())<>1 then raise exception 'Incorrect aggregate'; end if;
end $$;
reset role;
rollback;
\echo PASS checkout reservation, server-only lookup and admin aggregate
