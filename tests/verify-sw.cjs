/* Node 18+, dependency-free service worker contract tests. */
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"../plus/sw.js"),"utf8");
async function verify(){
 const handlers={},deleted=[],added=[],network=[],scope="https://example.test/plus/";
 const entries=new Map();
 const cache={addAll:async assets=>{for(const a of assets){added.push(a);entries.set(new URL(a,scope).href,"cached:"+a)}},match:async url=>entries.get(url)};
 const caches={open:async name=>{assert.equal(name,"cyberneum-plus-shell-v4");return cache},keys:async()=>["cyberneum-plus-shell-v3","cyberneum-plus-shell-v4","unrelated"],delete:async key=>deleted.push(key)};
 let claimed=false;
 vm.runInNewContext(source,{URL,caches,fetch:async req=>{network.push(req.url);return "network"},self:{registration:{scope},clients:{claim:async()=>{claimed=true}},addEventListener:(name,fn)=>handlers[name]=fn}});
 async function lifecycle(name){let pending;handlers[name]({waitUntil:p=>pending=p});await pending}
 async function request(url,mode="cors",method="GET"){let pending;handlers.fetch({request:{url,mode,method},respondWith:p=>pending=p});return pending?await pending:undefined}
 await lifecycle("install");assert.equal(added.length,6);assert.ok(!added.includes("./offers.json"));
 await lifecycle("activate");assert.deepEqual(deleted,["cyberneum-plus-shell-v3"]);assert.ok(claimed);
 assert.equal(await request(scope,"navigate"),"cached:./index.html");
 assert.equal(await request(scope+"index.html?utm_source=test","navigate"),"cached:./index.html");
 assert.equal(await request(scope+"apps.js?v=1"),"cached:./apps.js");
 assert.equal(await request(scope+"plus.css"),"cached:./plus.css");
 assert.equal(await request(scope+"offers.json"),undefined);
 assert.equal(await request(scope+"api/account"),undefined);
 assert.equal(await request(scope+"apps.js","cors","POST"),undefined);
 assert.equal(await request("https://other.test/plus/apps.js"),undefined);
 assert.equal(await request("https://example.test/plus-other/apps.js"),undefined);
 assert.equal(network.length,0);
 entries.delete(scope+"apps.js");assert.equal(await request(scope+"apps.js"),"network");
 console.log("PASS service worker lifecycle, shell version, query variants, bypasses and cache miss");
}
verify().catch(e=>{console.error(e);process.exitCode=1});
