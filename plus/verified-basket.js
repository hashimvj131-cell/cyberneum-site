"use strict";
(function(root){
function calculate(items,feed,V,C,now,sourceOK){
 const conflicts=[],missing=[];
 const rows=items.map(x=>{
  const result=V.compare(feed,x,now,sourceOK);
  if(result.conflicts.length)conflicts.push({name:x.name,stores:result.conflicts});
  const prices=C.STORES.map(s=>result.matches.find(m=>m.merchant===s)?.price_halalas??null);
  if(prices.every(p=>p===null))missing.push(x.name);
  return {name:x.name,qty:x.qty,prices};
 });
 return {rows,conflicts,missing,plan:C.optimize({items:rows,costs:Array(8).fill(0)})};
}
const api={calculate};
if(typeof module==="object"&&module.exports)module.exports=api;else root.CyberneumVerifiedBasket=api;
})(typeof globalThis!=="undefined"?globalThis:this);
