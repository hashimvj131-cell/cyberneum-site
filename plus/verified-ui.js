"use strict";
(()=>{
const V=window.CyberneumVerified,el=id=>document.getElementById(id);
const ar=()=>document.documentElement.lang==="ar",tr=(a,b)=>ar()?b:a;
let feed=[],registry=new Map(),status="loading",query=null,request=0,loadedAt=0;
const money=n=>new Intl.NumberFormat(ar()?"ar-SA":"en-SA",{style:"currency",currency:"SAR"}).format(n/100);
function sourceOK(x){
 try{const u=new URL(x.source_url);return u.protocol==="https:"&&!u.username&&!u.password&&(!u.port||u.port==="443")&&registry.get(x.merchant)?.has(u.hostname)}catch(e){return false}
}
function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function render(){
 const box=el("verified-results"),msg=el("verified-status");box.replaceChildren();
 if(status!=="ready"||Date.now()-loadedAt>300000){msg.textContent=status==="loading"?tr("Checking published offer feed…","جارٍ التحقق من العروض المنشورة…"):tr("Offer feed unavailable or needs refresh. No cached prices shown.","العروض غير متاحة أو تحتاج إلى تحديث. لا تعرض الأسعار المخزنة.");return}
 if(!query){msg.textContent=tr("Enter a barcode, exact pack and retailer region. Results require an approved comparable offer.","أدخل الباركود والعبوة والمنطقة. تتطلب النتائج عرضاً معتمداً قابلاً للمقارنة.");return}
 const r=V.compare(feed,query,Date.now(),sourceOK);
 msg.textContent=r.matches.length?tr("Matching retailer offers: ","عروض المتاجر المطابقة: ")+r.matches.length:tr("No matching approved comparable prices. Check official retailer sites or enter observed prices manually.","لا توجد أسعار معتمدة مطابقة. تحقق من مواقع المتاجر أو أدخل الأسعار يدوياً.");
 if(r.conflicts.length)msg.textContent+=" "+tr("Conflicting prices excluded: ","تم استبعاد الأسعار المتعارضة: ")+r.conflicts.join(", ");
 for(const x of r.matches){
  const card=node("div"),title=node("strong",x.merchant+" · "+money(x.price_halalas)),detail=node("small",x.title+" · "+x.pack_size+" · "+x.region+" · "+x.channel),checked=node("small",tr("Checked: ","تم التحقق: ")+new Date(x.verified_at).toLocaleString(ar()?"ar-SA":"en-SA",{timeZone:"Asia/Riyadh"})),expiry=node("small",tr("Valid until: ","صالح حتى: ")+new Date(x.expires_at).toLocaleString(ar()?"ar-SA":"en-SA",{timeZone:"Asia/Riyadh"})),link=node("a",tr("Verify at retailer","تحقق لدى المتجر"));
  link.href=x.source_url;link.target="_blank";link.rel="noopener noreferrer";card.append(title,detail,checked,expiry,link);box.append(card);
 }
}
async function refresh(){
 const id=++request;status="loading";feed=[];registry=new Map();render();
 try{
  const [a,b]=await Promise.all([fetch("./offers.json",{cache:"no-store"}),fetch("./retailers.json",{cache:"no-store"})]);
  if(!a.ok||!b.ok)throw Error("feed");
  const [f,r]=await Promise.all([a.json(),b.json()]);
  if(f.schema_version!==1||r.schema_version!==1||!Array.isArray(f.offers)||f.offers.length>10000||!Array.isArray(r.retailers))throw Error("schema");
  if(id!==request)return;
  registry=new Map(r.retailers.filter(x=>typeof x?.merchant==="string"&&Array.isArray(x.domains)).map(x=>[x.merchant,new Set(x.domains)]));
  feed=f.offers;loadedAt=Date.now();status="ready";
 }catch(e){if(id!==request)return;status="error"}
 render();
}
el("verified-form").addEventListener("submit",e=>{
 e.preventDefault();
 const barcode=el("verified-gtin").value.trim(),pack=el("verified-pack").value.trim(),region=el("verified-region").value.trim(),channel=el("verified-channel").value;
 if(!V.gtin(barcode)){query=null;el("verified-results").replaceChildren();el("verified-status").textContent=tr("Invalid GTIN check digit or length. Enter an 8, 12, 13 or 14 digit barcode.","باركود غير صالح. أدخل ٨ أو ١٢ أو ١٣ أو ١٤ رقماً.");return}
 if(!pack||!region)return;
 query={gtin:barcode,pack,region,channel};refresh();
});
for(const id of ["verified-gtin","verified-pack","verified-region","verified-channel"])el(id).addEventListener("input",()=>{query=null;render()});
el("verified-refresh").addEventListener("click",refresh);
document.addEventListener("cyberneum:language",render);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&query)refresh()});
setInterval(()=>{if(query){if(Date.now()-loadedAt>300000&&status!=="loading")refresh();else render()}},30000);
el("verified-lookup").addEventListener("toggle",()=>{if(el("verified-lookup").open&&status!=="ready")refresh()});
render();
})();
