\set ON_ERROR_STOP on
begin;
do $$ begin
 if has_function_privilege('anon','public.billing_sandbox_savings_read()','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_health()','EXECUTE') or has_schema_privilege('authenticated','billing_private','USAGE') then raise exception 'Unexpected premium privilege'; end if;
end $$;
set local role service_role;
select public.billing_sandbox_record_order('00000000-0000-4000-8000-000000000001','txn_'||repeat('p',26)) as order_id \gset
select public.billing_sandbox_bind_order(:'order_id','txn_'||repeat('p',26),'ctm_'||repeat('p',26),'sub_'||repeat('p',26));
select public.billing_sandbox_apply_snapshot('evt_'||repeat('p',26),'sub_'||repeat('p',26),'ctm_'||repeat('p',26),now()-interval '1 day','active',now()-interval '1 day',now()+interval '29 days','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.billing_sandbox_savings_save('2026-12-01',100000,50000);
select public.billing_sandbox_savings_save('2026-12-01',120000,75000);
do $$ begin
 if (select count(*) from public.billing_sandbox_savings_read())<>1 or (select saved_halalas from public.billing_sandbox_savings_read())<>75000 then raise exception 'Save/upsert failed'; end if;
 begin
  perform public.billing_sandbox_savings_save('2026-12-02',1,1);
  raise exception 'Bad month accepted';
 exception when raise_exception then if sqlerrm<>'Invalid savings data' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 begin
  perform public.billing_sandbox_savings_read();raise exception 'Unpaid read allowed';
 exception when insufficient_privilege then null;end;
 begin
  perform public.billing_sandbox_savings_save('2026-12-01',0,0);raise exception 'Unpaid write allowed';
 exception when insufficient_privilege then null;end;
end $$;
select public.billing_sandbox_savings_delete();
reset role;
set local role service_role;
select public.billing_sandbox_apply_snapshot('evt_'||repeat('r',26),'sub_'||repeat('p',26),'ctm_'||repeat('p',26),now(),'canceled',null,null,null,null,false,false);
select * from public.billing_sandbox_health();
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 begin
  perform public.billing_sandbox_savings_read();raise exception 'Canceled user read allowed';
 exception when insufficient_privilege then null;end;
end $$;
select public.billing_sandbox_savings_delete();
reset role;
do $$ begin if exists(select 1 from billing_private.sandbox_savings) then raise exception 'Expired account could not delete data'; end if; end $$;
rollback;
\echo PASS paid sandbox savings authorization, data isolation, deletion and monitoring
