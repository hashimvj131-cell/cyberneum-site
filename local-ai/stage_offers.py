"""Stage approved offers for Cyberneum Plus; never scrape or publish automatically."""
import argparse
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("timestamp must be ISO 8601")
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        raise ValueError("timestamp must include timezone")
    return dt.astimezone(timezone.utc)

def text_field(row, key, limit):
    value = row.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise ValueError(f"invalid {key}")
    return value.strip()

def validate(row, domains, now):
    if not isinstance(row, dict) or row.get("status") != "approved" or row.get("is_sample") is not False:
        raise ValueError("only approved, explicitly non-sample records accepted")
    title = text_field(row, "title", 160)
    merchant = text_field(row, "merchant", 100)
    source = text_field(row, "source_url", 2000)
    text_field(row, "approved_by", 100)
    if row.get("currency") != "SAR":
        raise ValueError("SAR required")
    price = row.get("price_halalas")
    if type(price) is not int or not 0 <= price <= 10000000:
        raise ValueError("invalid price in integer halalas")
    parts = urlsplit(source)
    if parts.scheme != "https" or parts.username or parts.password or parts.hostname not in domains or parts.port not in (None,443):
        raise ValueError("source must be an allowlisted HTTPS merchant URL")
    checked = timestamp(row.get("verified_at"))
    expiry = timestamp(row.get("expires_at"))
    if not checked <= now < expiry or (now-checked).total_seconds() > 72*3600:
        raise ValueError("expired, future-dated or older than 72 hours")
    # Source verification and authorization are human/partner responsibilities;
    # schema validation alone does not prove a price.
    return {"status":"approved","is_sample":False,"title":title,"merchant":merchant,"price_halalas":price,
            "source_url":source,"expires_at":expiry.isoformat(),"verified_at":checked.isoformat(),"currency":"SAR"}

def stage(rows, domains, now):
    if not isinstance(rows,list) or len(rows)>10000:
        raise ValueError("expected at most 10000 records")
    if not domains:
        raise ValueError("explicit approved domains required")
    result=[]; seen=set()
    for i,row in enumerate(rows,1):
        try:
            item=validate(row,domains,now)
        except (ValueError,TypeError) as exc:
            raise ValueError(f"record {i}: {exc}") from exc
        key=(item["merchant"].casefold(),item["title"].casefold(),item["source_url"])
        if key in seen:
            raise ValueError(f"record {i}: duplicate")
        seen.add(key); result.append(item)
    return {"schema_version":1,"offers":result}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("source",type=Path)
    p.add_argument("--domain",action="append",required=True)
    args=p.parse_args()
    root=Path(os.environ.get("CYBERNEUM_WORKDIR",str(Path(__file__).resolve().parent/"runtime"))).resolve()
    root.mkdir(parents=True,exist_ok=True)
    domains={d.lower().strip() for d in args.domain if d.strip()}
    payload=stage(json.loads(args.source.read_text(encoding="utf-8")),domains,datetime.now(timezone.utc))
    output=root/"offers.review.json"
    with tempfile.NamedTemporaryFile(dir=root,mode="w",encoding="utf-8",delete=False) as f:
        json.dump(payload,f,ensure_ascii=False,indent=2); tmp=Path(f.name)
    tmp.replace(output)
    print(f"Staged {len(payload['offers'])} records: {output}")
    print("Review and publish separately. Public offer feed unchanged.")
if __name__=="__main__":
    main()
