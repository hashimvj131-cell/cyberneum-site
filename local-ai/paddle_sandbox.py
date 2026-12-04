"""Paddle sandbox-only catalog/transaction inspection and webhook signature review.
No checkout creation, account activation, production keys or entitlement changes."""
import hashlib,hmac,json,os,re,time,argparse
from pathlib import Path
from urllib.request import Request,build_opener,ProxyHandler,HTTPRedirectHandler
from urllib.error import URLError
BASE="https://sandbox-api.paddle.com"
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def identifier(v,prefix):
    if not isinstance(v,str) or not re.fullmatch(prefix+r"_[a-z0-9]{26}",v):raise ValueError("Invalid Paddle ID")
    return v
def verify_signature(raw,header,secret,now=None):
    if not isinstance(raw,bytes) or not 0<len(raw)<=1048576 or not isinstance(header,str) or len(header)>4096 or not isinstance(secret,str) or not secret:raise ValueError("Invalid webhook inputs")
    parts=[p.split("=",1) for p in header.split(";")]
    if any(len(p)!=2 for p in parts):raise ValueError("Invalid signature header")
    ts=[v for k,v in parts if k=="ts"];sigs=[v for k,v in parts if k=="h1"]
    if len(ts)!=1 or not re.fullmatch(r"[0-9]{1,12}",ts[0]) or not sigs:raise ValueError("Invalid signature")
    if abs((time.time() if now is None else now)-int(ts[0]))>5:raise ValueError("Timestamp outside tolerance")
    digest=hmac.new(secret.encode(),ts[0].encode()+b":"+raw,hashlib.sha256).hexdigest()
    if not any(re.fullmatch(r"[0-9a-f]{64}",s) and hmac.compare_digest(digest,s) for s in sigs):raise ValueError("Invalid signature")
    event=json.loads(raw)
    if not isinstance(event,dict) or not isinstance(event.get("data"),dict):raise ValueError("Invalid event")
    identifier(event.get("event_id"),"evt")
    return event
def fetch(kind,id,key,opener=None):
    prefixes={"prices":"pri","transactions":"txn"}
    if kind not in prefixes:raise ValueError("Unsupported read")
    identifier(id,prefixes[kind])
    if not isinstance(key,str) or not re.fullmatch(r"pdl_sdbx_apikey_[A-Za-z0-9_]+",key):raise ValueError("Sandbox API key required")
    req=Request(BASE+"/"+kind+"/"+id,headers={"Authorization":"Bearer "+key,"Accept":"application/json","Paddle-Version":"1"},method="GET")
    op=opener or build_opener(ProxyHandler({}),NoRedirect())
    with op.open(req,timeout=20) as resp:raw=resp.read(1048577)
    if len(raw)>1048576:raise ValueError("Response too large")
    data=json.loads(raw).get("data")
    if not isinstance(data,dict) or data.get("id")!=id:raise ValueError("Mismatched response")
    return data
def check_price(row,price_id,currency,amount):
    if not isinstance(row,dict) or row.get("id")!=identifier(price_id,"pri") or row.get("status")!="active":raise ValueError("Inactive or wrong price")
    if row.get("billing_cycle")!={"interval":"month","frequency":1} or row.get("trial_period") is not None:raise ValueError("Expected monthly price with no trial")
    if row.get("unit_price")!={"amount":str(amount),"currency_code":currency}:raise ValueError("Catalog amount/currency mismatch")
    if row.get("unit_price_overrides")!=[]:raise ValueError("Unexpected country override; review separately")
    return {"mode":"sandbox","price_id":price_id,"currency":currency,"amount_minor":str(amount),"monthly":True}
def check_transaction(row,transaction_id,price_id,currency):
    if not isinstance(row,dict) or row.get("id")!=identifier(transaction_id,"txn") or row.get("status")!="completed" or row.get("currency_code")!=currency:raise ValueError("Incomplete or wrong transaction")
    identifier(row.get("subscription_id"),"sub")
    items=row.get("items")
    if not isinstance(items,list) or len(items)!=1 or not isinstance(items[0],dict):raise ValueError("Expected one line item")
    item=items[0]
    if type(item.get("quantity")) is not int or item["quantity"]!=1 or not isinstance(item.get("price"),dict) or item["price"].get("id")!=identifier(price_id,"pri"):raise ValueError("Unexpected line item")
    # Completed status is evidence of processing, not current entitlement, refund or ownership verification.
    return {"mode":"sandbox","transaction_id":transaction_id,"subscription_id":row["subscription_id"],"price_id":price_id,"completed":True,"entitlement_activated":False}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--price-id",required=True);p.add_argument("--currency",choices=["USD","GBP"],default="USD");p.add_argument("--amount",type=int,default=267);p.add_argument("--transaction-id");a=p.parse_args()
    if a.amount<=0:raise SystemExit("Positive catalog amount required")
    try:
        key=os.environ.get("PADDLE_SANDBOX_API_KEY")
        row=fetch("prices",a.price_id,key);result=check_price(row,a.price_id,a.currency,a.amount)
        if a.transaction_id:result["transaction"]=check_transaction(fetch("transactions",a.transaction_id,key),a.transaction_id,a.price_id,a.currency)
        print(json.dumps(result))
    except (ValueError,URLError,OSError,TypeError,AttributeError):raise SystemExit("Sandbox review failed. Check test credentials, catalog and transaction. No billing action taken.")
if __name__=="__main__":main()
