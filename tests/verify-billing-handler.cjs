const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{createHmac,webcrypto}=require("node:crypto");
(async()=>{
 const core=await import("../supabase/functions/billing/core.mjs");
 const source=fs.readFileSync(path.join(__dirname,"../supabase/functions/billing/index.ts"),"utf8").replace(/^import.*\n/m,"");
 const root="https://fixture.supabase.co",origin="https://preview.example.test",uid="00000000-0000-4000-8000-000000000001",secret="fixture-webhook-secret",worker="fixture-worker-secret";
 const env={SUPABASE_URL:root,SUPABASE_ANON_KEY:"fixture-anon",SUPABASE_SERVICE_ROLE_KEY:"fixture-service",PADDLE_SANDBOX_API_KEY:"pdl_sdbx_apikey_fixture",PADDLE_SANDBOX_WEBHOOK_SECRET:secret,CYBERNEUM_SANDBOX_ORIGIN:origin,CYBERNEUM_BILLING_MODE:"sandbox",CYBERNEUM_ADMIN_UUIDS:uid,CYBERNEUM_WORKER_SECRET:worker};
 let handler,stored=[],calls=[],verified=true,challenge='a'.repeat(64),challengeFailure=false;
 const Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};
 const mockFetch=async(url,options)=>{
  calls.push([url,options.method,options.headers.Authorization]);
  if(url===root+"/auth/v1/user")return Response.json(verified?{id:uid,email_confirmed_at:"2026-12-04"}:{id:uid});
  if(url.endsWith("/billing_sandbox_enqueue")){stored.push(JSON.parse(options.body).p_event);return Response.json(true)}
  if(url.endsWith("/billing_sandbox_consume_worker_token")){assert.equal(options.headers.Authorization,"Bearer fixture-service");if(challengeFailure)return new Response(null,{status:503});const token=JSON.parse(options.body).p_token;const ok=token===challenge; if(ok)challenge=null;return Response.json(ok)}
  if(url.endsWith("/billing_sandbox_claim"))return Response.json([]);
  if(url.endsWith("/billing_sandbox_account_status")){assert.equal(JSON.parse(options.body).p_user,uid);return Response.json([{access:false,reason:"no_order",valid_until:null}]);}
  if(url.endsWith("/billing_sandbox_account_savings_save")){assert.equal(JSON.parse(options.body).p_user,uid);return new Response(null,{status:204})}
  if(url.endsWith("/billing_sandbox_account_savings_read"))return Response.json([]);
  if(url.endsWith("/billing_sandbox_account_savings_delete"))return new Response(null,{status:204});
  if(url.endsWith("/billing_sandbox_admin_summary"))return Response.json([{total_orders:0}]);
  throw Error("Unexpected mock request: "+url);
 };
 new Function("Deno","fetch","crypto","checkout","reconcile","portal","validId","EdgeRuntime",source)(Deno,mockFetch,webcrypto,core.checkout,core.reconcile,core.portal,core.validId,undefined);
 const send=(action,headers={},body="{}")=>handler(new Request("https://fixture.example/billing?action="+action,{method:"POST",headers,body}));
 assert.equal((await send("status",{Origin:"https://evil.test",Authorization:"Bearer test"})).status,403);
 assert.equal((await send("status",{Origin:origin})).status,401);
 assert.equal((await send("admin",{Origin:origin,Authorization:"Bearer test"})).status,200);
 verified=false;assert.equal((await send("status",{Origin:origin,Authorization:"Bearer test"})).status,401);verified=true;
 const status=await send("status",{Origin:origin,Authorization:"Bearer test"});assert.deepEqual(await status.json(),{access:false,reason:"no_order",valid_until:null});assert.equal(status.headers.get("Access-Control-Allow-Origin"),origin);
 assert.equal((await send("webhook")).status,400);
 const raw=JSON.stringify({event_id:"evt_"+"a".repeat(26),event_type:"transaction.completed",occurred_at:new Date().toISOString(),data:{id:"txn_"+"b".repeat(26),email:"not stored",other:"not stored"}});
 const ts=Math.floor(Date.now()/1000),sig=createHmac("sha256",secret).update(ts+":"+raw).digest("hex");
 assert.equal((await send("webhook",{"Paddle-Signature":"ts="+ts+";h1="+sig},raw+" ")).status,400);
 assert.equal((await send("webhook",{"Paddle-Signature":"ts="+ts+";h1="+sig},raw)).status,200);
 assert.equal(stored.length,1);assert.deepEqual(stored[0].data,{id:"txn_"+"b".repeat(26)});
 assert.equal((await send("drain")).status,401);assert.deepEqual(await (await send("drain",{Authorization:"Bearer "+worker})).json(),{status:"empty"});
 const claims=()=>calls.filter(x=>x[0].endsWith("/billing_sandbox_claim")).length;
 const before=claims();
 assert.equal((await send("drain",{Authorization:"Bearer "+"b".repeat(64)})).status,401);
 assert.equal((await send("drain",{Authorization:"Bearer malformed"})).status,401);
 assert.equal(claims(),before);
 assert.deepEqual(await (await send("drain",{Authorization:"Bearer "+"a".repeat(64)})).json(),{status:"empty"});
 assert.equal((await send("drain",{Authorization:"Bearer "+"a".repeat(64)})).status,401);
 challengeFailure=true;assert.equal((await send("drain",{Authorization:"Bearer "+"c".repeat(64)})).status,503);challengeFailure=false;
 assert.equal(claims(),before+1);
 assert.ok(calls.some(x=>x[0].endsWith("/billing_sandbox_account_status")&&x[2]==="Bearer fixture-service"));
 assert.equal((await send("savings_save",{Origin:origin,Authorization:"Bearer test"},JSON.stringify({p_user:"attacker",p_month:"2026-12-01",p_target:100,p_saved:50}))).status,200);
 assert.equal((await send("savings_save",{Origin:origin,Authorization:"Bearer test"},JSON.stringify({p_month:"bad",p_target:100,p_saved:50}))).status,400);
 assert.equal((await send("savings_delete",{Origin:origin,Authorization:"Bearer test"})).status,200);
 delete env.PADDLE_SANDBOX_API_KEY;new Function("Deno","fetch","crypto","checkout","reconcile","portal","validId","EdgeRuntime",source)(Deno,mockFetch,webcrypto,core.checkout,core.reconcile,core.portal,core.validId,undefined);
 assert.equal((await send("status",{Origin:origin,Authorization:"Bearer test"})).status,200);assert.equal((await send("checkout",{Origin:origin,Authorization:"Bearer test"})).status,503);
 console.log("PASS hosted billing HTTP handler: verified login, origin, signed minimal inbox, worker auth and no client entitlement write");
})().catch(e=>{console.error(e);process.exitCode=1});
