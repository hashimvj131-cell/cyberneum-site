"use strict";
(function(root){
const modes=["add","sub","mul","div"];
function question(mode,level,random=Math.random){
 if(!modes.includes(mode)||!["easy","medium","hard"].includes(level))throw Error("Invalid practice mode");
 const range=level==="easy"?10:level==="medium"?30:100;
 const factor=level==="easy"?5:level==="medium"?12:20;
 const pick=max=>1+Math.floor(Math.max(0,Math.min(.999999,random()))*max);
 let a=pick(mode==="mul"||mode==="div"?factor:range),b=pick(mode==="mul"||mode==="div"?factor:range),answer,sign;
 if(mode==="add"){answer=a+b;sign="+"}
 if(mode==="sub"){if(a<b)[a,b]=[b,a];answer=a-b;sign="−"}
 if(mode==="mul"){answer=a*b;sign="×"}
 if(mode==="div"){const n=a;a*=b;answer=n;sign="÷"}
 return {mode,a,b,answer,sign};
}
function hint(q,ar=false){
 const {a,b,mode,answer}=q;
 if(mode==="add")return ar?"ابدأ بـ "+a+" وأضف "+b+".": "Start with "+a+" and count up "+b+".";
 if(mode==="sub")return ar?"ابدأ بـ "+a+" واطرح "+b+".":"Start with "+a+" and count back "+b+".";
 if(mode==="mul")return ar?"اجمع "+a+" "+b+" مرات.":"Add "+a+" to itself "+b+" times in total.";
 return ar?"ما العدد الذي إذا ضربته في "+b+" يعطي "+a+"؟":"What number multiplied by "+b+" gives "+a+"?";
}
function normalizeStats(x){
 const safe=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:0;
 const answered=safe(x?.answered),correct=Math.min(answered,safe(x?.correct));
 return {answered,correct,streak:Math.min(correct,safe(x?.streak)),best:Math.min(correct,safe(x?.best))};
}
function score(stats,correct){
 const s=normalizeStats(stats);if(s.answered>=1000000)return s;
 s.answered++;if(correct){s.correct++;s.streak++;s.best=Math.max(s.best,s.streak)}else s.streak=0;return s;
}
const norm=v=>typeof v==="string"?v.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim():"";
function findServices(rows,query,category){
 const words=norm(query).split(" ").filter(Boolean);
 return rows.filter(x=>(!category||x.category===category)&&words.every(w=>norm([x.en,x.ar,x.keywords].join(" ")).includes(w)));
}
function compareSkills(owned,required){
 const parse=s=>{const unique=new Map();for(const raw of String(s).split(/[,;\n،]+/)){const v=raw.trim(),k=norm(v);if(k&&!unique.has(k))unique.set(k,v)}return [...unique.entries()].slice(0,50)};
 const have=new Set(parse(owned).map(x=>x[0])),needs=parse(required);
 return {matched:needs.filter(x=>have.has(x[0])).map(x=>x[1]),review:needs.filter(x=>!have.has(x[0])).map(x=>x[1]),total:needs.length};
}
const api={question,hint,normalizeStats,score,findServices,compareSkills};
if(typeof module==="object"&&module.exports)module.exports=api;else root.CyberneumTools=api;
})(typeof globalThis!=="undefined"?globalThis:this);
