\set ON_ERROR_STOP on
begin;
do $$ begin
 if has_function_privilege('authenticated','public.billing_sandbox_my_status()','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_savings_read()','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_account_status(uuid)','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_account_savings_read(uuid)','EXECUTE') or has_function_privilege('anon','public.billing_sandbox_account_savings_save(uuid,date,bigint,bigint)','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_account_savings_delete(uuid)','EXECUTE') then raise exception 'Client RPC access not revoked'; end if;
end $$;
set local role service_role;
select public.billing_sandbox_record_order('00000000-0000-4000-8000-000000000001','txn_'||repeat('z',26)) as order_id \gset
select public.billing_sandbox_bind_order(:'order_id','txn_'||repeat('z',26),'ctm_'||repeat('z',26),'sub_'||repeat('z',26));
select public.billing_sandbox_apply_snapshot('evt_'||repeat('z',26),'sub_'||repeat('z',26),'ctm_'||repeat('z',26),now()-interval '1 day','active',now()-interval '1 day',now()+interval '29 days','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false);
select public.billing_sandbox_account_savings_save('00000000-0000-4000-8000-000000000001','2026-12-01',100,50);
do $$ begin
 if not (select access from public.billing_sandbox_account_status('00000000-0000-4000-8000-000000000001')) or (select access from public.billing_sandbox_account_status('00000000-0000-4000-8000-000000000002')) then raise exception 'Wrong owner status'; end if;
 if (select saved_halalas from public.billing_sandbox_account_savings_read('00000000-0000-4000-8000-000000000001'))<>50 then raise exception 'Savings save failed'; end if;
 begin
   perform public.billing_sandbox_account_savings_read('00000000-0000-4000-8000-000000000002');
   raise exception 'Unpaid access';
 exception when insufficient_privilege then null; end;
end $$;
select public.billing_sandbox_account_savings_delete('00000000-0000-4000-8000-000000000001');
reset role;
rollback;
\echo PASS service-only account RPC and paid ownership
