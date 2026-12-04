"""Read-only Moyasar sandbox payment verifier. Does not create or charge payments.
No entitlement activation, production key, card data or webhook handler."""
import argparse, base64, json, os, uuid
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import URLError
AMOUNT=1000
CURRENCY="SAR"
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def uuid_text(v):
    if not isinstance(v,str):raise ValueError("ID required")
    return str(uuid.UUID(v))
def verify_payment(row,payment_id,order_id):
    if not isinstance(row,dict):raise ValueError("Invalid payment object")
    if row.get("id")!=uuid_text(payment_id):raise ValueError("Payment ID mismatch")
    if row.get("status")!="paid" or type(row.get("amount")) is not int or row["amount"]!=AMOUNT or row.get("currency")!=CURRENCY:
        raise ValueError("Payment not paid in expected amount/currency")
    if type(row.get("refunded")) is not int or row["refunded"]!=0:raise ValueError("Refunded or missing refund status")
    meta=row.get("metadata")
    if not isinstance(meta,dict) or meta.get("cyberneum_order_id")!=uuid_text(order_id):
        raise ValueError("Order metadata mismatch")
    return {"verified":True,"mode":"sandbox","payment_id":uuid_text(payment_id),"order_id":uuid_text(order_id),"amount_halalas":AMOUNT,"currency":CURRENCY,"entitlement_activated":False}
def fetch_sandbox(payment_id,key,opener=None):
    if not isinstance(key,str) or not key.startswith("sk_test_") or len(key)<=8:raise ValueError("Sandbox secret key required")
    pid=uuid_text(payment_id)
    auth=base64.b64encode((key+":").encode()).decode()
    req=Request("https://api.moyasar.com/v1/payments/"+pid,headers={"Authorization":"Basic "+auth,"Accept":"application/json"},method="GET")
    op=opener or build_opener(ProxyHandler({}),NoRedirect())
    with op.open(req,timeout=20) as response:raw=response.read(262145)
    if len(raw)>262144:raise ValueError("Response too large")
    return json.loads(raw)
def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument("--payment-id",required=True);parser.add_argument("--order-id",required=True);args=parser.parse_args()
    try:
        row=fetch_sandbox(args.payment_id,os.environ.get("MOYASAR_TEST_SECRET_KEY"))
        print(json.dumps(verify_payment(row,args.payment_id,args.order_id)))
    except (ValueError,URLError,OSError):raise SystemExit("Sandbox verification failed. Check the test key, IDs and provider transaction. No charge or entitlement action was taken.")
if __name__=="__main__":main()
