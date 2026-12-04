// @ts-nocheck
import {checkout,reconcile,portal,validId} from "./core.mjs";
const env=k=>Deno.env.get(k)||"";
// CYBERNEUM_BILLING_MODE selects Paddle sandbox or live. Sandbox keeps its original secret names.
const mode=env("CYBERNEUM_BILLING_MODE"),live=mode==="production";
const root=env("SUPABASE_URL"),anon=env("SUPABASE_ANON_KEY"),service=env("SUPABASE_SERVICE_ROLE_KEY"),key=env(live?"PADDLE_API_KEY":"PADDLE_SANDBOX_API_KEY"),secret=env(live?"PADDLE_WEBHOOK_SECRET":"PADDLE_SANDBOX_WEBHOOK_SECRET");
const originSetting=env(live?"CYBERNEUM_SITE_ORIGIN":"CYBERNEUM_SANDBOX_ORIGIN");
const allowed=originSetting||"https://cyberneum.space",admin=new Set(env("CYBERNEUM_ADMIN_UUIDS").split(",").filter(Boolean));
const paddleBase=live?"https://api.paddle.com":"https://sandbox-api.paddle.com";
const keyPattern=live?/^pdl_live_apikey_[A-Za-z0-9_]+$/:/^pdl_sdbx_apikey_[A-Za-z0-9_]+$/;
const accountReady=/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(root)&&!!anon&&!!service&&/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(allowed);
const ready=accountReady&&!!originSetting&&(mode==="sandbox"||live)&&/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(root)&&keyPattern.test(key)&&!!secret&&!!anon&&!!service&&/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(allowed);
async function call(url,method,headers,body){
 const r=await fetch(url,{method,headers:{...headers,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(8000)});
 if(!r.ok){const e=Error("Upstream request rejected");e.status=r.status;throw e}
 if(r.status===204)return null;
 return await r.json();
}
const rpc=(name,body,token=service)=>call(root+"/rest/v1/rpc/"+name,"POST",{apikey:token===service?service:anon,Authorization:"Bearer "+token},body);
async function paddle(method,path,body){
 if(!/^\/(?:prices|transactions|subscriptions|adjustments|customers)(?:[/?]|$)/.test(path))throw Error("Unsupported provider path");
 return (await call(paddleBase+path,method,{Authorization:"Bearer "+key,"Paddle-Version":"1"},body)).data;
}
const api={rpc,paddle,find:async params=>(await rpc("billing_sandbox_find",{p_user:null,p_txn:null,p_sub:null,...params}))[0]??null,
 list:async path=>{
   let url=new URL(paddleBase+path),rows=[];
   for(let i=0;i<5;i++){
     if(url.origin!==paddleBase||!["/transactions","/adjustments"].includes(url.pathname))throw Error("Invalid pagination");
     const p=await call(url.href,"GET",{Authorization:"Bearer "+key,"Paddle-Version":"1"});
     if(!Array.isArray(p.data))throw Error("Invalid list");
     rows.push(...p.data);
     if(p.meta?.pagination?.has_more===false)return rows;
     if(p.meta?.pagination?.has_more!==true||typeof p.meta.pagination.next!=="string")throw Error("Missing pagination");
     url=new URL(p.meta.pagination.next);
   }throw Error("Review required: pagination limit");
 }};
async function signed(raw,header){
 if(!header||header.length>4096)throw Error("Signature required");
 const fields=header.split(";").map(x=>x.split("=")),ts=fields.filter(x=>x[0]==="ts").map(x=>x[1]),sigs=fields.filter(x=>x[0]==="h1").map(x=>x[1]);
 if(ts.length!==1||!/^\d{1,12}$/.test(ts[0])||Math.abs(Date.now()/1000-Number(ts[0]))>5)throw Error("Invalid timestamp");
 const enc=new TextEncoder(),prefix=enc.encode(ts[0]+":"),data=new Uint8Array(prefix.length+raw.length);data.set(prefix);data.set(raw,prefix.length);
 const cryptoKey=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 for(const sig of sigs){if(/^[0-9a-f]{64}$/.test(sig)&&await crypto.subtle.verify("HMAC",cryptoKey,Uint8Array.from(sig.match(/../g),x=>parseInt(x,16)),data))return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw))}
 throw Error("Invalid signature");
}
async function bounded(req){
 const reader=req.body?.getReader();if(!reader)throw Error("Missing body");
 const parts=[];let len=0;try{while(true){const {done,value}=await reader.read();if(done)break;len+=value.length;if(len>1048576){await reader.cancel();throw Error("Body too large")}parts.push(value)}}finally{reader.releaseLock()}
 const b=new Uint8Array(len);let i=0;for(const p of parts){b.set(p,i);i+=p.length}return b;
}
function minimalEvent(e){
 if(!validId(e?.event_id,"evt")||typeof e.event_type!=="string"||e.event_type.length>100||typeof e.occurred_at!=="string"||!Number.isFinite(Date.parse(e.occurred_at))||!e.data||typeof e.data!=="object")throw Error("Invalid event");
 const data={};for(const k of ["id","subscription_id","action","status"]){const v=e.data[k];if(typeof v==="string"&&v.length<=100)data[k]=v}
 return {event_id:e.event_id,event_type:e.event_type,occurred_at:e.occurred_at,data};
}
async function drainOne(){
 const rows=await rpc("billing_sandbox_claim",{}),item=rows[0];if(!item)return {status:"empty"};
 let status="retry",ok=false;
 try{const result=await reconcile(api,item.event);status=result.status;ok=true}catch{status="retry"}
 await rpc("billing_sandbox_finish_event",{p_event:item.event.event_id,p_lease:item.lease_token,p_ok:ok,p_result:status});
 return {status};
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin"),cors=origin===allowed?{"Access-Control-Allow-Origin":allowed,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"}:{};
 const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...cors}});
 const action=new URL(req.url).searchParams.get("action");
 if(req.method==="GET"&&action==="readiness")return reply(200,{service:live?"production":"sandbox",account_api_configured:accountReady,payment_api_configured:ready});
 if(!accountReady)return reply(503,{error:"Account API not configured"});
 if(req.method==="OPTIONS")return origin===allowed?reply(200,{}):reply(403,{error:"Forbidden"});
 if(req.method!=="POST")return reply(405,{error:"POST only"});
 if(action==="webhook"){
   if(!ready)return reply(503,{error:"Payments not configured"});
   let event;try{event=minimalEvent(await signed(await bounded(req),req.headers.get("Paddle-Signature")))}catch{return reply(400,{error:"Invalid webhook"})}
   try{await rpc("billing_sandbox_enqueue",{p_event:event});if(typeof EdgeRuntime!=="undefined")EdgeRuntime.waitUntil(drainOne().catch(()=>{}));return reply(200,{status:"queued"})}catch{return reply(503,{error:"Notification storage unavailable"})}
 }
 if(action==="drain"){
   if(!ready)return reply(503,{error:"Payments not configured"});
   const bearer=req.headers.get("authorization")||"";
   const legacy=env("CYBERNEUM_WORKER_SECRET");
   if(!(legacy&&bearer==="Bearer "+legacy)){
     if(!/^Bearer [a-f0-9]{64}$/.test(bearer))return reply(401,{error:"Worker only"});
     try{if(await rpc("billing_sandbox_consume_worker_token",{p_token:bearer.slice(7)})!==true)return reply(401,{error:"Worker only"})}catch{return reply(503,{error:"Worker authorization unavailable"})}
   }
   try{return reply(200,await drainOne())}catch{return reply(503,{error:"Retry later"})}
 }
 if(origin!==allowed)return reply(403,{error:"Forbidden"});
 const auth=req.headers.get("authorization");if(!auth||!/^Bearer [A-Za-z0-9._-]+$/.test(auth))return reply(401,{error:"Sign in required"});
 const token=auth.slice(7);
 let user;try{user=await call(root+"/auth/v1/user","GET",{apikey:anon,Authorization:auth});if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id||"")||!user.email_confirmed_at||user.is_anonymous===true)throw Error("Unverified")}catch{return reply(401,{error:"Verified account required"})}
 try{
   const account={p_user:user.id};
   if(action==="status")return reply(200,(await rpc("billing_sandbox_account_status",account))[0]);
   if(action==="savings_read")return reply(200,await rpc("billing_sandbox_account_savings_read",account));
   if(action==="savings_delete"){await rpc("billing_sandbox_account_savings_delete",account);return reply(200,{deleted:true})}
   if(action==="savings_save"){
     let v;try{v=JSON.parse(new TextDecoder().decode(await bounded(req)))}catch{return reply(400,{error:"Invalid savings request"})}
     if(!v||typeof v.p_month!=="string"||!/^\d{4}-\d{2}-01$/.test(v.p_month)||![v.p_target,v.p_saved].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000))return reply(400,{error:"Invalid savings data"});
     await rpc("billing_sandbox_account_savings_save",{...account,p_month:v.p_month,p_target:v.p_target,p_saved:v.p_saved});return reply(200,{saved:true});
   }
   if((action==="checkout"||action==="portal")&&!ready)return reply(503,{error:"Payments not configured"});
   if(action==="checkout")return reply(200,await checkout(api,user.id));
   if(action==="portal")return reply(200,await portal(api,user.id));
   if(action==="health"){if(!admin.has(user.id))return reply(403,{error:"Admin only"});return reply(200,(await rpc("billing_sandbox_health",{}))[0])}
   if(action==="admin"){if(!admin.has(user.id))return reply(403,{error:"Admin only"});return reply(200,(await rpc("billing_sandbox_admin_summary",{}))[0])}
   return reply(404,{error:"Unknown action"});
 }catch(e){return reply(e.status===403?403:503,{error:"Operation needs review or retry"})}
});
