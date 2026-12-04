import unittest,sqlite3,json,hmac,hashlib
from membership_sandbox import setup,bind_verified_account,ingest,entitlement,PRICE
USER="00000000-0000-4000-8000-000000000001";SUB="sub_"+"s"*26;CUSTOMER="ctm_"+"c"*26
START="2026-12-04T00:00:00Z";END="2027-01-04T00:00:00Z";NEXT="2027-02-04T00:00:00Z"
ITEMS=[{"price":{"id":PRICE},"quantity":1}]
class Membership(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:");setup(self.db);self.n=0
        self.sub={"id":SUB,"customer_id":CUSTOMER,"status":"active","currency_code":"USD","collection_mode":"automatic","items":ITEMS,"current_billing_period":{"starts_at":START,"ends_at":END}}
        self.tx={"id":"txn_"+"t"*26,"subscription_id":SUB,"customer_id":CUSTOMER,"status":"completed","currency_code":"USD","items":ITEMS,"billing_period":{"starts_at":START,"ends_at":END}}
    def send(self,kind,data,when=START,eid=None,bad=False):
        self.n+=1;raw=json.dumps({"event_id":eid or "evt_"+str(self.n).zfill(26),"event_type":kind,"occurred_at":when,"data":data}).encode()
        sig=hmac.new(b"fixture",b"1000:"+raw,hashlib.sha256).hexdigest()
        return ingest(self.db,raw,"ts=1000;h1="+("0"*64 if bad else sig),"fixture",1000)
    def access(self,at=START):return entitlement(self.db,USER,at)["access"]
    def ready(self):
        bind_verified_account(self.db,USER,SUB,CUSTOMER);self.send("subscription.created",self.sub);self.send("transaction.completed",self.tx)
    def test_unbound_and_pending(self):
        self.send("subscription.created",self.sub);self.assertFalse(self.access())
        bind_verified_account(self.db,USER,SUB,CUSTOMER);self.assertFalse(self.access())
        self.send("transaction.completed",self.tx);self.assertTrue(self.access())
    def test_out_of_order_initial(self):
        bind_verified_account(self.db,USER,SUB,CUSTOMER);self.send("transaction.completed",self.tx);self.assertFalse(self.access());self.send("subscription.created",self.sub);self.assertTrue(self.access())
    def test_renewal(self):
        self.ready();self.assertFalse(self.access(END))
        self.send("subscription.updated",{**self.sub,"current_billing_period":{"starts_at":END,"ends_at":NEXT}},END);self.assertFalse(self.access(END))
        self.send("transaction.completed",{**self.tx,"id":"txn_"+"n"*26,"billing_period":{"starts_at":END,"ends_at":NEXT}},END);self.assertTrue(self.access(END))
    def test_cancel_and_stale(self):
        self.ready();later="2026-12-05T00:00:00Z";self.send("subscription.canceled",{**self.sub,"status":"canceled"},later)
        self.assertFalse(self.access(later));self.assertEqual(self.send("subscription.updated",self.sub),"stale");self.assertFalse(self.access(later))
    def test_past_due(self):
        self.ready();self.send("subscription.past_due",{**self.sub,"status":"past_due"},"2026-12-05T00:00:00Z");self.assertFalse(self.access())
    def test_refund_hold(self):
        self.ready();self.send("adjustment.created",{"id":"adj_"+"a"*26,"transaction_id":self.tx["id"],"subscription_id":SUB,"action":"refund","status":"pending_approval"});self.assertFalse(self.access())
    def test_duplicate(self):
        e="evt_"+"e"*26;self.assertEqual(self.send("subscription.created",self.sub,eid=e),"recorded");self.assertEqual(self.send("subscription.created",self.sub,eid=e),"duplicate")
    def test_signature(self):
        with self.assertRaises(ValueError):self.send("subscription.created",self.sub,bad=True)
    def test_wrong_customer(self):
        bind_verified_account(self.db,USER,SUB,"ctm_"+"x"*26);self.send("subscription.created",self.sub);self.send("transaction.completed",self.tx);self.assertFalse(self.access())
    def test_wrong_price(self):
        self.ready();self.send("subscription.updated",{**self.sub,"items":[{"price":{"id":"pri_"+"x"*26},"quantity":1}]},"2026-12-05T00:00:00Z");self.assertFalse(self.access())
if __name__=="__main__":unittest.main()
