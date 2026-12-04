"use strict";
// Integer halalas, exact same-pack manual observations. Missing prices are null.
(function(root){
const STORES=["LuLu","Nesto","Panda","Tamimi","Al Othaim","BinDawood","Danube","Farm Superstores"];
const priceOK=x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000;
const qtyOK=x=>Number.isInteger(x)&&x>=1&&x<=100;
function normalize(raw){
 const items=Array.isArray(raw?.items)?raw.items.filter(x=>x&&typeof x.name==="string"&&x.name.trim()&&x.name.length<=160&&qtyOK(x.qty)&&Array.isArray(x.prices)&&x.prices.length===8&&x.prices.every(p=>p===null||priceOK(p))).slice(0,100).map(x=>({name:x.name,qty:x.qty,prices:x.prices.slice()})):[];
 const costs=Array.isArray(raw?.costs)&&raw.costs.length===8&&raw.costs.every(priceOK)?raw.costs.slice():Array(8).fill(0);
 return {items,costs};
}
function optimize(raw){
 const {items,costs}=normalize(raw);
 if(!items.length)return {single:[],gross:null,net:null,missing:[]};
 const missing=items.filter(x=>x.prices.every(p=>p===null)).map(x=>x.name);
 const single=STORES.map((store,j)=>{
  const covered=items.filter(x=>x.prices[j]!==null);
  const goods=covered.reduce((s,x)=>s+x.qty*x.prices[j],0);
  return {store,j,covered:covered.length,goods,total:goods+costs[j],complete:covered.length===items.length};
 });
 if(missing.length)return {single,gross:null,net:null,missing};
 let gross=null,net=null;
 // Enumerate at most 255 retailer subsets. For each subset, choose cheapest
 // known price per item. Charge only retailers actually used by that assignment.
 // With nonnegative fixed visit costs, every globally optimal assignment has
 // a subset containing exactly its used retailers; this enumeration finds it.
 const better=(a,b,metric)=>!b||a[metric]<b[metric]||a[metric]===b[metric]&&(a.used.length<b.used.length||a.used.length===b.used.length&&a.mask<b.mask);
 for(let mask=1;mask<256;mask++){
  let goods=0,ok=true;const used=new Set(),lines=[];
  for(const x of items){
   let best=null,j=-1;
   for(let k=0;k<8;k++)if((mask&(1<<k))&&x.prices[k]!==null&&(best===null||x.prices[k]<best)){best=x.prices[k];j=k}
   if(j<0){ok=false;break}
   used.add(j);goods+=best*x.qty;lines.push({name:x.name,qty:x.qty,store:STORES[j],price:best,subtotal:best*x.qty});
  }
  if(!ok)continue;
  const ids=[...used].sort((a,b)=>a-b),visit=ids.reduce((s,j)=>s+costs[j],0);
  const plan={goods,visit,total:goods+visit,used:ids.map(j=>STORES[j]),lines,mask:ids.reduce((m,j)=>m|(1<<j),0)};
  if(better(plan,gross,"goods"))gross=plan;
  if(better(plan,net,"total"))net=plan;
 }
 return {single,gross,net,missing};
}
const api={STORES,priceOK,qtyOK,normalize,optimize};
if(typeof module==="object"&&module.exports)module.exports=api;
else root.CyberneumOptimizer=api;
})(typeof globalThis!=="undefined"?globalThis:this);
