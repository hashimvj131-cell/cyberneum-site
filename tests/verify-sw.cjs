/* Node 18+, dependency-free service worker contract tests. */
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"../plus/sw.js"),"utf8");
async function verify(){
 const handlers={},deleted=[],added=[],network=[],scope="https://example.test/plus/";
 const entries=new Map();
 const version=source.match(/const CACHE="(cyberneum-plus-shell-v\d+)"/)?.[1];assert.ok(version);
 const old="cyberneum-plus-shell-v0";assert.notEqual(version,old);
 const cache={addAll:async assets=>{for(const a of assets){added.push(a);entries.set(new URL(a,scope).href,"cached:"+a)}},match:async url=>entries.get(url)};
 const caches={open:async name=>{assert.equal(name,version);return cache},keys:async()=>[old,version,"unrelated"],delete:async key=>deleted.push(key)};
 let claimed=false;
 vm.runInNewContext(source,{URL,caches,fetch:async req=>{network.push(req.url);return "network"},self:{registration:{scope},clients:{claim:async()=>{claimed=true}},addEventListener:(name,fn)=>handlers[name]=fn}});
 async function lifecycle(name){let pending;handlers[name]({waitUntil:p=>pending=p});await pending}
 async function request(url,mode="cors",method="GET"){let pending;handlers.fetch({request:{url,mode,method},respondWith:p=>pending=p});return pending?await pending:undefined}
 await lifecycle("install");assert.deepEqual([...added].sort(),["./index.html","./plus.css","./plus.js","./apps.js","./tools-core.js","./life-core.js","./optimizer-core.js","./optimizer-ui.js","./verified-core.js","./verified-basket.js","./watchlist-core.js","./verified-ui.js","./local-assistant.js","./manifest.webmanifest","./icon.svg"].sort());assert.ok(!added.includes("./offers.json"));
 await lifecycle("activate");assert.deepEqual(deleted,[old]);assert.ok(claimed);
 assert.equal(await request(scope,"navigate"),"cached:./index.html");
 assert.equal(await request(scope+"index.html?utm_source=test","navigate"),"cached:./index.html");
 assert.equal(await request(scope+"apps.js?v=1"),"cached:./apps.js");
 assert.equal(await request(scope+"plus.css"),"cached:./plus.css");
 assert.equal(await request(scope+"tools-core.js"),"cached:./tools-core.js");
 assert.equal(await request(scope+"life-core.js"),"cached:./life-core.js");
 assert.equal(await request(scope+"optimizer-core.js"),"cached:./optimizer-core.js");
 assert.equal(await request(scope+"optimizer-ui.js"),"cached:./optimizer-ui.js");
 assert.equal(await request(scope+"offers.json"),undefined);
 assert.equal(await request(scope+"retailers.json"),undefined);
 assert.equal(await request(scope+"verified-core.js"),"cached:./verified-core.js");
 assert.equal(await request(scope+"verified-ui.js"),"cached:./verified-ui.js");
 assert.equal(await request(scope+"local-assistant.js"),"cached:./local-assistant.js");
 assert.equal(await request(scope+"watchlist-core.js"),"cached:./watchlist-core.js");
 assert.equal(await request(scope+"verified-basket.js"),"cached:./verified-basket.js");
 assert.equal(await request(scope+"api/account"),undefined);
 assert.equal(await request(scope+"apps.js","cors","POST"),undefined);
 assert.equal(await request("https://other.test/plus/apps.js"),undefined);
 assert.equal(await request("https://example.test/plus-other/apps.js"),undefined);
 assert.equal(network.length,0);
 entries.delete(scope+"apps.js");assert.equal(await request(scope+"apps.js"),"network");
 console.log("PASS service worker lifecycle, shell version, query variants, bypasses and cache miss");
}
verify().catch(e=>{console.error(e);process.exitCode=1});
