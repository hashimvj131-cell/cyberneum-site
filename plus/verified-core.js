"use strict";
(function(root){
const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
function gtin(v){
 if(typeof v!=="string"||!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(v)||/^0+$/.test(v))return null;
 let sum=0;for(let i=v.length-2,w=3;i>=0;i--,w=4-w)sum+=Number(v[i])*w;
 return (10-sum%10)%10===Number(v.at(-1))?v.padStart(14,"0"):null;
}
function eligible(x,q,now,sourceOK){
 if(!x||x.status!=="approved"||x.is_sample!==false||x.comparison_eligible!==true||x.currency!=="SAR"||!Number.isSafeInteger(x.price_halalas)||x.price_halalas<=0||x.price_halalas>10000000)return false;
 if(!q||!gtin(q.gtin)||gtin(x.gtin)!==gtin(q.gtin)||!norm(q.pack)||norm(x.pack_size)!==norm(q.pack)||!norm(q.region)||norm(x.region)!==norm(q.region)||!["online","in_store"].includes(q.channel)||!(x.channel===q.channel||x.channel==="both")||norm(x.conditions)!=="none")return false;
 if(typeof x.title!=="string"||!x.title.trim()||typeof x.merchant!=="string"||!x.merchant.trim())return false;
 const zoned=v=>typeof v==="string"&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(v);
 if(!zoned(x.verified_at)||!zoned(x.expires_at))return false;
 const check=Date.parse(x.verified_at),expiry=Date.parse(x.expires_at),limit=(x.channel==="in_store"?72:24)*3600000;
 return Number.isFinite(check)&&Number.isFinite(expiry)&&check<=now&&now<expiry&&now-check<=limit&&sourceOK(x);
}
function compare(rows,q,now,sourceOK){
 const groups=new Map();
 for(const x of rows)if(eligible(x,q,now,sourceOK)){if(!groups.has(x.merchant))groups.set(x.merchant,[]);groups.get(x.merchant).push(x)}
 const matches=[],conflicts=[];
 for(const [merchant,items] of groups){
  if(new Set(items.map(x=>x.price_halalas)).size>1){conflicts.push(merchant);continue}
  matches.push(items.slice().sort((a,b)=>Date.parse(b.verified_at)-Date.parse(a.verified_at))[0]);
 }
 matches.sort((a,b)=>a.price_halalas-b.price_halalas||a.merchant.localeCompare(b.merchant));
 return {matches,conflicts};
}
const api={gtin,norm,eligible,compare};
if(typeof module==="object"&&module.exports)module.exports=api;else root.CyberneumVerified=api;
})(typeof globalThis!=="undefined"?globalThis:this);
