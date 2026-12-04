"use strict";
(function(root){
function normalize(raw,V,stores){
 const out=[],seen=new Set();
 if(!Array.isArray(raw))return out;
 for(const x of raw){
  if(!x||typeof x.name!=="string"||!x.name.trim()||x.name.length>160||!V.gtin(x.gtin)||typeof x.pack!=="string"||x.pack.length>80||!V.norm(x.pack)||typeof x.region!=="string"||x.region.length>100||!V.norm(x.region)||!["online","in_store"].includes(x.channel)||!(x.merchant===""||stores.includes(x.merchant))||!Number.isSafeInteger(x.target)||x.target<=0||x.target>10000000)continue;
  const item={name:x.name.trim(),gtin:V.gtin(x.gtin),pack:x.pack.trim(),region:x.region.trim(),channel:x.channel,merchant:x.merchant,target:x.target,paused:x.paused===true};
  const key=identity(item,V);if(seen.has(key))continue;seen.add(key);out.push(item);if(out.length>=50)break;
 }
 return out;
}
function identity(x,V){return JSON.stringify([V.gtin(x.gtin),V.norm(x.pack),V.norm(x.region),x.channel,x.merchant])}
function evaluate(item,feed,V,now,sourceOK){
 if(item.paused)return {status:"paused",match:null,conflicts:[]};
 const r=V.compare(feed,item,now,sourceOK);
 const matches=r.matches.filter(x=>!item.merchant||x.merchant===item.merchant);
 const conflicts=r.conflicts.filter(x=>!item.merchant||x===item.merchant);
 if(!matches.length)return {status:"unavailable",match:null,conflicts};
 const match=matches[0];
 return {status:match.price_halalas<=item.target?"target_met":"above_target",match,conflicts};
}
const api={normalize,identity,evaluate};
if(typeof module==="object"&&module.exports)module.exports=api;else root.CyberneumWatch=api;
})(typeof globalThis!=="undefined"?globalThis:this);
