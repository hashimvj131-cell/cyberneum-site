const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{webcrypto}=require("node:crypto");
// Live mode: CYBERNEUM_BILLING_MODE=production uses live secret names, live key format and api.paddle.com.
(async()=>{
 const core=await import("../supabase/functions/billing/core.mjs");
 const source=fs.readFileSync(path.join(__dirname,"../supabase/functions/billing/index.ts"),"utf8").replace(/^import.*\n/m,"");
 const root="https://fixture.supabase.co",origin="https://www.cyberneum.space";
 const load=env=>{let handler;const Deno={env:{get:k=>env[k]},serve:fn=>handler=fn};const calls=[];
  const mockFetch=async(url,options)=>{calls.push(url);
   if(url===root+"/auth/v1/user")return Response.json({id:"00000000-0000-4000-8000-000000000001",email_confirmed_at:"2026-12-05"});
   if(url.endsWith("/billing_sandbox_find"))return Response.json([{order_id:"00000000-0000-4000-8000-000000000002",customer_id:"ctm_"+"c".repeat(26),subscription_id:"sub_"+"s".repeat(26)}]);
   if(url.includes("paddle.com/customers/"))return Response.json({data:{urls:{general:{overview:"https://customer-portal.paddle.com/cpl_x"}}}});
   throw Error("Unexpected "+url)};
  new Function("Deno","fetch","crypto","checkout","reconcile","portal","validId","EdgeRuntime",source)(Deno,mockFetch,webcrypto,core.checkout,core.reconcile,core.portal,core.validId,undefined);
  return {handler,calls};};
 const base={SUPABASE_URL:root,SUPABASE_ANON_KEY:"anon",SUPABASE_SERVICE_ROLE_KEY:"service"};
 const readiness=async h=>(await h(new Request("https://x/billing?action=readiness"))).json();

 // Live mode fully configured.
 const liveEnv={...base,CYBERNEUM_BILLING_MODE:"production",PADDLE_API_KEY:"pdl_live_apikey_fixture",PADDLE_WEBHOOK_SECRET:"whsec",CYBERNEUM_SITE_ORIGIN:origin};
 const live=load(liveEnv);
 assert.deepEqual(await readiness(live.handler),{service:"production",account_api_configured:true,payment_api_configured:true});
 const r=await live.handler(new Request("https://x/billing?action=portal",{method:"POST",headers:{Origin:origin,Authorization:"Bearer t"},body:"{}"}));
 assert.equal(r.status,200);
 assert.ok(live.calls.some(u=>u.startsWith("https://api.paddle.com/customers/")),"live mode must call api.paddle.com");
 assert.ok(!live.calls.some(u=>u.includes("sandbox-api.paddle.com")),"live mode must not call the sandbox API");

 // Live mode refuses a sandbox key, and sandbox secret names are ignored in live mode.
 assert.equal((await readiness(load({...liveEnv,PADDLE_API_KEY:"pdl_sdbx_apikey_fixture"}).handler)).payment_api_configured,false);
 assert.equal((await readiness(load({...base,CYBERNEUM_BILLING_MODE:"production",PADDLE_SANDBOX_API_KEY:"pdl_live_apikey_x",PADDLE_SANDBOX_WEBHOOK_SECRET:"w",CYBERNEUM_SANDBOX_ORIGIN:origin}).handler)).payment_api_configured,false);
 // Sandbox mode refuses a live key; unknown mode is never ready.
 assert.equal((await readiness(load({...base,CYBERNEUM_BILLING_MODE:"sandbox",PADDLE_SANDBOX_API_KEY:"pdl_live_apikey_x",PADDLE_SANDBOX_WEBHOOK_SECRET:"w",CYBERNEUM_SANDBOX_ORIGIN:origin}).handler)).payment_api_configured,false);
 assert.equal((await readiness(load({...liveEnv,CYBERNEUM_BILLING_MODE:"live"}).handler)).payment_api_configured,false);
 // Wrong origin is rejected in live mode.
 assert.equal((await live.handler(new Request("https://x/billing?action=status",{method:"POST",headers:{Origin:"https://evil.test",Authorization:"Bearer t"},body:"{}"}))).status,403);
 console.log("PASS live billing mode: live secrets, live key format, api.paddle.com, sandbox isolation");
})().catch(e=>{console.error(e);process.exit(1)});
