"""Local, review-only price history and drop evaluation. No network or notifications."""
import argparse, hashlib, json, os, sqlite3, tempfile, unicodedata
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from import_retailer_prices import canonical_gtin
from stage_offers import timestamp, text_field

ROOT=Path(__file__).resolve().parent
SCHEMA="""
CREATE TABLE IF NOT EXISTS observations (
 merchant TEXT NOT NULL, gtin TEXT NOT NULL, pack TEXT NOT NULL, region TEXT NOT NULL,
 channel TEXT NOT NULL CHECK(channel IN ('online','in_store')),
 observed TEXT NOT NULL, expires TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0),
 title TEXT NOT NULL, source TEXT NOT NULL,
 PRIMARY KEY(merchant,gtin,pack,region,channel,observed)
);
CREATE TABLE IF NOT EXISTS conflicts (
 merchant TEXT NOT NULL, gtin TEXT NOT NULL, pack TEXT NOT NULL, region TEXT NOT NULL,
 channel TEXT NOT NULL, observed TEXT NOT NULL,
 PRIMARY KEY(merchant,gtin,pack,region,channel,observed)
);
"""
def norm(v): return " ".join(unicodedata.normalize("NFKC",v).strip().lower().split())
def utc(v): return v.astimezone(timezone.utc).isoformat(timespec="microseconds")
def open_db(path):
    db=sqlite3.connect(path,timeout=30)
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript(SCHEMA)
    return db
def eligible(row,registry,now):
    if not isinstance(row,dict) or row.get("status")!="approved" or row.get("is_sample") is not False or row.get("comparison_eligible") is not True or row.get("currency")!="SAR":
        return []
    try:
        merchant=text_field(row,"merchant",100); title=text_field(row,"title",160)
        gtin=canonical_gtin(row.get("gtin"));pack=norm(text_field(row,"pack_size",80));region=norm(text_field(row,"region",100))
        if not pack or not region or norm(text_field(row,"conditions",300))!="none":return []
        channel=row.get("channel");price=row.get("price_halalas")
        if channel not in ("online","in_store","both") or type(price) is not int or not 0<price<=10000000:return []
        source=text_field(row,"source_url",2000);u=urlsplit(source)
        if u.scheme!="https" or u.hostname not in registry.get(merchant,set()) or u.username or u.password or u.port not in (None,443):return []
        observed=timestamp(row.get("verified_at"));expires=timestamp(row.get("expires_at"))
        if not observed<=now<expires or now-observed>timedelta(hours=72 if channel=="in_store" else 24):return []
        channels=("online","in_store") if channel=="both" else (channel,)
        return [(merchant,gtin,pack,region,c,utc(observed),utc(expires),price,title,source) for c in channels]
    except (ValueError,TypeError,KeyError,AttributeError):return []
def ingest(db,rows,registry,now):
    if not isinstance(rows,list) or len(rows)>10000:raise ValueError("Expected at most 10000 offer rows")
    groups=defaultdict(list);rejected=0
    for row in rows:
        accepted=eligible(row,registry,now)
        if not accepted:rejected+=1
        for x in accepted:groups[x[:5]].append(x)
    # Exclude a merchant/product/channel when simultaneously eligible prices conflict.
    # Persist a same-timestamp conflict tombstone so repeated imports cannot revive it.
    inserted=0;conflicted=0
    with db:
        for identity,records in groups.items():
            prices={x[7] for x in records}
            if len(prices)>1:
                conflicted+=1
                for x in records:
                    db.execute("INSERT OR IGNORE INTO conflicts VALUES(?,?,?,?,?,?)",x[:6])
                    db.execute("DELETE FROM observations WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed=?",x[:6])
                continue
            for x in records:
                if db.execute("SELECT 1 FROM conflicts WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed=?",x[:6]).fetchone():continue
                old=db.execute("SELECT price FROM observations WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed=?",x[:6]).fetchone()
                if old and old[0]!=x[7]:
                    db.execute("INSERT OR IGNORE INTO conflicts VALUES(?,?,?,?,?,?)",x[:6])
                    db.execute("DELETE FROM observations WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed=?",x[:6]);conflicted+=1;continue
                inserted+=db.execute("INSERT OR IGNORE INTO observations VALUES(?,?,?,?,?,?,?,?,?,?)",x).rowcount
    return {"inserted":inserted,"rejected_rows":rejected,"conflicts":conflicted}
def drops(db,rows,registry,now,min_drop=100,min_bps=500,lookback_days=30):
    if type(min_drop) is not int or min_drop<1 or type(min_bps) is not int or not 1<=min_bps<=10000 or not 1<=lookback_days<=365:raise ValueError("Invalid thresholds")
    groups=defaultdict(list)
    for row in rows:
        for x in eligible(row,registry,now):groups[x[:5]].append(x)
    events=[]
    for key,records in groups.items():
        if len({x[7] for x in records})!=1:continue
        x=max(records,key=lambda r:r[5])
        if db.execute("SELECT 1 FROM conflicts WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed=?",x[:6]).fetchone():continue
        # A prior strictly earlier independently observed price, not an advertised 'was' price.
        prior=db.execute("""SELECT observed,price FROM observations
          WHERE merchant=? AND gtin=? AND pack=? AND region=? AND channel=? AND observed<? AND observed>=?
          ORDER BY observed DESC LIMIT 1""",(*key,x[5],utc(timestamp(x[5])-timedelta(days=lookback_days)))).fetchone()
        if not prior:continue
        amount=prior[1]-x[7]
        if amount<min_drop or amount*10000<prior[1]*min_bps:continue
        eid=hashlib.sha256(json.dumps([*key,prior[0],x[5],prior[1],x[7]],ensure_ascii=False).encode()).hexdigest()
        events.append({"id":eid,"merchant":x[0],"gtin":x[1],"pack_size":x[2],"region":x[3],"channel":x[4],"title":x[8],"previous_observed_at":prior[0],"previous_price_halalas":prior[1],"verified_at":x[5],"expires_at":x[6],"price_halalas":x[7],"drop_halalas":amount,"drop_bps":amount*10000//prior[1],"source_url":x[9]})
    return sorted(events,key=lambda x:(-x["drop_bps"],x["id"]))
def write(path,data):
    with tempfile.NamedTemporaryFile(dir=path.parent,mode="w",encoding="utf-8",delete=False) as f:
        json.dump(data,f,ensure_ascii=False,indent=2);tmp=Path(f.name)
    tmp.replace(path)
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("--feed",type=Path,default=ROOT.parent/"plus"/"offers.json");p.add_argument("--min-drop-halalas",type=int,default=100);p.add_argument("--min-drop-bps",type=int,default=500);a=p.parse_args()
    # Validate thresholds before mutating history.
    if a.min_drop_halalas<1 or not 1<=a.min_drop_bps<=10000:raise ValueError("Invalid thresholds")
    data=json.loads(a.feed.read_text(encoding="utf-8"));rows=data.get("offers")
    if data.get("schema_version")!=1 or not isinstance(rows,list) or len(rows)>10000:raise ValueError("Invalid offer feed")
    registry={x["merchant"]:set(x["domains"]) for x in json.loads((ROOT.parent/"plus"/"retailers.json").read_text(encoding="utf-8"))["retailers"]}
    work=Path(os.environ.get("CYBERNEUM_WORKDIR",str(ROOT/"runtime"))).resolve();work.mkdir(parents=True,exist_ok=True)
    now=datetime.now(timezone.utc)
    db=open_db(work/"retailer_history.sqlite3")
    try:
        result=ingest(db,rows,registry,now);events=drops(db,rows,registry,now,a.min_drop_halalas,a.min_drop_bps)
        report={"schema_version":1,"evaluated_at":utc(now),"source":"approved observations","notifications_sent":False,"stats":result,"history_count":db.execute("SELECT COUNT(*) FROM observations").fetchone()[0],"events":events}
        write(work/"price_drop_review.json",report)
        print(json.dumps({"stats":result,"history_count":report["history_count"],"price_drop_candidates":len(events),"notifications_sent":False}))
    finally:db.close()
if __name__=="__main__":main()
