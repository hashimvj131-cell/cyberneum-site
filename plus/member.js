"use strict";
(()=>{
const el=id=>document.getElementById(id),c=window.CYBERNEUM_MEMBER_CONFIG,message=el("member-message");
if(!c||c.mode!=="sandbox"||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(c.supabaseUrl)||!c.anonKey||!/^test_[A-Za-z0-9]+$/.test(c.paddleClientToken)){message.textContent="Hosted sandbox configuration pending. No payments enabled.";return}
let session=null,busy=false,paddleReady=false;
el("member-auth").hidden=false;message.textContent="Sign in or create a sandbox member account.";
async function request(path,body,auth=false){
 const response=await fetch(c.supabaseUrl+path,{method:"POST",headers:{"Content-Type":"application/json",apikey:c.anonKey,...(auth?{Authorization:"Bearer "+session}:{})},body:JSON.stringify(body),cache:"no-store",redirect:"error"});
 if(!response.ok)throw Error(response.status===401?"Please sign in with a verified account.":"Request needs review. Try refreshing or signing in again.");
 return await response.json();
}
const action=name=>request("/functions/v1/billing?action="+name,{},true);
function renderLogin(){session=null;el("member-account").hidden=true;el("member-auth").hidden=false;el("member-password").value="";el("member-status").textContent="";el("member-admin-result").textContent=""}
async function status(){const result=await action("status");el("member-status").textContent=(result.access?"Sandbox membership active":"Sandbox membership inactive")+" — "+String(result.reason)+(result.valid_until?" · Until "+new Date(result.valid_until).toLocaleString():"");}
async function guard(fn){if(busy)return;busy=true;try{await fn()}catch(e){message.textContent=e.message||"Request failed."}finally{busy=false}}
async function login(create){
 const email=el("member-email").value.trim(),password=el("member-password").value;
 if(!el("member-auth").reportValidity())return;
 try{
 const data=await request(create?"/auth/v1/signup":"/auth/v1/token?grant_type=password",{email,password});
 if(typeof data.access_token!=="string"){message.textContent="Check your email for account verification, then sign in.";return}
 session=data.access_token;el("member-auth").hidden=true;el("member-account").hidden=false;message.textContent="Signed in to sandbox.";await status();
 }finally{el("member-password").value=""}
}
el("member-auth").onsubmit=e=>{e.preventDefault();guard(()=>login(false))};
el("member-register").onclick=()=>guard(()=>login(true));
el("member-refresh").onclick=()=>guard(status);
el("member-signout").onclick=()=>guard(async()=>{try{await request("/auth/v1/logout",{},true)}catch{}finally{renderLogin();message.textContent="Signed out locally."}});
async function paddle(){
 if(paddleReady)return;
 await new Promise((resolve,reject)=>{const s=document.createElement("script");s.src="https://cdn.paddle.com/paddle/v2/paddle.js";s.onload=resolve;s.onerror=reject;document.head.append(s)});
 Paddle.Environment.set("sandbox");Paddle.Initialize({token:c.paddleClientToken,eventCallback:e=>{if(e.name==="checkout.completed"){message.textContent="Test checkout completed. Access requires verified server reconciliation.";guard(status)}}});paddleReady=true;
}
el("member-checkout").onclick=()=>guard(async()=>{
 if(!confirm("Open a sandbox checkout? No real card or payment details."))return;
 const result=await action("checkout");
 if(result.status==="already_bound"){message.textContent="Subscription already linked; use Manage subscription.";return}
 if(!/^txn_[a-z0-9]{26}$/.test(result.transaction_id))throw Error("Invalid checkout response");
 await paddle();Paddle.Checkout.open({transactionId:result.transaction_id,settings:{displayMode:"overlay"}});
});
el("member-portal").onclick=()=>guard(async()=>{const {url}=await action("portal");const parsed=new URL(url);if(parsed.protocol!=="https:"||!["customer-portal.paddle.com","sandbox-customer-portal.paddle.com"].includes(parsed.hostname))throw Error("Invalid portal URL");location.assign(parsed.href)});
el("member-admin").onclick=()=>guard(async()=>{const v=await action("admin");el("member-admin-result").textContent=Object.entries(v).map(([k,n])=>k.replaceAll("_"," ")+": "+n).join("\n")});
})();
