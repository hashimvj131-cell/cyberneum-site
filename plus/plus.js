"use strict";
const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat("en-SA",{style:"currency",currency:"SAR"}).format(n/100), cents=id=>Math.round(Number($(id).value)*100);
const key="cyberneum.plus.preview.v1";let state={basket:[],savings:[]};
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000;
try{const raw=JSON.parse(localStorage.getItem(key)||"null");if(raw&&Array.isArray(raw.basket)&&Array.isArray(raw.savings)){state={basket:raw.basket.filter(x=>x&&typeof x.name==="string"&&valid(x.a)&&valid(x.b)),savings:raw.savings.filter(x=>x&&typeof x.name==="string"&&valid(x.amount))}}}catch(e){$("storage-status").textContent="Browser storage unavailable. Changes may not persist."}
function save(){try{localStorage.setItem(key,JSON.stringify(state));$("storage-status").textContent=""}catch(e){$("storage-status").textContent="Browser storage unavailable. Changes may not persist."}}
function render(){const body=$("basket-body");body.replaceChildren();let a=0,b=0,m=0;state.basket.forEach((x,i)=>{a+=x.a;b+=x.b;m+=Math.min(x.a,x.b);const tr=document.createElement("tr");for(const value of [x.name,money(x.a),money(x.b)]){const td=document.createElement("td");td.textContent=value;tr.append(td)}const td=document.createElement("td"),button=document.createElement("button");button.type="button";button.textContent="Remove";button.setAttribute("aria-label","Remove "+x.name);button.addEventListener("click",()=>{state.basket.splice(i,1);save();render()});td.append(button);tr.append(td);body.append(tr)});$("basket-total").textContent="Store A: "+money(a)+" | Store B: "+money(b)+" | Split basket (excluding travel): "+money(m);$("saving-total").textContent=money(state.savings.reduce((sum,x)=>sum+x.amount,0));$("saving-list").replaceChildren();state.savings.forEach((x,i)=>{const li=document.createElement("li"),button=document.createElement("button");li.textContent=x.name+" — "+money(x.amount)+" ";button.type="button";button.className="secondary";button.textContent="Remove";button.addEventListener("click",()=>{state.savings.splice(i,1);save();render()});li.append(button);$("saving-list").append(li)})}
$("basket-form").addEventListener("submit",e=>{e.preventDefault();const name=$("item").value.trim(),a=cents("price-a"),b=cents("price-b");if(!name||!valid(a)||!valid(b))return;state.basket.push({name,a,b});save();render();e.target.reset()});
$("saving-form").addEventListener("submit",e=>{e.preventDefault();const name=$("saving-label").value.trim(),amount=cents("saving-amount");if(!name||!valid(amount)||amount<=0)return;state.savings.push({name,amount});save();render();e.target.reset()});
$("budget-form").addEventListener("submit",e=>{e.preventDefault();const remaining=cents("income")-cents("expense");$("budget-result").textContent="Monthly "+(remaining>=0?"surplus: ":"shortfall: ")+money(Math.abs(remaining))});
$("clear-data").addEventListener("click",()=>{if(confirm("Clear this browser's shopping and savings entries?")){state={basket:[],savings:[]};save();render()}});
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