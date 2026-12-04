/* Hosted browser smoke test; isolated fixtures, no live payments or AI. */
const assert=require("node:assert/strict"),{chromium}=require("playwright");
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({acceptDownloads:true,serviceWorkers:"block"});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const gtin="4006381333931",now=Date.now(),stamp=new Date(now-60000).toISOString(),expiry=new Date(now+3600000).toISOString();
 const fixture={status:"approved",is_sample:false,comparison_eligible:true,currency:"SAR",gtin,pack_size:"1 L",region:"Dammam",channel:"in_store",conditions:"none",title:"CI fixture milk",merchant:"LuLu",price_halalas:800,verified_at:stamp,expires_at:expiry,source_url:"https://gcc.luluhypermarket.com/en-sa/deals/"};
 await page.route("**/plus/offers.json",r=>r.fulfill({json:{schema_version:1,offers:[fixture,{...fixture,merchant:"Nesto",price_halalas:700,source_url:"https://nestooffers.com/"}]}}));
 await page.route("http://127.0.0.1:8096/assist",r=>r.fulfill({status:200,headers:{"Access-Control-Allow-Origin":"http://127.0.0.1:8095","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-Cyberneum-Local","Content-Type":"application/json"},body:JSON.stringify({answer:"Mocked local assistant answer",model:"fixture"})}));
 await page.goto("http://127.0.0.1:8095/plus/");
 const loc=id=>page.locator("#"+id),fill=async(id,v)=>loc(id).fill(String(v)),submit=async(id)=>loc(id).locator("button:not([type=button])").first().click();
 const open=async(id)=>loc(id).locator(":scope > summary").click();
 const contains=async(id,regex)=>{await page.waitForFunction(({id,pattern})=>new RegExp(pattern).test(document.getElementById(id).textContent),{id,pattern:regex.source});};
 assert.equal(await page.locator("video").count(),10);
 await fill("item","Fixture rice");await fill("price-a",8);await fill("price-b",7);await submit("basket-form");await contains("basket-total",/7\.00/);
 await open("advanced-shopping");await fill("opt-name","Fixture milk 1 L");await fill("opt-price-0",8);await fill("opt-price-1",7);await submit("opt-form");await contains("opt-gross",/7\.00/);
 await open("verified-lookup");await fill("verified-gtin",gtin);await fill("verified-pack","1 L");await fill("verified-region","Dammam");await submit("verified-form");await contains("verified-status",/Matching retailer offers: 2/);await loc("vb-add").click();await contains("vb-plan",/7\.00/);
 await fill("watch-name","Fixture milk");await fill("watch-gtin",gtin);await fill("watch-pack","1 L");await fill("watch-region","Dammam");await fill("watch-target",7);await submit("watch-form");await contains("watch-status",/Targets reached: 1/);
 await contains("feed-status",/published offers/);await fill("saving-label","Fixture savings");await fill("saving-amount",5);await submit("saving-form");await contains("saving-total",/5\.00/);
 await fill("income",5000);await fill("expense",4000);await submit("budget-form");await contains("budget-result",/1,000\.00/);
 await page.locator("#budget details.advanced-optimizer > summary").click();await fill("life-income",5000);await fill("life-housing",2000);await submit("life-budget");await contains("life-budget-result",/3,000\.00/);
 await fill("ksa-search","national address");await contains("ksa-results",/SPL/);
 await loc("learn-level").selectOption("div");await loc("learn-difficulty").selectOption("hard");const q=(await loc("learn-question").textContent()).match(/(\d+) ÷ (\d+)/);assert.ok(q);await fill("learn-answer",Number(q[1])/Number(q[2]));await submit("learn-form");await contains("learn-result",/Correct/);
 await fill("reminder-title","Fixture reminder");await fill("reminder-date","2099-01-01");await submit("reminder-form");await contains("reminder-count",/Active: 1/);await loc("reminder-list").getByRole("button",{name:"Complete",exact:true}).click();await contains("reminder-count",/Completed: 1/);
 await fill("career-role","Engineer");await fill("career-years",2);await fill("career-skills","Planning");await submit("career-form");assert.match(await loc("career-result").inputValue(),/Engineer/);
 await page.locator("#career details.advanced-optimizer > summary").click();await fill("skill-owned","SAP PM");await fill("skill-required","SAP PM, Scheduling");await submit("skill-form");await contains("skill-result",/Scheduling/);
 await loc("phrase-category").selectOption("travel");await loc("phrase-learned").click();await contains("phrase-progress",/1\//);
 await fill("travel-people",2);await fill("travel-fare",500);await fill("travel-nights",3);await fill("travel-room",200);await fill("travel-other",300);await fill("travel-buffer",10);await submit("travel-form");await contains("travel-result",/2,090\.00/);
 assert.equal(await loc("local-assistant").isVisible(),true);
 // Browser exercises form gating; real Ollama transport is not tested here.
 await fill("local-ai-text","Explain 2+2");await loc("local-ai-consent").check();await loc("local-ai-submit").click();await contains("local-ai-answer",/Mocked local assistant answer/);
 await loc("lang-toggle").click();assert.equal(await page.locator("html").getAttribute("lang"),"ar");await loc("lang-toggle").click();
 await page.reload();await contains("saving-total",/5\.00/);await contains("reminder-count",/Completed: 1/);assert.equal(await page.locator("video").count(),10);
 assert.deepEqual(errors,[]);console.log("PASS Chromium: all ten tools, advanced baskets, watchlist, local storage, language switching, mocked assistant");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
