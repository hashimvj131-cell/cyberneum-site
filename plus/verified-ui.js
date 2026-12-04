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
 if(!fresh()||!query||basket.length||watches.some(x=>!x.paused)>=100)return;
 const matches=V.compare(feed,query,Date.now(),sourceOK).matches,qty=Number(el("vb-qty").value);
 if(!matches.length||!C.qtyOK(qty))return;
 if(basket.length&&(V.norm(query.region)!==V.norm(basket[0].region)||query.channel!==basket[0].channel)){basketNotice=tr("Use the same region and channel, or clear the basket first.","استخدم المنطقة وقناة البيع نفسها أو امسح السلة أولاً.");renderBasket();return}
 const g=V.gtin(query.gtin),old=basket.find(v=>v.gtin===g&&V.norm(v.pack)===V.norm(query.pack));
 if(old){if(old.qty+qty>100){basketNotice=tr("Maximum 100 identical packs.","الحد الأقصى ١٠٠ عبوة.");renderBasket();return}old.qty+=qty}
 else basket.push({...query,gtin:g,name:matches[0].title.slice(0,160),qty});
 saveBasket();renderBasket();
};
el("vb-clear").onclick=()=>{if(confirm(tr("Clear the verified basket?","مسح السلة المعتمدة؟"))){basket=[];saveBasket();renderBasket()}};


const W=window.CyberneumWatch,watchKey="cyberneum.watchlist.v1";
let watches=[],watchNotice="",editingKey=null;
try{watches=W.normalize(JSON.parse(localStorage.getItem(watchKey)||"[]"),V,C.STORES)}catch(e){watchNotice=tr("Watchlist storage unavailable.","تخزين قائمة المتابعة غير متاح.")}
function saveWatch(){try{localStorage.setItem(watchKey,JSON.stringify(watches));watchNotice=""}catch(e){watchNotice=tr("Watchlist storage unavailable.","تخزين قائمة المتابعة غير متاح.")}}
function resetWatchEditor(){editingKey=null;el("watch-form").reset();el("watch-cancel-edit").hidden=true}
function renderWatch(){
 const list=el("watch-results"),msg=el("watch-status");list.replaceChildren();
 let count=0;
 for(const x of watches){
  const card=node("div"),title=node("strong",x.name),detail=node("small",x.gtin+" · "+x.pack+" · "+x.region+" · "+x.channel+" · "+(x.merchant||tr("Any retailer","أي متجر"))),target=node("small",tr("Target: ","الهدف: ")+money(x.target));card.append(title,detail,target);
  if(x.paused)card.append(node("small",tr("Paused","متوقفة")));
  else if(!fresh())card.append(node("small",tr("Current feed unavailable or refreshing.","العروض غير متاحة أو قيد التحديث.")));
  else {
   const result=W.evaluate(x,feed,V,Date.now(),sourceOK);
   if(result.status==="target_met"){count++;const label=node("strong",tr("Target price reached","تحقق السعر المستهدف"));label.className="watch-hit";card.append(label)}
   else card.append(node("small",result.status==="above_target"?tr("Above target","أعلى من الهدف"):tr("No eligible current offer","لا يوجد عرض حالي مؤهل")));
   if(result.match){const m=result.match;card.append(node("strong",m.merchant+" · "+money(m.price_halalas)),node("small",tr("Checked: ","تم التحقق: ")+new Date(m.verified_at).toLocaleString(ar()?"ar-SA":"en-SA",{timeZone:"Asia/Riyadh"})));const link=node("a",tr("Verify at retailer","تحقق لدى المتجر"));link.href=m.source_url;link.target="_blank";link.rel="noopener noreferrer";card.append(link)}
   if(result.conflicts.length)card.append(node("small",tr("Conflicting offers excluded.","تم استبعاد العروض المتعارضة.")));
  }
  const actions=node("div");actions.className="watch-actions";
  for(const [label,action] of [[x.paused?tr("Resume","استئناف"):tr("Pause","إيقاف"),()=>{x.paused=!x.paused;saveWatch();renderWatch();if(!x.paused&&!fresh())refresh()}],[tr("Edit","تعديل"),()=>{editingKey=W.identity(x,V);el("watch-cancel-edit").hidden=false;el("watch-name").value=x.name;el("watch-gtin").value=x.gtin;el("watch-pack").value=x.pack;el("watch-region").value=x.region;el("watch-channel").value=x.channel;el("watch-merchant").value=x.merchant;el("watch-target").value=(x.target/100).toFixed(2);el("watch-name").focus()}],[tr("Remove","حذف"),()=>{if(editingKey===W.identity(x,V))resetWatchEditor();watches=watches.filter(v=>v!==x);saveWatch();renderWatch()}]]){
   const btn=node("button",label);btn.type="button";btn.className="secondary";btn.onclick=action;actions.append(btn);
  }
  card.append(actions);list.append(card);
 }
 msg.textContent=(watchNotice?watchNotice+" ":"")+(watches.length?tr("Saved watches: ","المتابعات المحفوظة: ")+watches.length+(fresh()?" · "+tr("Targets reached: ","الأهداف المحققة: ")+count:" · "+tr("Awaiting current feed","بانتظار العروض الحالية")):tr("No products watched yet.","لا توجد منتجات متابعة بعد."));
}
el("watch-form").addEventListener("submit",e=>{
 e.preventDefault();const amount=Number(el("watch-target").value),halalas=Math.round(amount*100);
 if(!Number.isFinite(amount)||Math.abs(amount*100-halalas)>1e-6)return;
 const proposed={name:el("watch-name").value.trim(),gtin:el("watch-gtin").value.trim(),pack:el("watch-pack").value.trim(),region:el("watch-region").value.trim(),channel:el("watch-channel").value,merchant:el("watch-merchant").value,target:halalas,paused:false};
 const item=W.normalize([proposed],V,C.STORES)[0];if(!item){watchNotice=tr("Check the barcode, pack, region and target price.","تحقق من الباركود والعبوة والمنطقة والسعر المستهدف.");renderWatch();return}
 const matching=watches.findIndex(x=>W.identity(x,V)===W.identity(item,V));
 const idx=editingKey===null?matching:watches.findIndex(x=>W.identity(x,V)===editingKey);
 if(editingKey!==null&&(idx<0||matching>=0&&matching!==idx)){watchNotice=tr("This watch already exists or was removed.","هذه المتابعة موجودة أو تم حذفها.");renderWatch();return}
 if(idx<0&&watches.length>=50){watchNotice=tr("Maximum 50 watches.","الحد الأقصى ٥٠ متابعة.");renderWatch();return}
 if(idx>=0){item.paused=watches[idx].paused;watches[idx]=item}else watches.push(item);
 saveWatch();resetWatchEditor();renderWatch();if(!fresh())refresh();
});
el("watch-cancel-edit").onclick=()=>{resetWatchEditor();watchNotice="";renderWatch()};
el("watch-use-query").onclick=()=>{
 if(!query){watchNotice=tr("Perform a valid barcode search first.","نفذ بحثاً صالحاً بالباركود أولاً.");renderWatch();return}
 const current=fresh()?V.compare(feed,query,Date.now(),sourceOK).matches[0]:null;
 el("watch-name").value=current?current.title:"";el("watch-gtin").value=query.gtin;el("watch-pack").value=query.pack;el("watch-region").value=query.region;el("watch-channel").value=query.channel;el("watch-target").focus();
};
el("watch-clear").onclick=()=>{if(confirm(tr("Clear all product watches?","مسح جميع المتابعات؟"))){watches=[];resetWatchEditor();saveWatch();renderWatch()}};

function render(){renderLookup();renderBasket();renderWatch()}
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
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&(query||basket.length||watches.some(x=>!x.paused)))refresh()});
setInterval(()=>{if(query||basket.length||watches.some(x=>!x.paused)){if(Date.now()-loadedAt>300000&&status!=="loading")refresh();else render()}},30000);
el("verified-lookup").addEventListener("toggle",()=>{if(el("verified-lookup").open&&status!=="ready")refresh()});
render();if(basket.length||watches.some(x=>!x.paused))refresh();
})();
