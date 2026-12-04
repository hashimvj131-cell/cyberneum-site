"use strict";
(function(root){
const validMoney=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000000000;
function moneyInput(v){if(typeof v!=="string"||!/^\d+(?:\.\d{1,2})?$/.test(v.trim()))return null;const n=Math.round(Number(v)*100);return validMoney(n)?n:null}
function budget(income,expenses,goal){
 if(!validMoney(income)||!validMoney(goal)||!Array.isArray(expenses)||expenses.length!==6||!expenses.every(validMoney))return null;
 const spent=expenses.reduce((a,b)=>a+b,0),remaining=income-spent;
 return {spent,remaining,afterGoal:remaining-goal,savingRate:income?remaining/income*100:null};
}
function travel(people,nights,fare,room,other,buffer){
 if(!Number.isInteger(people)||people<1||people>30||!Number.isInteger(nights)||nights<0||nights>365||![fare,room,other].every(validMoney)||!Number.isInteger(buffer)||buffer<0||buffer>50)return null;
 const transport=people*fare,lodging=nights*room,base=transport+lodging+other,contingency=Math.round(base*buffer/100),total=base+contingency;
 return {transport,lodging,other,base,contingency,total,perPerson:Math.round(total/people)};
}
function dateStatus(date,today,done){
 if(done)return "done";
 if(date<today)return "overdue";
 if(date===today)return "today";
 const days=(Date.parse(date+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000;
 return days<=7?"soon":"later";
}
const phrases=[
["Hello","مرحباً","general"],["Thank you","شكراً","general"],["How much does this cost?","كم سعر هذا؟","shopping"],["Where is the supermarket?","أين السوبر ماركت؟","shopping"],["Please","من فضلك","general"],["I need help","أحتاج إلى مساعدة","general"],["Good morning","صباح الخير","general"],["See you later","أراك لاحقاً","general"],["Do you accept cards?","هل تقبلون البطاقات؟","shopping"],["I would like a receipt.","أريد إيصالاً.","shopping"],["Where is the airport?","أين المطار؟","travel"],["I have a reservation.","لدي حجز.","travel"],["Where is the bus station?","أين محطة الحافلات؟","travel"],["How long does it take?","كم يستغرق من الوقت؟","travel"],["Where is the meeting room?","أين غرفة الاجتماعات؟","work"],["I will send the report.","سأرسل التقرير.","work"],["Can you explain this?","هل يمكنك شرح هذا؟","work"],["I have a question.","لدي سؤال.","work"],["Excuse me","عفواً","general"],["I do not understand.","لا أفهم.","general"],["Can you repeat that?","هل يمكنك تكرار ذلك؟","general"],["Where is the hotel?","أين الفندق؟","travel"],["Is this available?","هل هذا متوفر؟","shopping"],["When does the meeting start?","متى يبدأ الاجتماع؟","work"]];
function phraseIds(category){return phrases.map((p,i)=>[p,i]).filter(([p])=>!category||p[2]===category).map(([,i])=>i)}
function learnedIds(raw){return Array.isArray(raw)?[...new Set(raw.filter(i=>Number.isInteger(i)&&i>=0&&i<phrases.length))]:[]}
const api={moneyInput,budget,travel,dateStatus,phrases,phraseIds,learnedIds};
if(typeof module==="object"&&module.exports)module.exports=api;else root.CyberneumLife=api;
})(typeof globalThis!=="undefined"?globalThis:this);
