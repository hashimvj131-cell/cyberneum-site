import sqlite3, unittest
from datetime import datetime, timezone, timedelta
from price_history import SCHEMA, ingest, drops, eligible

NOW=datetime(2026,12,4,12,tzinfo=timezone.utc)
REG={"LuLu":{"example.test"},"Nesto":{"nesto.test"}}
def row(price=800,observed=None,**kw):
    t=observed or NOW
    return dict({"status":"approved","is_sample":False,"comparison_eligible":True,"currency":"SAR","merchant":"LuLu","gtin":"4006381333931","pack_size":"1 L","region":"Dammam","channel":"online","conditions":"none","price_halalas":price,"title":"Fixture milk","source_url":"https://example.test/product","verified_at":t.isoformat(),"expires_at":(t+timedelta(hours=24)).isoformat()},**kw)
class History(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:");self.db.executescript(SCHEMA)
    def tearDown(self):self.db.close()
    def test_duplicate(self):
        self.assertEqual(ingest(self.db,[row()],REG,NOW)["inserted"],1)
        self.assertEqual(ingest(self.db,[row()],REG,NOW)["inserted"],0)
    def test_real_drop(self):
        old=NOW-timedelta(days=2)
        ingest(self.db,[row(1000,old)],REG,old)
        ingest(self.db,[row(800)],REG,NOW)
        events=drops(self.db,[row(800)],REG,NOW)
        self.assertEqual(len(events),1);self.assertEqual(events[0]["drop_halalas"],200);self.assertEqual(events[0]["drop_bps"],2000)
        self.assertEqual(events,drops(self.db,[row(800)],REG,NOW))
    def test_no_history(self):
        ingest(self.db,[row(previous_price_halalas=1200)],REG,NOW)
        self.assertEqual(drops(self.db,[row(previous_price_halalas=1200)],REG,NOW),[])
    def test_isolation(self):
        old=NOW-timedelta(days=1)
        ingest(self.db,[row(1000,old)],REG,old)
        for changed in [row(region="Riyadh"),row(pack_size="2 L"),row(channel="in_store"),row(merchant="Nesto",source_url="https://nesto.test/product")]:
            self.assertEqual(drops(self.db,[changed],REG,NOW),[])
    def test_exclusions(self):
        for x in [row(is_sample=True),row(comparison_eligible=False),row(conditions="membership"),row(source_url="https://invalid.test"),row(800,NOW-timedelta(hours=25)),row(800,NOW+timedelta(seconds=1))]:
            self.assertEqual(eligible(x,REG,NOW),[])
    def test_conflict(self):
        ingest(self.db,[row()],REG,NOW)
        self.assertEqual(ingest(self.db,[row(900)],REG,NOW)["conflicts"],1)
        self.assertEqual(ingest(self.db,[row()],REG,NOW)["inserted"],0)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM observations").fetchone()[0],0)
    def test_concurrent_prices(self):
        self.assertEqual(ingest(self.db,[row(),row(900)],REG,NOW)["conflicts"],1)
        self.assertEqual(drops(self.db,[row(),row(900)],REG,NOW),[])
    def test_thresholds(self):
        old=NOW-timedelta(days=1);ingest(self.db,[row(1000,old)],REG,old)
        self.assertEqual(drops(self.db,[row(950)],REG,NOW),[])
        self.assertEqual(len(drops(self.db,[row(950)],REG,NOW,50,500)),1)
    def test_both_channel(self):
        self.assertEqual(len(eligible(row(channel="both"),REG,NOW)),2)
        self.assertEqual(eligible(row(800,NOW-timedelta(hours=25),channel="both"),REG,NOW),[])
if __name__=="__main__":unittest.main()
