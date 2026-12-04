const assert=require("node:assert/strict");
(async()=>{
const {PRICE,checkout,reconcile,portal,paidPeriod,adjustmentHold}=await import("../supabase/functions/billing/core.mjs");
const U="00000000-0000-4000-8000-000000000001",R="00000000-0000-4000-8000-000000000002",O="00000000-0000-4000-8000-000000000003";
const T="txn_"+"t".repeat(26),S="sub_"+"s".repeat(26),C="ctm_"+"c".repeat(26),E="evt_"+"e".repeat(26);
const price={id:PRICE,status:"active",unit_price:{amount:"267",currency_code:"USD"},billing_cycle:{interval:"month",frequency:1},trial_period:null,unit_price_overrides:[]};
const period={starts_at:"2026-12-04T00:00:00Z",ends_at:"2027-01-04T00:00:00Z"};
const items=[{price,quantity:1}],sub={id:S,customer_id:C,status:"active",collection_mode:"automatic",currency_code:"USD",billing_cycle:price.billing_cycle,items,current_billing_period:period,first_billed_at:period.starts_at};
const tx={id:T,status:"completed",subscription_id:S,customer_id:C,currency_code:"USD",items,billing_period:period,billed_at:period.starts_at,discount_id:null,details:{totals:{discount:"0",credit:"0",balance:"0",grand_total:"267",currency_code:"USD"}}};
const order={order_id:O,user_id:U,checkout_txn:T,customer_id:C,subscription_id:S};
let calls=[],stored=null,reserved=false,hold=false,source=sub,transactions=[tx];
const api={find:async params=>params.p_user?stored:params.p_txn?stored:params.p_sub===S?stored:null,
 rpc:async(name,args)=>{calls.push([name,args]);if(name==="billing_sandbox_reserve"){if(reserved)return null;reserved=true;return R}if(name==="billing_sandbox_finish"){stored={...order,customer_id:null,subscription_id:null};return O}if(name==="billing_sandbox_bind_order"){stored=order;return null}return "recorded"},
 paddle:async(method,path,body)=>{calls.push([method,path,body]);if(path.startsWith("/prices/"))return price;if(method==="POST"&&path==="/transactions")return {id:T};if(path==="/transactions/"+T)return tx;if(path==="/subscriptions/"+S)return source;if(path.endsWith("/portal-sessions"))return {urls:{general:{overview:"https://customer-portal.paddle.com/test"}}};throw Error("Unexpected provider request")},
 list:async path=>path.startsWith("/transactions")?transactions:hold?[{subscription_id:S,action:"refund",status:"approved"}]:[]};
assert.equal(paidPeriod(tx,sub,order),true);
assert.equal(paidPeriod({...tx,billing_period:null},sub,order),true);
assert.equal(paidPeriod({...tx,billing_period:null,billed_at:"2026-12-03T00:00:00Z"},sub,order),false);
assert.equal(paidPeriod({...tx,discount_id:"discount"},sub,order),false);
assert.equal(paidPeriod({...tx,details:{totals:{...tx.details.totals,grand_total:"1"}}},sub,order),false);
assert.equal(paidPeriod({...tx,customer_id:"ctm_"+"x".repeat(26)},sub,order),false);
assert.equal(adjustmentHold([{subscription_id:S,action:"refund",status:"approved"}],S),true);
assert.equal(adjustmentHold([{subscription_id:S,action:"refund",status:"rejected"}],S),false);
assert.deepEqual(await checkout(api,U),{transaction_id:T});
assert.equal(calls.filter(x=>x[0]==="POST"&&x[1]==="/transactions").length,1);
await assert.rejects(()=>checkout(api,U),/review/);
const event={event_id:E,event_type:"transaction.completed",occurred_at:period.starts_at,data:{id:T,subscription_id:S}};
assert.deepEqual(await reconcile(api,event),{status:"recorded"});
assert.equal(calls.filter(x=>x[0]==="billing_sandbox_apply_snapshot").at(-1)[1].p_paid,true);
assert.deepEqual(await checkout(api,U),{status:"already_bound"});
hold=true;await reconcile(api,event);assert.equal(calls.filter(x=>x[0]==="billing_sandbox_apply_snapshot").at(-1)[1].p_hold,true);
transactions=[];await reconcile(api,event);assert.equal(calls.filter(x=>x[0]==="billing_sandbox_apply_snapshot").at(-1)[1].p_paid,false);
source={...sub,customer_id:"ctm_"+"x".repeat(26)};await assert.rejects(()=>reconcile(api,event),/ownership/);source=sub;
assert.deepEqual(await portal(api,U),{url:"https://customer-portal.paddle.com/test"});
stored=null;assert.deepEqual(await reconcile(api,event),{status:"unbound"});await assert.rejects(()=>portal(api,U),/verified subscription/);
await assert.rejects(()=>checkout(api,U),/reservation/);
assert.equal(calls.filter(x=>x[0]==="POST"&&x[1]==="/transactions").length,1);
console.log("PASS hosted billing orchestration: account ownership, reservation, price, payment, refund, portal and unbound events");
})().catch(e=>{console.error(e);process.exitCode=1});
