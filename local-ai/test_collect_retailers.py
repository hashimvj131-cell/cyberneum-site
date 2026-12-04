import unittest
from datetime import datetime, timezone, timedelta
from urllib.error import HTTPError
from collect_retailers import Page, discover, extract_products, collect, price_halalas

NOW=datetime(2026,12,4,9,tzinfo=timezone.utc)
HOSTS={"example.com"}
SOURCE={"merchant":"Fixture","urls":["https://example.com/offers"],"mode":"catalogue"}
PERMISSION={"allow_collection":True,"authorization_ref":"fixture only","region":"Eastern Province"}
HTML='''<a href="/weekly-offers">weekly</a><a href="/flyer.pdf">flyer</a><a href="https://other.example/offers">other</a>
<script type="application/ld+json">{"@type":"Product","name":"Test milk 1 L","sku":"sample","offers":{"@type":"Offer","priceCurrency":"SAR","price":"5.25","url":"/product/milk","availability":"https://schema.org/InStock"}}</script>'''
class Tests(unittest.TestCase):
    def test_price(self):
        self.assertEqual(price_halalas("5.25"),525)
        for x in ["-1","NaN","1.001","0","Infinity","5,25",None]:
            self.assertIsNone(price_halalas(x))
    def test_extract(self):
        page=Page(); page.feed(HTML)
        rows=extract_products(page.docs,"Fixture",SOURCE["urls"][0],HOSTS,"Eastern Province",NOW.isoformat())
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["price_halalas"],525)
        self.assertEqual(rows[0]["status"],"candidate")
    def test_links(self):
        page=Page(); page.feed(HTML)
        self.assertEqual(discover(page,SOURCE["urls"][0],HOSTS),["https://example.com/flyer.pdf","https://example.com/weekly-offers"])
    def test_permission(self):
        def denied(*a): self.fail("must not request")
        self.assertEqual(collect(SOURCE,HOSTS,{}, {},None,NOW,denied,denied)["status"],"permission_pending")
    def test_collection(self):
        result=collect(SOURCE,HOSTS,PERMISSION,{},None,NOW,lambda *a:HTML,lambda *a:0,lambda *a:None)
        self.assertEqual(result["status"],"price_candidates")
        self.assertEqual(len(result["candidates"]),1)
        self.assertEqual(len(result["pages"]),2)
    def test_backoff(self):
        def rate(*a): raise HTTPError("https://example.com/offers",429,"rate",None,None)
        r=collect(SOURCE,HOSTS,PERMISSION,{},None,NOW,rate,lambda *a:0,lambda *a:None)
        self.assertEqual(r["pages"][0]["code"],429)
        self.assertIn("retry_after",r)
        def denied(*a): self.fail("must respect cooldown")
        self.assertEqual(collect(SOURCE,HOSTS,PERMISSION,{},r,NOW+timedelta(hours=6),denied,denied)["status"],"backoff")
    def test_wrong_currency(self):
        page=Page(); page.feed(HTML.replace('"SAR"','"USD"'))
        self.assertEqual(extract_products(page.docs,"Fixture",SOURCE["urls"][0],HOSTS,"Eastern",NOW.isoformat()),[])
    def test_out_of_stock(self):
        page=Page(); page.feed(HTML.replace('InStock','OutOfStock'))
        self.assertEqual(extract_products(page.docs,"Fixture",SOURCE["urls"][0],HOSTS,"Eastern",NOW.isoformat()),[])
if __name__=="__main__": unittest.main()
