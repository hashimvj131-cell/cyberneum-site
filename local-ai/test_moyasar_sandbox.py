import unittest
from moyasar_sandbox import verify_payment,fetch_sandbox
PID="12345678-1234-4234-8234-123456789abc"
OID="12345678-1234-4234-8234-123456789abd"
ROW={"id":PID,"status":"paid","amount":1000,"currency":"SAR","refunded":0,"metadata":{"cyberneum_order_id":OID}}
class Sandbox(unittest.TestCase):
    def test_valid(self):
        self.assertTrue(verify_payment(ROW,PID,OID)["verified"])
        self.assertFalse(verify_payment(ROW,PID,OID)["entitlement_activated"])
    def test_reject(self):
        for changes in [{"id":OID},{"status":"authorized"},{"status":"failed"},{"amount":999},{"amount":1000.0},{"currency":"USD"},{"refunded":1},{"refunded":None},{"metadata":{}},{"metadata":{"cyberneum_order_id":PID}}]:
            with self.subTest(changes=changes):
                with self.assertRaises(ValueError):verify_payment({**ROW,**changes},PID,OID)
    def test_live_key_rejected_before_network(self):
        for key in [None,"sk_live_example","pk_test_example","sk_test_"]:
            with self.assertRaises(ValueError):fetch_sandbox(PID,key,object())
    def test_invalid_id(self):
        with self.assertRaises(ValueError):fetch_sandbox("../payments","sk_test_example",object())
if __name__=="__main__":unittest.main()
