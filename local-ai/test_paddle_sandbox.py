import unittest,hmac,hashlib,json
from paddle_sandbox import verify_signature,check_price,check_transaction,fetch
P="pri_"+"a"*26;T="txn_"+"b"*26;S="sub_"+"c"*26;E="evt_"+"d"*26
PRICE={"id":P,"status":"active","billing_cycle":{"interval":"month","frequency":1},"trial_period":None,"unit_price":{"amount":"267","currency_code":"USD"},"unit_price_overrides":[]}
TX={"id":T,"status":"completed","currency_code":"USD","subscription_id":S,"items":[{"price":{"id":P},"quantity":1}]}
class PaddleTests(unittest.TestCase):
    def test_price(self):
        self.assertTrue(check_price(PRICE,P,"USD",267)["monthly"])
        for change in [{"status":"archived"},{"billing_cycle":{"interval":"year","frequency":1}},{"unit_price":{"amount":"999","currency_code":"USD"}},{"unit_price_overrides":[{}]},{"trial_period":{}}]:
            with self.assertRaises(ValueError):check_price({**PRICE,**change},P,"USD",267)
    def test_transaction(self):
        self.assertFalse(check_transaction(TX,T,P,"USD")["entitlement_activated"])
        for change in [{"status":"paid"},{"currency_code":"GBP"},{"subscription_id":None},{"items":[{"price":{"id":P},"quantity":2}]}]:
            with self.assertRaises(ValueError):check_transaction({**TX,**change},T,P,"USD")
    def test_signatures(self):
        raw=json.dumps({"event_id":E,"data":{}}).encode();ts=1000;secret="fixture-secret"
        sig=hmac.new(secret.encode(),str(ts).encode()+b":"+raw,hashlib.sha256).hexdigest();header=f"ts={ts};h1={sig}"
        self.assertEqual(verify_signature(raw,header,secret,ts)["event_id"],E)
        for body,h,n in [(raw+b" ",header,ts),(raw,header,ts+6),(raw,"ts=1000;h1=bad",ts),(raw,header+";ts=1000",ts)]:
            with self.assertRaises(ValueError):verify_signature(body,h,secret,n)
    def test_live_rejected(self):
        for key in [None,"pdl_live_apikey_fixture","live_fixture"]:
            with self.assertRaises(ValueError):fetch("prices",P,key,object())
if __name__=="__main__":unittest.main()
