"use strict";
(()=>{
const el=id=>document.getElementById(id);
if(location.origin!=="http://127.0.0.1:8095")return;
let initializedToken=null,loading=null,busy=false;
// Publishable Paddle.js sandbox token only; never use a secret API key here.
el("sandbox-token").value="test_d95ad9de4b55508cc7d4b7e6c86";
el("sandbox-price").value="pri_01m90h3qygrxr55p2pzn7h5b41";
el("sandbox-form").hidden=false;el("sandbox-status").textContent="Sandbox configuration loaded. Confirm test mode and open checkout.";
let checkoutEventSeen=false;
function handleEvent(event){
 if(!event||typeof event.name!=="string")return;
 const status=el("sandbox-status");
 if(event.name==="checkout.error"||event.name==="checkout.warning"){
  checkoutEventSeen=true;
  const code=typeof event.code==="string"&&/^[a-z0-9_]{1,100}$/i.test(event.code)?event.code:"unknown";
  const help=code==="transaction_default_checkout_url_not_set"?"Set the default payment link in Paddle sandbox checkout configuration.":code==="transaction_checkout_not_enabled"?"Complete Paddle sandbox onboarding and verify checkout is enabled.":"Check that the sandbox price is active, recurring and belongs to the same sandbox account as the token.";
  status.textContent="Paddle "+event.name+": "+code+". "+help;
  console.warn("Paddle sandbox diagnostic",event.name,code);
 }else if(event.name==="checkout.loaded"){checkoutEventSeen=true;status.textContent="Sandbox checkout loaded. Use official test card details only."}
 else if(event.name==="checkout.completed"){checkoutEventSeen=true;status.textContent="Test checkout completed in the browser. Server review still required; no membership activated."}
}
function load(){
 if(loading)return loading;
 loading=new Promise((resolve,reject)=>{
 const s=document.createElement("script");s.src="https://cdn.paddle.com/paddle/v2/paddle.js";s.onload=resolve;s.onerror=reject;document.head.append(s);
 }).catch(e=>{loading=null;throw e});return loading;
}
el("sandbox-form").onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const token=el("sandbox-token").value.trim(),price=el("sandbox-price").value.trim();
 if(!/^test_[A-Za-z0-9]{27}$/.test(token)||!/^pri_[a-z0-9]{26}$/.test(price)||!el("sandbox-agree").checked){el("sandbox-status").textContent="Only sandbox client tokens and valid price IDs accepted.";return}
 if(initializedToken&&initializedToken!==token){el("sandbox-status").textContent="Reload before changing the sandbox token.";return}
 busy=true;el("sandbox-open").disabled=true;
 try{
 await load();if(!window.Paddle)throw Error("Unavailable");
 if(!initializedToken){Paddle.Environment.set("sandbox");Paddle.Initialize({token,eventCallback:handleEvent});initializedToken=token}
 checkoutEventSeen=false;
 Paddle.Checkout.open({items:[{priceId:price,quantity:1}],settings:{displayMode:"overlay"}});
 if(!checkoutEventSeen)el("sandbox-status").textContent="Test checkout requested. Review Paddle's displayed price and billing period.";
 }catch(err){el("sandbox-status").textContent="Could not open test checkout. Check the sandbox catalog and connection."}
 finally{busy=false;el("sandbox-open").disabled=false}
};
})();
