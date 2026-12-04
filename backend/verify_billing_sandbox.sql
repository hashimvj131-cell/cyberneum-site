\set ON_ERROR_STOP on
begin;
-- Validate actual ACLs, not merely RLS existence.
do $$
begin
 if has_schema_privilege('authenticated','billing_private','USAGE') or has_schema_privilege('anon','billing_private','USAGE') then raise exception 'Private schema exposed'; end if;
 if has_function_privilege('authenticated','public.billing_sandbox_record_order(uuid,text)','EXECUTE') or has_function_privilege('anon','public.billing_sandbox_my_status()','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_bind_order(uuid,text,text,text)','EXECUTE') or has_function_privilege('authenticated','public.billing_sandbox_apply_snapshot(text,text,text,timestamptz,text,timestamptz,timestamptz,text,text,boolean,boolean)','EXECUTE') then raise exception 'Unexpected client RPC privilege'; end if;
end $$;
set local role service_role;
select public.billing_sandbox_record_order('00000000-0000-4000-8000-000000000001','txn_'||repeat('a',26)) as order_id \gset
select public.billing_sandbox_bind_order(:'order_id','txn_'||repeat('a',26),'ctm_'||repeat('a',26),'sub_'||repeat('a',26));
select public.billing_sandbox_apply_snapshot('evt_'||repeat('a',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now()-interval '1 day','active',now()-interval '1 day',now()+interval '29 days','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
 if not (select access from public.billing_sandbox_my_status()) then raise exception 'Paid user denied'; end if;
 begin
   perform public.billing_sandbox_record_order('00000000-0000-4000-8000-000000000002','txn_'||repeat('b',26));
   raise exception 'Client could create order';
 exception when insufficient_privilege then null;
 end;
 begin
   perform 1 from billing_private.sandbox_orders;
   raise exception 'Client could read private orders';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin if (select access from public.billing_sandbox_my_status()) or (select reason from public.billing_sandbox_my_status())<>'no_order' then raise exception 'Cross-user leakage'; end if; end $$;
reset role;
set local role service_role;
do $$ begin
 if public.billing_sandbox_apply_snapshot('evt_'||repeat('a',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now()-interval '1 day','active',now()-interval '1 day',now()+interval '29 days','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false)<>'duplicate' then raise exception 'Replay not rejected'; end if;
 if public.billing_sandbox_apply_snapshot('evt_'||repeat('b',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now()-interval '2 days','canceled',null,null,null,null,false,false)<>'stale' then raise exception 'Stale snapshot accepted'; end if;
 begin
   perform public.billing_sandbox_bind_order((select public.billing_sandbox_record_order('00000000-0000-4000-8000-000000000001','txn_'||repeat('a',26))),'txn_'||repeat('b',26),'ctm_'||repeat('a',26),'sub_'||repeat('a',26));
   raise exception 'Binding mismatch accepted';
 exception when raise_exception then if sqlerrm<>'Order binding mismatch' then raise; end if;
 end;
end $$;
select public.billing_sandbox_apply_snapshot('evt_'||repeat('c',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now(),'active',now()-interval '31 days',now()-interval '1 day','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin if (select access from public.billing_sandbox_my_status()) then raise exception 'Expired access allowed'; end if; end $$;
reset role;
set local role service_role;
select public.billing_sandbox_apply_snapshot('evt_'||repeat('d',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now()+interval '1 second','active',now()-interval '1 day',now()+interval '29 days','pri_01m90h3qygrxr55p2pzn7h5b41','USD',true,false);
select public.billing_sandbox_apply_snapshot('evt_'||repeat('e',26),'sub_'||repeat('a',26),'ctm_'||repeat('a',26),now()-interval '3 days','active',null,null,null,null,false,true);
reset role;
set local role authenticated;
do $$ begin if (select access from public.billing_sandbox_my_status()) or (select reason from public.billing_sandbox_my_status())<>'review_hold' then raise exception 'Late refund hold not enforced'; end if; end $$;
reset role;
do $$ begin if exists(select 1 from public.member_entitlements) then raise exception 'Sandbox contaminated production entitlement table'; end if; end $$;
rollback;
\echo PASS sandbox billing PostgreSQL permissions, ownership, replay, expiry and refund hold
