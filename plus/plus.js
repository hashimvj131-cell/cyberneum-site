"use strict";
const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat("en-SA",{style:"currency",currency:"SAR"}).format(n/100), cents=id=>Math.round(Number($(id).value)*100);
const key="cyberneum.plus.preview.v1";
const retailers={"LuLu":"لولو","Nesto":"نستو","Panda":"بنده","Tamimi":"التميمي","Al Othaim":"العثيم","BinDawood":"بن داود","Danube":"الدانوب","Farm Superstores":"المزرعة"};
const defaultPair=["LuLu","Nesto"];
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
function validPair(p){return Array.isArray(p)&&p.length===2&&p[0]!==p[1]&&p.every(x=>typeof x==="string"&&Object.prototype.hasOwnProperty.call(retailers,x))}
function normalizeShopping(raw){
 const rows=v=>Array.isArray(v)?v.filter(x=>x&&typeof x.name==="string"&&valid(x.a)&&valid(x.b)):[];
 const named=validPair(raw?.pair),pair=named?raw.pair.slice():defaultPair.slice();
 return {pair,basket:named?rows(raw.basket):[],legacy:[...rows(raw?.legacy),...(named?[]:rows(raw?.basket))],savings:Array.isArray(raw?.savings)?raw.savings.filter(x=>x&&typeof x.name==="string"&&valid(x.amount)):[]};
}
function basketTotals(rows){return rows.reduce((s,x)=>({a:s.a+x.a,b:s.b+x.b,m:s.m+Math.min(x.a,x.b)}),{a:0,b:0,m:0})}
let state=normalizeShopping(null);
try{state=normalizeShopping(JSON.parse(localStorage.getItem(key)||"null"))}catch(e){$("storage-status").textContent="Browser storage unavailable. Changes may not persist."}
const shoppingTr=(en,ar)=>document.documentElement.lang==="ar"?ar:en;
const storeName=s=>shoppingTr(s,retailers[s]);
function save(){try{localStorage.setItem(key,JSON.stringify(state));$("storage-status").textContent=""}catch(e){$("storage-status").textContent="Browser storage unavailable. Changes may not persist."}}
function render(){
 const [ra,rb]=state.pair,locked=state.basket.length>0;
 $("retailer-a").value=ra;$("retailer-b").value=rb;
 for(const [id,other] of [["retailer-a",rb],["retailer-b",ra]]){const sel=$(id);sel.disabled=locked;for(const opt of sel.options)opt.disabled=opt.value===other}
 const aName=storeName(ra),bName=storeName(rb),currency=shoppingTr(" (SAR)"," (ريال)");
 $("price-label-a").textContent=aName+currency;$("price-label-b").textContent=bName+currency;
 $("basket-head-a").textContent=aName;$("basket-head-b").textContent=bName;
 $("retailer-pair-status").textContent=locked?shoppingTr("Retailers are locked while the basket contains items. Remove the items to compare a different pair.","المتاجر ثابتة طالما تحتوي السلة على منتجات. احذف المنتجات لاختيار متجرين آخرين."):"";
 const body=$("basket-body");body.replaceChildren();
 state.basket.forEach((x,i)=>{const tr=document.createElement("tr");for(const value of [x.name,money(x.a),money(x.b)]){const td=document.createElement("td");td.textContent=value;tr.append(td)}const td=document.createElement("td"),button=document.createElement("button");button.type="button";button.textContent=shoppingTr("Remove","حذف");button.setAttribute("aria-label",shoppingTr("Remove ","حذف ")+x.name);button.addEventListener("click",()=>{state.basket.splice(i,1);save();render()});td.append(button);tr.append(td);body.append(tr)});
 const totals=basketTotals(state.basket);$("basket-total").textContent=aName+": "+money(totals.a)+" | "+bName+": "+money(totals.b)+" | "+shoppingTr("Split basket (excluding travel): ","السلة المقسمة (دون تكاليف التنقل): ")+money(totals.m);
 $("legacy-basket").hidden=!state.legacy.length;const legacyList=$("legacy-basket-list");legacyList.replaceChildren();
 state.legacy.forEach((x,i)=>{const li=document.createElement("li"),btn=document.createElement("button");li.textContent=x.name+" — "+shoppingTr("First price: ","السعر الأول: ")+money(x.a)+" / "+shoppingTr("Second price: ","السعر الثاني: ")+money(x.b)+" ";btn.type="button";btn.className="secondary";btn.textContent=shoppingTr("Remove","حذف");btn.onclick=()=>{state.legacy.splice(i,1);save();render()};li.append(btn);legacyList.append(li)});
 $("saving-total").textContent=money(state.savings.reduce((sum,x)=>sum+x.amount,0));$("saving-list").replaceChildren();state.savings.forEach((x,i)=>{const li=document.createElement("li"),button=document.createElement("button");li.textContent=x.name+" — "+money(x.amount)+" ";button.type="button";button.className="secondary";button.textContent=shoppingTr("Remove","حذف");button.addEventListener("click",()=>{state.savings.splice(i,1);save();render()});li.append(button);$("saving-list").append(li)});
}
for(const id of ["retailer-a","retailer-b"]){$(id).addEventListener("change",()=>{const pair=[$("retailer-a").value,$("retailer-b").value];if(!state.basket.length&&validPair(pair)){state.pair=pair;$("price-a").value="";$("price-b").value="";save()}render()})}
$("assign-legacy").addEventListener("click",()=>{if(!state.legacy.length)return;const [a,b]=state.pair;if(confirm(shoppingTr("Confirm previous first prices belong to "+a+" and second prices belong to "+b+"?","هل تؤكد أن الأسعار الأولى تخص "+storeName(a)+" والأسعار الثانية تخص "+storeName(b)+"؟"))){state.basket.push(...state.legacy);state.legacy=[];save();render()}});
$("basket-form").addEventListener("submit",e=>{e.preventDefault();const name=$("item").value.trim(),a=cents("price-a"),b=cents("price-b");if(!name||!$("price-a").value||!$("price-b").value||!valid(a)||!valid(b)||!validPair(state.pair))return;state.basket.push({name,a,b});save();e.target.reset();render()});
$("saving-form").addEventListener("submit",e=>{e.preventDefault();const name=$("saving-label").value.trim(),amount=cents("saving-amount");if(!name||!valid(amount)||amount<=0)return;state.savings.push({name,amount});save();render();e.target.reset()});
$("budget-form").addEventListener("submit",e=>{e.preventDefault();const remaining=cents("income")-cents("expense");$("budget-result").textContent="Monthly "+(remaining>=0?"surplus: ":"shortfall: ")+money(Math.abs(remaining))});
$("clear-data").addEventListener("click",()=>{if(confirm("Clear this browser's shopping and savings entries?")){state=normalizeShopping(null);save();render()}});
let approvedOffers=[],offerFeedState="loading";
function offerFresh(x,now=Date.now()){
 const zoned=v=>typeof v==="string"&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(v);
 if(!zoned(x.verified_at)||!zoned(x.expires_at))return false;
 const verified=Date.parse(x.verified_at),expires=Date.parse(x.expires_at);
 const maxAge=(x.channel==="online"||x.channel==="both"?24:72)*3600000;
 return Number.isFinite(verified)&&Number.isFinite(expires)&&verified<=now&&expires>now&&now-verified<=maxAge;
}

function offerValid(x,now=Date.now()){
 if(!x||x.status!=="approved"||x.currency!=="SAR"||typeof x.title!=="string"||!x.title.trim()||typeof x.merchant!=="string"||!x.merchant.trim()||!valid(x.price_halalas)||typeof x.source_url!=="string"||typeof x.expires_at!=="string"||typeof x.verified_at!=="string")return false;
 if(x.is_sample===true||!offerFresh(x,now))return false;
 try{const u=new URL(x.source_url);return u.protocol==="https:"&&!u.username&&!u.password&&(!u.port||u.port==="443")}catch(e){return false}
}
function renderOffers(){
 const list=$("offer-list");list.replaceChildren();const q=$("offer-search").value.trim().toLowerCase(),ar=document.documentElement.lang==="ar";let count=0;
 if(offerFeedState!=="ready"){ $("feed-status").textContent=offerFeedState==="loading"?(ar?"جارٍ تحميل العروض…":"Loading published offer feed…"):(ar?"تعذر تحميل العروض. لا توجد أسعار مخزنة معروضة.":"Offer feed unavailable. No cached prices displayed.");return; }
 for(const x of approvedOffers){if(!offerValid(x)||!([x.title,x.merchant,x.pack_size,x.region,x.category].filter(v=>typeof v==="string").join(" ")).toLowerCase().includes(q))continue;
 const div=document.createElement("div"),strong=document.createElement("strong"),small=document.createElement("small"),stamp=document.createElement("small"),link=document.createElement("a");strong.textContent=x.title;small.textContent=x.merchant+" · "+money(x.price_halalas);stamp.textContent=(ar?"تم التحقق: ":"Checked: ")+new Date(x.verified_at).toLocaleDateString(ar?"ar-SA":"en-SA",{timeZone:"Asia/Riyadh"});link.textContent=ar?"عرض المصدر":"View source";link.href=x.source_url;link.rel="noopener noreferrer";link.target="_blank";const details=document.createElement("small");details.textContent=[x.pack_size,x.region,x.channel,x.conditions].filter(v=>typeof v==="string"&&v.trim()).join(" · ");const expiry=document.createElement("small");expiry.textContent=(ar?"صالح حتى: ":"Valid until: ")+new Date(x.expires_at).toLocaleString(ar?"ar-SA":"en-SA",{timeZone:"Asia/Riyadh"});if(valid(x.previous_price_halalas)&&x.previous_price_halalas>x.price_halalas)small.textContent+=" · "+(ar?"سابقاً: ":"Was: ")+money(x.previous_price_halalas);div.append(strong,small,details,stamp,expiry,link);list.append(div);count++}
 $("feed-status").textContent=count?(ar?count+" عرضاً. تحقق من السعر والتوفر لدى المصدر.":count+" published offers. Confirm price and availability at source."):(ar?"لا توجد عروض مطابقة ومعتمدة حالياً.":"No matching approved offers yet.");
}
async function loadOffers(){try{const r=await fetch("./offers.json",{cache:"no-cache"});if(!r.ok)throw Error("feed");const f=await r.json();if(f.schema_version!==1||!Array.isArray(f.offers)||f.offers.length>10000)throw Error("schema");approvedOffers=f.offers.filter(x=>offerValid(x));offerFeedState="ready";renderOffers()}catch(e){approvedOffers=[];offerFeedState="error";renderOffers()}}
$("offer-search").addEventListener("input",renderOffers);
render();loadOffers();
// Recheck visible offers even when the customer leaves the page open.
setInterval(renderOffers,30000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)renderOffers()});
document.addEventListener("cyberneum:language",()=>{render();renderOffers()});
