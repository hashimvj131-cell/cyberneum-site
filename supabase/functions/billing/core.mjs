// Server orchestration (Paddle sandbox or live). Pure dependency-injected functions for CI.
// Live deployments set CYBERNEUM_PRICE_ID; sandbox and tests keep the sandbox price.
export const PRICE=(typeof Deno!=="undefined"&&Deno.env.get("CYBERNEUM_PRICE_ID"))||"pri_01m90h3qygrxr55p2pzn7h5b41";
export const validId=(v,p)=>typeof v==="string"&&new RegExp("^"+p+"_[a-z0-9]{26}$").test(v);
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const must=(x,msg)=>{if(!x)throw Error(msg)};
const instant=v=>typeof v==="string"&&/(Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
const sameTime=(a,b)=>Number.isFinite(instant(a))&&instant(a)===instant(b);
export function matches(row){
 const i=row?.items;
 return Array.isArray(i)&&i.length===1&&i[0]?.quantity===1&&i[0]?.price?.id===PRICE&&i[0]?.price?.unit_price?.amount==="267"&&i[0]?.price?.unit_price?.currency_code==="USD";
}
export function paidPeriod(tx,sub,order){
 const t=tx?.details?.totals,p=sub?.current_billing_period;
 if(!p||!matches(tx)||tx.status!=="completed"||tx.subscription_id!==sub.id||tx.customer_id!==sub.customer_id||tx.currency_code!=="USD"||tx.discount_id!==null||!t||t.discount!=="0"||t.credit!=="0"||t.balance!=="0"||t.currency_code!=="USD"||!/^\d+$/.test(t.grand_total||"")||Number(t.grand_total)<267)return false;
 if(tx.billing_period)return sameTime(tx.billing_period.starts_at,p.starts_at)&&sameTime(tx.billing_period.ends_at,p.ends_at);
 // Initial purchase may omit billing_period. Only the server-created original
 // transaction may cover the first period; require provider first_billed_at
 // exactly matching current period start, no trial, and initial billed time.
 return tx.id===order.checkout_txn&&sameTime(sub.first_billed_at,p.starts_at)&&sameTime(tx.billed_at,sub.first_billed_at);
}
export function adjustmentHold(rows,sub){
 return rows.some(a=>a.subscription_id===sub&&["refund","chargeback","chargeback_warning","credit"].includes(a.action)&&a.status!=="rejected"&&a.status!=="reversed");
}
export async function checkout(api,user){
 must(uuid(user),"Invalid user");
 const existing=await api.find({p_user:user});if(existing){
   must(validId(existing.checkout_txn,"txn"),"Invalid saved order");
   if(existing.subscription_id)return {status:"already_bound"};
   const tx=await api.paddle("GET","/transactions/"+existing.checkout_txn);
   must(tx.id===existing.checkout_txn&&["draft","ready"].includes(tx.status),"Existing order needs review");
   return {transaction_id:tx.id};
 }
 const catalog=await api.paddle("GET","/prices/"+PRICE);
 must(catalog.id===PRICE&&catalog.status==="active"&&catalog.unit_price?.amount==="267"&&catalog.unit_price?.currency_code==="USD"&&catalog.billing_cycle?.interval==="month"&&catalog.billing_cycle?.frequency===1&&catalog.trial_period===null&&Array.isArray(catalog.unit_price_overrides)&&!catalog.unit_price_overrides.length,"Catalog requires review");
 const reservation=await api.rpc("billing_sandbox_reserve",{p_user:user});must(uuid(reservation),"Checkout reservation requires operator review");
 const tx=await api.paddle("POST","/transactions",{items:[{price_id:PRICE,quantity:1}],collection_mode:"automatic",currency_code:"USD"});
 must(validId(tx.id,"txn"),"Invalid created transaction");
 await api.rpc("billing_sandbox_finish",{p_user:user,p_reservation:reservation,p_txn:tx.id});
 return {transaction_id:tx.id};
}
export async function reconcile(api,event){
 must(validId(event?.event_id,"evt")&&Number.isFinite(instant(event.occurred_at)),"Invalid event");
 const d=event.data,k=event.event_type;must(d&&typeof d==="object","Invalid event data");
 if(!["transaction.completed","subscription.created","subscription.updated","subscription.activated","subscription.canceled","subscription.paused","subscription.resumed","subscription.past_due","adjustment.created","adjustment.updated"].includes(k))return {status:"ignored"};
 let sub=k.startsWith("subscription.")?d.id:d.subscription_id,order=null;
 if(k==="transaction.completed"){
   must(validId(d.id,"txn"),"Invalid transaction ID");
   order=await api.find({p_txn:d.id});
   if(order){
     const original=await api.paddle("GET","/transactions/"+d.id);
     must(original.id===order.checkout_txn&&original.status==="completed"&&matches(original)&&original.currency_code==="USD"&&validId(original.subscription_id,"sub")&&validId(original.customer_id,"ctm"),"Original order requires review");
     sub=original.subscription_id;
     await api.rpc("billing_sandbox_bind_order",{p_order:order.order_id,p_txn:original.id,p_customer:original.customer_id,p_sub:sub});
     order={...order,customer_id:original.customer_id,subscription_id:sub};
   }
 }
 if(!validId(sub,"sub"))return {status:"unrelated"};
 if(!order)order=await api.find({p_sub:sub});
 if(!order)return {status:"unbound"}; // Never claim unbound sandbox checkout by email or custom_data.
 // Re-fetch authoritative state, do not trust signed payload as current state.
 const snapshot=await api.paddle("GET","/subscriptions/"+sub);
 must(snapshot.id===sub&&snapshot.customer_id===order.customer_id&&["active","trialing","past_due","paused","canceled"].includes(snapshot.status),"Subscription ownership or status mismatch");
 const txs=await api.list("/transactions?subscription_id="+sub+"&status=completed");
 const adjustments=await api.list("/adjustments?subscription_id="+sub);
 const hold=adjustmentHold(adjustments,sub)||(k.startsWith("adjustment.")&&adjustmentHold([d],sub));
 const p=snapshot.current_billing_period;
 const paid=snapshot.collection_mode==="automatic"&&snapshot.currency_code==="USD"&&matches(snapshot)&&snapshot.billing_cycle?.interval==="month"&&snapshot.billing_cycle?.frequency===1&&txs.some(tx=>paidPeriod(tx,snapshot,order));
 const result=await api.rpc("billing_sandbox_apply_snapshot",{p_event:event.event_id,p_sub:sub,p_customer:order.customer_id,p_occurred:event.occurred_at,p_status:snapshot.status,p_start:p?.starts_at??null,p_end:p?.ends_at??null,p_price:paid?PRICE:null,p_currency:snapshot.currency_code,p_paid:paid,p_hold:hold});
 return {status:result};
}
export async function portal(api,user){
 const o=await api.find({p_user:user});must(o&&validId(o.customer_id,"ctm")&&validId(o.subscription_id,"sub"),"No verified subscription");
 const session=await api.paddle("POST","/customers/"+o.customer_id+"/portal-sessions",{subscription_ids:[o.subscription_id]});
 const url=new URL(session.urls?.general?.overview);
 must(url.protocol==="https:"&&["customer-portal.paddle.com","sandbox-customer-portal.paddle.com"].includes(url.hostname)&&!url.username&&!url.password,"Invalid portal URL");
 return {url:url.href};
}
