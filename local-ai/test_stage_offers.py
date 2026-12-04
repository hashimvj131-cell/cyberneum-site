import unittest
from datetime import datetime, timezone
from stage_offers import stage
class OfferTests(unittest.TestCase):
    def setUp(self):
        self.now=datetime(2026,12,4,tzinfo=timezone.utc)
        self.row={"status":"approved","is_sample":False,"title":"Test fixture only","merchant":"Fixture store",
                  "source_url":"https://example.com/product","approved_by":"fixture reviewer","currency":"SAR",
                  "price_halalas":500,"verified_at":"2026-12-03T00:00:00Z","expires_at":"2026-12-05T00:00:00Z"}
    def test_valid(self):
        result=stage([self.row],{"example.com"},self.now)
        self.assertEqual(result["offers"][0]["price_halalas"],500)
        self.assertNotIn("approved_by",result["offers"][0])
    def reject(self,**changes):
        with self.assertRaises(ValueError): stage([{**self.row,**changes}],{"example.com"},self.now)
    def test_sample(self): self.reject(is_sample=True)
    def test_unapproved(self): self.reject(status="pending")
    def test_currency(self): self.reject(currency="USD")
    def test_expired(self): self.reject(expires_at="2026-12-04T00:00:00Z")
    def test_stale(self): self.reject(verified_at="2026-11-30T00:00:00Z")
    def test_source(self): self.reject(source_url="https://example.com.attacker.invalid/product")
    def test_credentials(self): self.reject(source_url="https://user@example.com/product")
    def test_float(self): self.reject(price_halalas=5.1)
    def test_boolean(self): self.reject(price_halalas=True)
    def test_duplicate(self):
        with self.assertRaises(ValueError): stage([self.row,self.row],{"example.com"},self.now)
if __name__=="__main__": unittest.main()
