/* Node 18+; no dependencies. Static preview and extracted offer-rule tests, not browser integration. */
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,"..","plus"),read=name=>fs.readFileSync(path.join(root,name),"utf8");
const html=read("index.html"),app=read("apps.js"),base=read("plus.js"),sw=read("sw.js");
for(const [name,source] of [["apps",app],["plus",base],["service worker",sw]]){new Function(source);console.log("PASS syntax",name)}
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,"Duplicate element ID");
for(const m of [...app.matchAll(/\bel\("([^"]+)"\)/g),...base.matchAll(/\$\("([^"]+)"\)/g)])assert.ok(ids.includes(m[1]),"Missing element "+m[1]);
for(const name of ["shopping","deals","savings","budget","ksa","learning","reminders","career","languages","travel"])assert.ok(ids.includes(name),"Missing app "+name);
console.log("PASS all 10 app sections and direct DOM references");
const manifest=JSON.parse(read("manifest.webmanifest"));
for(const x of [manifest.start_url,...manifest.icons.map(i=>i.src)])assert.ok(fs.existsSync(path.join(root,x)),"Missing manifest asset "+x);
assert.equal(manifest.scope,"./");console.log("PASS manifest assets");
const body=base.slice(base.indexOf("function offerFresh("),base.indexOf("function renderOffers("));
assert.ok(body.startsWith("function offerFresh("),"Offer validator missing");
const validate=new Function("valid",body+";return offerValid;")(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000);
const now=Date.parse("2026-12-04T00:00:00Z");
const row={status:"approved",currency:"SAR",title:"Test fixture",merchant:"Fixture",price_halalas:500,source_url:"https://example.com/product",verified_at:"2026-12-03T00:00:00Z",expires_at:"2026-12-05T00:00:00Z"};
const cases=[["approved",row,true],["sample",{...row,status:"sample"},false],["expired",{...row,expires_at:"2026-12-04T00:00:00Z"},false],["stale",{...row,verified_at:"2026-11-29T00:00:00Z"},false],["wrong currency",{...row,currency:"USD"},false],["unsafe protocol",{...row,source_url:"http://example.com"},false],["credentials",{...row,source_url:"https://user:pass@example.com"},false],["float",{...row,price_halalas:5.5},false]];
for(const [name,x,expected] of cases){assert.equal(validate(x,now),expected,name);console.log("PASS offer",name)}
const fresh=new Function(body+";return offerFresh;")();
const freshnessCases=[["boundary",{"verified_at":"2026-12-03T09:00:00Z","expires_at":"2026-12-05T09:00:00Z","channel":"online"},true],["online stale",{"verified_at":"2026-12-03T08:59:59Z","expires_at":"2026-12-05T09:00:00Z","channel":"online"},false],["both stale",{"verified_at":"2026-12-03T08:59:59Z","expires_at":"2026-12-05T09:00:00Z","channel":"both"},false],["in store fresh",{"verified_at":"2026-12-02T09:00:00Z","expires_at":"2026-12-05T09:00:00Z","channel":"in_store"},true],["expired",{"verified_at":"2026-12-03T09:00:00Z","expires_at":"2026-12-04T09:00:00Z","channel":"online"},false],["future",{"verified_at":"2026-12-04T09:00:01Z","expires_at":"2026-12-05T09:00:00Z","channel":"online"},false],["no timezone",{"verified_at":"2026-12-03T09:00:00","expires_at":"2026-12-05T09:00:00Z","channel":"online"},false],["invalid",{"verified_at":"2026-12-03T09:00:00Z","expires_at":"invalidZ","channel":"online"},false],["offset",{"verified_at":"2026-12-03T12:00:00+03:00","expires_at":"2026-12-05T09:00:00Z","channel":"online"},true]];
for(const [name,x,expected] of freshnessCases){assert.equal(fresh(x,Date.parse("2026-12-04T09:00:00Z")),expected,name);console.log("PASS freshness",name)}
console.log("Static and unit checks complete; browser and deployment not exercised.");

const shoppingCore=base.slice(base.indexOf("const retailers="),base.indexOf("let state="));
const shopping=new Function(shoppingCore+";return {normalizeShopping,validPair,basketTotals}")();
const milk={name:"Milk",a:800,b:700},rice={name:"Rice",a:3200,b:3600};
assert.ok(shopping.validPair(["LuLu","Nesto"]));
assert.ok(!shopping.validPair(["Panda","Panda"]));
assert.ok(!shopping.validPair(["Unknown","Nesto"]));
const old=shopping.normalizeShopping({basket:[milk],savings:[{name:"Saved",amount:100}]});
assert.equal(old.basket.length,0);assert.equal(old.legacy.length,1);assert.equal(old.savings.length,1);
assert.equal(shopping.normalizeShopping({pair:["Panda","Tamimi"],basket:[milk]}).basket.length,1);
assert.equal(shopping.normalizeShopping({pair:["Panda","Panda"],basket:[milk]}).legacy.length,1);
assert.deepEqual(shopping.basketTotals([milk,rice]),{a:4000,b:4300,m:3900});
assert.ok(html.includes("Caution: Travel expenses excluded"));
console.log("PASS named retailer basket, legacy migration and travel caution checks");
