"use strict";
(()=>{
const el=id=>document.getElementById(id),c=window.CYBERNEUM_MEMBER_CONFIG,message=el("member-message");
const live=c&&c.mode==="production";
if(!c||!(c.mode==="sandbox"||live)||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(c.supabaseUrl)||!c.anonKey||!(live?/^live_[A-Za-z0-9]+$/:/^test_[A-Za-z0-9]+$/).test(c.paddleClientToken)){message.textContent="Membership sign-up is not open yet.";return}
const notice=el("member-mode");if(notice)notice.textContent=live?"Billed monthly by Paddle.com, our Merchant of Record. Cancel any time from Manage subscription.":"Sandbox only. No real charges or production access.";
if(live){document.title="Cyberneum Plus member account";const b=el("member-checkout");if(b)b.textContent="Subscribe — US$2.67/month";document.querySelectorAll("summary").forEach(x=>{x.textContent=x.textContent.replace(/sandbox /i,"")});document.querySelectorAll("details p").forEach(x=>{x.textContent=x.textContent.replace(/verified sandbox /i,"")});const a=el("member-admin");if(a)a.textContent="Load membership counts";}
let session=null,busy=false,paddleReady=false;
el("member-auth").hidden=false;message.textContent=live?"Sign in or create your Cyberneum Plus account.":"Sign in or create a sandbox member account.";
async function request(path,body,auth=false,method="POST"){
 const response=await fetch(c.supabaseUrl+path,{method,headers:{"Content-Type":"application/json",apikey:c.anonKey,...(auth?{Authorization:"Bearer "+session}:{})},body:JSON.stringify(body),cache:"no-store",redirect:"error"});
 if(!response.ok&&path.startsWith("/auth/v1/token")&&response.status===400)throw Error("Email or password is incorrect, or the email is not confirmed yet. Use \u201cSend password reset email\u201d if needed.");
 if(!response.ok&&path.startsWith("/auth/v1/signup")&&[400,422].includes(response.status))throw Error("That email may already have an account. Try signing in or resetting the password.");
 if(!response.ok&&response.status===429)throw Error("Too many attempts. Wait a few minutes and try again.");
 if(!response.ok)throw Error(response.status===403?"Active membership or authorized access required.":response.status===401?"Please sign in with a verified account.":"Request needs review. Try refreshing or signing in again.");
 const text=await response.text();return text?JSON.parse(text):null;
}
const action=name=>request("/functions/v1/billing?action="+name,{},true);
function renderLogin(){session=null;el("member-account").hidden=true;el("member-auth").hidden=false;el("member-password").value="";el("member-status").textContent="";el("member-admin-result").textContent="";el("cloud-result").replaceChildren();el("cloud-savings").reset();el("member-reset").hidden=true}
async function status(){const result=await action("status");el("member-status").textContent=(live?(result.access?"Membership active":"Membership inactive"):(result.access?"Sandbox membership active":"Sandbox membership inactive"))+" — "+String(result.reason)+(result.valid_until?" · Until "+new Date(result.valid_until).toLocaleString():"");}
async function guard(fn){if(busy)return;busy=true;try{await fn()}catch(e){message.textContent=e.message||"Request failed."}finally{busy=false}}
async function login(create){
 const email=el("member-email").value.trim(),password=el("member-password").value;
 if(!el("member-auth").reportValidity())return;
 try{
 const data=await request(create?"/auth/v1/signup?redirect_to="+encodeURIComponent(location.origin+location.pathname):"/auth/v1/token?grant_type=password",{email,password});
 if(typeof data.access_token!=="string"){message.textContent="Check your email for account verification, then sign in.";return}
 session=data.access_token;el("member-auth").hidden=true;el("member-account").hidden=false;message.textContent=live?"Signed in.":"Signed in to sandbox.";await status();
 }finally{el("member-password").value=""}
}
el("member-auth").onsubmit=e=>{e.preventDefault();guard(()=>login(false))};
el("member-register").onclick=()=>guard(()=>login(true));
el("member-recover").onclick=()=>guard(async()=>{
 const email=el("member-email");if(!email.reportValidity())return;
 const destination=location.origin+location.pathname;
 await request("/auth/v1/recover?redirect_to="+encodeURIComponent(destination),{email:email.value.trim()});
 message.textContent="If this address has an account, check your email for the reset link.";
});
const hash=new URLSearchParams(location.hash.slice(1));
if(hash.get("type")==="recovery"&&hash.get("access_token")){
 session=hash.get("access_token");history.replaceState(null,"",location.pathname+location.search);
 el("member-auth").hidden=true;el("member-reset").hidden=false;
 message.textContent="Enter a new password for the recovery session.";
}else if(hash.has("access_token")||hash.has("refresh_token")){
 history.replaceState(null,"",location.pathname+location.search);
 message.textContent="Email link processed. Sign in to your verified account.";
}
el("member-reset").onsubmit=e=>{e.preventDefault();guard(async()=>{
 if(!el("member-reset").reportValidity()||!session)return;
 try{await request("/auth/v1/user",{password:el("member-new-password").value},true,"PUT");await request("/auth/v1/logout",{},true).catch(()=>{});message.textContent="Password updated. Sign in again."}
 finally{el("member-new-password").value="";renderLogin()}
})};
el("member-refresh").onclick=()=>guard(status);
el("member-signout").onclick=()=>guard(async()=>{try{await request("/auth/v1/logout",{},true)}catch{}finally{renderLogin();message.textContent="Signed out locally."}});
async function paddle(){
 if(paddleReady)return;
 await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.paddle.com/paddle/v2/paddle.js";s.onload=resolve;s.onerror=reject;document.head.append(s)});
 if(!live)Paddle.Environment.set("sandbox");Paddle.Initialize({token:c.paddleClientToken,eventCallback:e=>{if(e.name==="checkout.completed"){message.textContent=live?"Payment received. Your membership will activate within a minute — press Refresh membership.":"Test checkout completed. Access requires verified server reconciliation.";guard(status)}}});paddleReady=true;
}
el("member-checkout").onclick=()=>guard(async()=>{
 message.textContent=live?"Opening secure checkout…":"Opening sandbox checkout…";
 const result=await action("checkout");
 if(result.status==="already_bound"){message.textContent="Subscription already linked; use Manage subscription.";return}
 if(!/^txn_[a-z0-9]{26}$/.test(result.transaction_id))throw Error("Invalid checkout response");
 await paddle();Paddle.Checkout.open({transactionId:result.transaction_id,settings:{displayMode:"overlay"}});
});
el("member-portal").onclick=()=>guard(async()=>{const {url}=await action("portal");const parsed=new URL(url);if(parsed.protocol!=="https:"||!["customer-portal.paddle.com","sandbox-customer-portal.paddle.com"].includes(parsed.hostname))throw Error("Invalid portal URL");location.assign(parsed.href)});
const cloud=(name,data={})=>request("/functions/v1/billing?action=savings_"+name,data,true);
function showSavings(rows){
 const out=el("cloud-result");out.replaceChildren();if(!Array.isArray(rows)||!rows.length){out.textContent="No saved monthly totals.";return}
 const dl=document.createElement("dl");for(const row of rows){const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=row.month;dd.textContent="Target SAR "+(Number(row.target_halalas)/100).toFixed(2)+" · Saved SAR "+(Number(row.saved_halalas)/100).toFixed(2);dl.append(dt,dd)}out.append(dl);
}
const halalas=s=>/^\d+(?:\.\d{1,2})?$/.test(s)&&Number(s)<=10000000?Math.round(Number(s)*100):null;
el("cloud-load").onclick=()=>guard(async()=>showSavings(await cloud("read")));
el("cloud-savings").onsubmit=e=>{e.preventDefault();guard(async()=>{
 const month=el("cloud-month").value,target=halalas(el("cloud-target").value),saved=halalas(el("cloud-actual").value);
 if(!/^\d{4}-\d{2}$/.test(month)||target===null||saved===null)throw Error("Check monthly totals.");
 await cloud("save",{p_month:month+"-01",p_target:target,p_saved:saved});showSavings(await cloud("read"));
})};
el("cloud-delete").onclick=()=>guard(async()=>{if(!confirm("Delete all your saved cloud savings totals?"))return;await cloud("delete");el("cloud-savings").reset();el("cloud-result").textContent="Cloud savings deleted."});
el("member-health").onclick=()=>guard(async()=>{const v=await action("health");el("member-admin-result").textContent=Object.entries(v).map(([k,n])=>k.replaceAll("_"," ")+": "+String(n??"—")).join("\n")});
el("member-admin").onclick=()=>guard(async()=>{const v=await action("admin");el("member-admin-result").textContent=Object.entries(v).map(([k,n])=>k.replaceAll("_"," ")+": "+n).join("\n")});
})();
