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
function renderLookup(){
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

const B=window.CyberneumVerifiedBasket,C=window.CyberneumOptimizer,storageKey="cyberneum.verified.basket.v1";
let basket=[],basketNotice="";
try{const x=JSON.parse(localStorage.getItem(storageKey)||"[]");if(Array.isArray(x)){
 basket=x.filter(v=>v&&V.gtin(v.gtin)&&typeof v.name==="string"&&v.name.trim()&&v.name.length<=160&&typeof v.pack==="string"&&v.pack.length<=80&&V.norm(v.pack)&&typeof v.region==="string"&&v.region.length<=100&&V.norm(v.region)&&["online","in_store"].includes(v.channel)&&C.qtyOK(v.qty)).slice(0,100).map(v=>({gtin:V.gtin(v.gtin),name:v.name,pack:v.pack,region:v.region,channel:v.channel,qty:v.qty}));
 if(basket.length)basket=basket.filter(v=>V.norm(v.region)===V.norm(basket[0].region)&&v.channel===basket[0].channel);
}}catch(e){basketNotice=tr("Storage unavailable.","التخزين غير متاح.")}
function saveBasket(){try{localStorage.setItem(storageKey,JSON.stringify(basket));basketNotice=""}catch(e){basketNotice=tr("Storage unavailable.","التخزين غير متاح.")}}
function fresh(){return status==="ready"&&Date.now()-loadedAt<=300000}
function renderBasket(){
 const list=el("vb-items"),out=el("vb-plan"),msg=el("vb-status");list.replaceChildren();out.replaceChildren();
 const current=fresh()&&query?V.compare(feed,query,Date.now(),sourceOK):null;
 el("vb-add").disabled=!(current&&current.matches.length&&basket.length<100);
 const ul=node("ul");basket.forEach((x,i)=>{const li=node("li",x.name+" · "+x.pack+" · "+x.gtin+" × "+x.qty+" ");const btn=node("button",tr("Remove","حذف"));btn.type="button";btn.className="secondary";btn.onclick=()=>{basket.splice(i,1);saveBasket();renderBasket()};li.append(btn);ul.append(li)});list.append(ul);
 if(!basket.length){msg.textContent=basketNotice||tr("No verified basket items yet.","لا توجد منتجات في السلة بعد.");return}
 if(!fresh()){msg.textContent=tr("Refreshing or unavailable feed. Totals hidden.","العروض قيد التحديث أو غير متاحة. الإجماليات مخفية.");return}
 const r=B.calculate(basket,feed,V,C,Date.now(),sourceOK);
 msg.textContent=(basketNotice?basketNotice+" ":"")+basket[0].region+" · "+basket[0].channel+(r.missing.length?" · "+tr("Missing current prices: ","أسعار حالية مفقودة: ")+r.missing.join(", "):"")+(r.conflicts.length?" · "+tr("Conflicting offers excluded.","تم استبعاد العروض المتعارضة."):"");
 const single=node("ul");
 for(const s of r.plan.single){const li=node("li",s.store+": "+(s.complete?money(s.goods):tr("Incomplete","غير مكتمل")+" ("+s.covered+"/"+basket.length+")"));single.append(li)}
 out.append(node("h4",tr("Single-retailer coverage","تغطية المتاجر")),single);
 if(!r.plan.gross){out.append(node("p",tr("No complete verified basket. No total estimated.","لا توجد سلة معتمدة مكتملة. لم يتم تقدير الإجمالي.")));return}
 out.append(node("h4",tr("Lowest known product-only basket","أقل سلة معروفة للمنتجات فقط")),node("p",money(r.plan.gross.goods)));
 const plan=node("ul");for(const x of r.plan.gross.lines)plan.append(node("li",x.name+" × "+x.qty+" → "+x.store+" · "+money(x.subtotal)));
 out.append(plan,node("p",tr("Travel, delivery, time and stock limits are excluded. Confirm each price and quantity at source.","لا تشمل تكاليف التنقل والتوصيل والوقت وحدود التوفر. تحقق من السعر والكمية لدى المصدر.")));
}
el("vb-add").onclick=()=>{
 if(!fresh()||!query||basket.length>=100)return;
 const matches=V.compare(feed,query,Date.now(),sourceOK).matches,qty=Number(el("vb-qty").value);
 if(!matches.length||!C.qtyOK(qty))return;
 if(basket.length&&(V.norm(query.region)!==V.norm(basket[0].region)||query.channel!==basket[0].channel)){basketNotice=tr("Use the same region and channel, or clear the basket first.","استخدم المنطقة وقناة البيع نفسها أو امسح السلة أولاً.");renderBasket();return}
 const g=V.gtin(query.gtin),old=basket.find(v=>v.gtin===g&&V.norm(v.pack)===V.norm(query.pack));
 if(old){if(old.qty+qty>100){basketNotice=tr("Maximum 100 identical packs.","الحد الأقصى ١٠٠ عبوة.");renderBasket();return}old.qty+=qty}
 else basket.push({...query,gtin:g,name:matches[0].title.slice(0,160),qty});
 saveBasket();renderBasket();
};
el("vb-clear").onclick=()=>{if(confirm(tr("Clear the verified basket?","مسح السلة المعتمدة؟"))){basket=[];saveBasket();renderBasket()}};

function render(){renderLookup();renderBasket()}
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
 if(!V.gtin(barcode)){query=null;renderBasket();el("verified-results").replaceChildren();el("verified-status").textContent=tr("Invalid GTIN check digit or length. Enter an 8, 12, 13 or 14 digit barcode.","باركود غير صالح. أدخل ٨ أو ١٢ أو ١٣ أو ١٤ رقماً.");return}
 if(!pack||!region)return;
 query={gtin:barcode,pack,region,channel};refresh();
});
for(const id of ["verified-gtin","verified-pack","verified-region","verified-channel"])el(id).addEventListener("input",()=>{query=null;render()});
el("verified-refresh").addEventListener("click",refresh);
document.addEventListener("cyberneum:language",render);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(query||basket.length))refresh()});
setInterval(()=>{if(query||basket.length){if(Date.now()-loadedAt>300000&&status!=="loading")refresh();else render()}},30000);
el("verified-lookup").addEventListener("toggle",()=>{if(el("verified-lookup").open&&status!=="ready")refresh()});
render();if(basket.length)refresh();
})();
