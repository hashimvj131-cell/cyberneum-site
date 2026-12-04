"use strict";
(()=>{
const C=window.CyberneumOptimizer,el=id=>document.getElementById(id),key="cyberneum.optimizer.v1";
const ar=()=>document.documentElement.lang==="ar",tr=(e,a)=>ar()?a:e;
const names=["لولو","نستو","بنده","التميمي","العثيم","بن داود","الدانوب","المزرعة"];
const label=j=>ar()?names[j]:C.STORES[j],cash=n=>new Intl.NumberFormat(ar()?"ar-SA":"en-SA",{style:"currency",currency:"SAR"}).format(n/100);
let state=C.normalize(null),storageError=false;
try{state=C.normalize(JSON.parse(localStorage.getItem(key)||"null"))}catch(e){storageError=true}
function save(){try{localStorage.setItem(key,JSON.stringify(state));storageError=false}catch(e){storageError=true}}
function node(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function value(input){if(input.value.trim()==="")return null;const n=Number(input.value);if(!Number.isFinite(n)||n<0||n>100000)return NaN;const cents=Math.round(n*100);return Math.abs(n*100-cents)<1e-6?cents:NaN}
function fields(){
 const p=el("opt-prices"),c=el("opt-costs");p.replaceChildren();c.replaceChildren();
 C.STORES.forEach((s,j)=>{
  for(const [container,kind] of [[p,"price"],[c,"cost"]]){
   const l=node("label",label(j)+(kind==="cost"?tr(" visit cost (SAR)"," تكلفة الزيارة (ريال)"):tr(" pack price (SAR)"," سعر العبوة (ريال)")));
   const input=node("input");input.type="number";input.min="0";input.max="100000";input.step=".01";input.id="opt-"+kind+"-"+j;input.placeholder=kind==="price"?tr("Unknown","غير معروف"):"0";
   if(kind==="cost"){input.value=(state.costs[j]/100).toFixed(2);input.addEventListener("change",()=>{const v=value(input);if(v!==null&&!C.priceOK(v)){input.value=(state.costs[j]/100).toFixed(2);return}state.costs[j]=v??0;save();render()})}
   l.append(input);container.append(l);
  }
 });
}
function table(container,headers,rows){
 const t=node("table"),thead=node("thead"),head=node("tr"),body=node("tbody");
 headers.forEach(h=>{const th=node("th",h);th.scope="col";head.append(th)});thead.append(head);
 for(const row of rows){const trr=node("tr");for(const v of row){const td=node("td");if(typeof v==="string")td.textContent=v;else td.append(v);trr.append(td)}body.append(trr)}
 t.append(thead,body);container.replaceChildren(t);
}
function plan(container,p,adjusted){
 container.replaceChildren();
 if(!p)return;
 const title=node("h4",adjusted?tr("Lowest estimated total including entered visit costs","أقل تكلفة تقديرية شاملة تكاليف الزيارة المدخلة"):tr("Lowest product-only total","أقل إجمالي للمنتجات فقط"));
 const metric=node("p",cash(adjusted?p.total:p.goods));metric.className="metric";
 container.append(title,metric,node("p",tr("Retailers: ","المتاجر: ")+p.used.map(s=>label(C.STORES.indexOf(s))).join(" · ")));
 if(adjusted)container.append(node("p",tr("Products: ","المنتجات: ")+cash(p.goods)+" | "+tr("Entered visit costs: ","تكاليف الزيارة المدخلة: ")+cash(p.visit)));
 const rows=p.lines.map(x=>[x.name,String(x.qty),label(C.STORES.indexOf(x.store)),cash(x.subtotal)]);
 const wrapper=node("div");wrapper.className="scroll";table(wrapper,[tr("Product","المنتج"),tr("Qty","الكمية"),tr("Retailer","المتجر"),tr("Subtotal","المجموع")],rows);container.append(wrapper);
}
function render(){
 const r=C.optimize(state);
 const rows=state.items.map((x,i)=>{const b=node("button",tr("Remove","حذف"));b.type="button";b.className="secondary";b.onclick=()=>{state.items.splice(i,1);save();render()};return [x.name,String(x.qty),...x.prices.map(v=>v===null?"—":cash(v)),b]});
 table(el("opt-items"),[tr("Product / pack","المنتج / العبوة"),tr("Qty","الكمية"),...C.STORES.map((_,j)=>label(j)),tr("Remove","حذف")],rows);
 const status=el("opt-status");
 status.textContent=(storageError?tr("Browser storage unavailable. ","التخزين المحلي غير متاح. "):"")+(r.missing.length?tr("No known price for: ","لا يوجد سعر معروف لـ: ")+r.missing.join(", "):state.items.length?tr("Only entered prices are compared. Unknown prices are excluded, not zero.","تتم مقارنة الأسعار المدخلة فقط. الأسعار المجهولة مستبعدة وليست صفراً."):tr("Add a product to begin.","أضف منتجاً للبدء."));
 const single=el("opt-single");single.replaceChildren();
 if(state.items.length)table(single,[tr("Retailer","المتجر"),tr("Coverage","التغطية"),tr("Complete basket, goods only","السلة الكاملة، المنتجات فقط"),tr("With entered visit costs","مع تكاليف الزيارة المدخلة")],r.single.map(x=>[label(x.j),x.covered+"/"+state.items.length,x.complete?cash(x.goods):tr("Incomplete","غير مكتمل"),x.complete?cash(x.total):"—"]));
 plan(el("opt-gross"),r.gross,false);plan(el("opt-net"),r.net,true);
}
el("opt-form").addEventListener("submit",e=>{
 e.preventDefault();const name=el("opt-name").value.trim(),qty=Number(el("opt-qty").value),prices=C.STORES.map((_,j)=>value(el("opt-price-"+j)));
 if(!name||!C.qtyOK(qty)||prices.some(p=>p!==null&&!C.priceOK(p))||state.items.length>=100)return;
 state.items.push({name,qty,prices});save();e.target.reset();render();
});
el("opt-clear").addEventListener("click",()=>{if(confirm(tr("Clear the advanced basket and visit cost estimates?","مسح السلة المتقدمة وتقديرات تكلفة الزيارة؟"))){state=C.normalize(null);save();fields();render()}});
document.addEventListener("cyberneum:language",()=>{const values=C.STORES.map((_,j)=>el("opt-price-"+j).value);fields();values.forEach((v,j)=>el("opt-price-"+j).value=v);render()});
fields();render();
})();
