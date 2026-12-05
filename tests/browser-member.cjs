/* Browser exercise of member UI using local mock auth/API only. */
const assert=require("node:assert/strict"),{chromium}=require("playwright");
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({serviceWorkers:"block"});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const origin="http://127.0.0.1:8095",url=origin+"/plus/member.html",root="https://fixture.supabase.co";
 await page.route("**/member-config.js",route=>route.fulfill({contentType:"application/javascript",body:'window.CYBERNEUM_MEMBER_CONFIG={mode:"disabled"};'}));
 await page.goto(url);assert.match(await page.locator("#member-message").textContent(),/not open yet/);
 await page.unroute("**/member-config.js");
 assert.equal(await page.locator("#member-auth").isVisible(),false);
 await page.route("**/member-config.js",route=>route.fulfill({contentType:"application/javascript",body:'window.CYBERNEUM_MEMBER_CONFIG={mode:"sandbox",supabaseUrl:"https://fixture.supabase.co",anonKey:"fixture",paddleClientToken:"test_fixture"};'}));
 let rows=[],active=true,recovered=false,passwordUpdated=false,deleted=false;
 await page.route(root+"/**",async route=>{
   const req=route.request(),u=new URL(req.url()),headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,PUT,OPTIONS","Content-Type":"application/json"};
   if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
   const reply=(value,status=200)=>route.fulfill({status,headers,body:JSON.stringify(value)});
   if(u.pathname==="/auth/v1/recover"){recovered=true;return reply({})}
   if(u.pathname==="/auth/v1/token")return reply({access_token:"fixture-token"});
   if(u.pathname==="/auth/v1/user"&&req.method()==="PUT"){assert.equal(req.headers().authorization,"Bearer fixture-recovery");passwordUpdated=true;return reply({})}
   if(u.pathname==="/auth/v1/logout")return reply({});
   if(req.headers().authorization!=="Bearer fixture-token")return reply({},401);
   if(u.pathname==="/functions/v1/billing"){const action=u.searchParams.get("action");if(action==="status")return reply({access:active,reason:active?"sandbox_paid_period":"expired"});if(action==="health")return reply({pending:2,exhausted:0})}
   if(u.searchParams.get("action")==="savings_delete"){rows=[];deleted=true;return reply(null)}
   if(!active)return reply({},403);
   if(u.searchParams.get("action")==="savings_save"){const v=req.postDataJSON();rows=[{month:v.p_month,target_halalas:v.p_target,saved_halalas:v.p_saved}];return reply(null)}
   if(u.searchParams.get("action")==="savings_read")return reply(rows);
   return reply({},404);
 });
 await page.reload();
 await page.locator("#member-email").fill("fixture@example.test");
 await page.locator("#member-recover").click();await page.waitForFunction(()=>document.getElementById("member-message").textContent.includes("check your email"));assert.equal(recovered,true);
 await page.locator("#member-password").fill("fixture-password-123");await page.locator("#member-login").click();await page.waitForFunction(()=>document.getElementById("member-status").textContent.includes("membership active"));
 await page.getByText("Paid sandbox cloud savings",{exact:true}).click();
 await page.locator("#cloud-month").fill("2026-12");await page.locator("#cloud-target").fill("1000");await page.locator("#cloud-actual").fill("250.50");await page.locator("#cloud-savings button").click();await page.waitForFunction(()=>document.getElementById("cloud-result").textContent.includes("250.50"));assert.equal(rows[0].saved_halalas,25050);
 await page.getByText("Authorized administrator",{exact:true}).click();await page.locator("#member-health").click();await page.waitForFunction(()=>document.getElementById("member-admin-result").textContent.includes("pending: 2"));
 active=false;await page.locator("#cloud-load").click();await page.waitForFunction(()=>document.getElementById("member-message").textContent.includes("Active membership"));
 page.once("dialog",d=>d.accept());await page.locator("#cloud-delete").click();await page.waitForFunction(()=>document.getElementById("cloud-result").textContent.includes("deleted"));assert.equal(deleted,true);
 await page.locator("#member-signout").click();await page.waitForFunction(()=>!document.getElementById("member-auth").hidden);
 await page.goto(url+"?recovery=1#type=recovery&access_token=fixture-recovery&refresh_token=fixture-refresh");await page.waitForFunction(()=>!document.getElementById("member-reset").hidden);
 assert.equal(new URL(page.url()).hash,"");await page.locator("#member-new-password").fill("new-fixture-password-123");await page.locator("#member-reset button").click();await page.waitForFunction(()=>document.getElementById("member-message").textContent.includes("Password updated"));assert.equal(passwordUpdated,true);
 assert.deepEqual(errors,[]);console.log("PASS member browser: disabled default, recovery, sign-in, paid savings, health, expiry and deletion (mock services)");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
