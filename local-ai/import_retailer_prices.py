"""Stage merchant-authorized CSV price observations; never fetch or publish by itself."""
import argparse, csv, json, os, tempfile
from datetime import datetime, timezone
from pathlib import Path
from decimal import Decimal, InvalidOperation
from urllib.parse import urlsplit
from stage_offers import validate, text_field, timestamp

ROOT=Path(__file__).resolve().parent
FIELDS=("merchant","title","pack_size","category","region","channel","conditions","price_sar","previous_price_sar","source_url","verified_at","expires_at","approved_by","authorization_ref")
def halalas(v):
    try:
        n=Decimal(v)
        if not n.is_finite() or n<=0 or n>100000 or n*100!=(n*100).to_integral_value():
            raise ValueError("price must be positive SAR with at most two decimals")
        return int(n*100)
    except (InvalidOperation, TypeError):
        raise ValueError("invalid SAR price")
def normalize(rows,registry,now):
    known={x["merchant"]:set(x["domains"]) for x in registry["retailers"]}
    result=[]; seen=set()
    for i,r in enumerate(rows,2):
        try:
            if len(result)>=10000: raise ValueError("too many rows")
            merchant=text_field(r,"merchant",100)
            if merchant not in known: raise ValueError("unknown retailer")
            text_field(r,"authorization_ref",200)
            extras={k:text_field(r,k,n) for k,n in (("pack_size",80),("category",80),("region",100),("channel",20),("conditions",300))}
            if extras["channel"] not in ("online","in_store","both"): raise ValueError("invalid channel")
            price=halalas(r.get("price_sar"))
            previous=halalas(r["previous_price_sar"]) if r.get("previous_price_sar","").strip() else None
            if previous is not None and previous<=price: raise ValueError("previous price must exceed offer price")
            row=dict(r,status="approved",is_sample=False,currency="SAR",price_halalas=price)
            out=validate(row,known[merchant],now)
            # Cap online price freshness at 24h even if a longer promotion is advertised.
            if extras["channel"]=="online" and (now-timestamp(out["verified_at"])).total_seconds()>86400:
                raise ValueError("online observation older than 24 hours")
            key=(merchant,out["title"].casefold(),extras["pack_size"].casefold(),extras["region"].casefold(),extras["channel"],extras["conditions"].casefold())
            if key in seen: raise ValueError("duplicate retailer/product/region/channel/conditions")
            seen.add(key)
            out.update(extras,previous_price_halalas=previous)
            result.append(out)
        except (ValueError,TypeError,KeyError,AttributeError) as e:
            raise ValueError(f"CSV row {i}: {e}") from e
    return {"schema_version":1,"offers":result}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv_file",type=Path); a=p.parse_args()
    registry=json.loads((ROOT.parent/"plus"/"retailers.json").read_text(encoding="utf-8"))
    with a.csv_file.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        if not set(FIELDS).issubset(reader.fieldnames or []): raise ValueError("missing CSV fields")
        payload=normalize(reader,registry,datetime.now(timezone.utc))
    work=Path(os.environ.get("CYBERNEUM_WORKDIR",str(ROOT/"runtime"))).resolve()
    work.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=work,mode="w",encoding="utf-8",delete=False) as f:
        json.dump(payload,f,ensure_ascii=False,indent=2); tmp=Path(f.name)
    tmp.replace(work/"retailer_offers.review.json")
    print("Staged",len(payload["offers"]),"offers for review. No automatic publication.")
if __name__=="__main__": main()
