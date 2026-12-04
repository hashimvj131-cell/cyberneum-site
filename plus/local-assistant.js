"use strict";
(()=>{
const el=id=>document.getElementById(id),local=location.origin==="http://127.0.0.1:8095",tr=(a,b)=>document.documentElement.lang==="ar"?b:a;
const panel=el("local-assistant");if(!local)return;panel.hidden=false;el("paddle-sandbox-link").hidden=false;
let active=false;
el("local-ai-form").onsubmit=async e=>{
 e.preventDefault();if(active)return;
 const text=el("local-ai-text").value.trim(),out=el("local-ai-answer"),status=el("local-ai-status");
 if(!text||text.length>2000||!el("local-ai-consent").checked)return;
 active=true;el("local-ai-submit").disabled=true;out.textContent="";status.textContent=tr("Working locally…","جارٍ العمل محلياً…");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),195000);
 try{
  const response=await fetch("http://127.0.0.1:8096/assist",{method:"POST",headers:{"Content-Type":"application/json","X-Cyberneum-Local":"1"},body:JSON.stringify({task:el("local-ai-task").value,text,language:document.documentElement.lang==="ar"?"ar":"en"}),cache:"no-store",credentials:"omit",signal:controller.signal});
  const data=await response.json();
  if(!response.ok||typeof data.answer!=="string")throw Error("unavailable");
  out.textContent=data.answer;status.textContent=tr("Local model response. Verify before use.","إجابة النموذج المحلي. تحقق منها قبل الاستخدام.");
 }catch(err){status.textContent=tr("Local assistant unavailable. Check the bridge and Ollama model, then retry.","المساعد المحلي غير متاح. تحقق من الخدمة والنموذج ثم أعد المحاولة.")}
 finally{clearTimeout(timer);active=false;el("local-ai-submit").disabled=false}
};
el("local-ai-clear").onclick=()=>{if(active)return;el("local-ai-form").reset();el("local-ai-answer").textContent="";el("local-ai-status").textContent=""};
})();
