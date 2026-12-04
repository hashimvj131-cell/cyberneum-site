"""Poll official catalogue entry points and stage authorized price candidates, never publish.
No browser impersonation, login, CAPTCHA bypass, undocumented private API or OCR guessing.
"""
import argparse, hashlib, json, os, re, tempfile, time
from datetime import datetime, timezone, timedelta
from decimal import Decimal, InvalidOperation
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit, urljoin
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.robotparser import RobotFileParser

ROOT=Path(__file__).resolve().parent
AGENT="CyberneumOfferMonitor/1.0"
MAX=4*1024*1024
def stamp(): return datetime.now(timezone.utc).isoformat()
def read(path,default):
    return json.loads(path.read_text(encoding="utf-8-sig")) if path.is_file() else default
def write(path,value):
    with tempfile.NamedTemporaryFile(dir=path.parent,mode="w",encoding="utf-8",delete=False) as f:
        json.dump(value,f,ensure_ascii=False,indent=2); tmp=Path(f.name)
    tmp.replace(path)
def allowed(url,hosts):
    try:
        p=urlsplit(url)
        return p.scheme=="https" and p.hostname in hosts and not p.username and not p.password and p.port in (None,443)
    except (ValueError,TypeError): return False
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kw): return None
def fetch(url,hosts,limit=MAX):
    if not allowed(url,hosts): raise ValueError("URL outside retailer allowlist")
    req=Request(url,headers={"User-Agent":AGENT,"Accept":"text/html,application/json,text/plain;q=0.9","Accept-Encoding":"identity"})
    with build_opener(NoRedirect()).open(req,timeout=20) as resp:
        kind=resp.headers.get_content_type()
        if kind not in ("text/html","application/xhtml+xml","text/plain","application/json","application/ld+json"): raise ValueError("unsupported media type "+kind)
        data=resp.read(limit+1)
        if len(data)>limit: raise ValueError("response exceeds size cap")
        return data.decode(resp.headers.get_content_charset() or "utf-8",errors="replace")
def robot_check(url,hosts,cache):
    p=urlsplit(url); base=p.scheme+"://"+p.netloc
    if base not in cache:
        rp=RobotFileParser(); rp.set_url(base+"/robots.txt")
        try: rp.parse(fetch(base+"/robots.txt",hosts,262144).splitlines())
        except HTTPError as e:
            if e.code==404: rp.parse([])
            else: raise
        cache[base]=rp
    rp=cache[base]
    if not rp.can_fetch(AGENT,url): raise PermissionError("robots.txt disallows collection")
    return max(2,rp.crawl_delay(AGENT) or rp.crawl_delay("*") or 0)
class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.links=[]; self.docs=[]; self.capture=False; self.buf=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="a" and a.get("href"): self.links.append(a["href"])
        if tag=="script" and a.get("type","").lower()=="application/ld+json": self.capture=True; self.buf=[]
    def handle_data(self,data):
        if self.capture: self.buf.append(data)
    def handle_endtag(self,tag):
        if tag=="script" and self.capture:
            self.capture=False
            try: self.docs.append(json.loads("".join(self.buf)))
            except (ValueError,TypeError): pass
def walk(x):
    if isinstance(x,dict):
        yield x
        for v in x.values(): yield from walk(v)
    elif isinstance(x,list):
        for v in x: yield from walk(v)
def has_type(x,t):
    v=x.get("@type"); return v==t or isinstance(v,list) and t in v
def price_halalas(v):
    try:
        d=Decimal(str(v))
        return int(d*100) if d.is_finite() and 0<d<=100000 and d*100==(d*100).to_integral_value() else None
    except (InvalidOperation,ValueError): return None
def extract_products(docs,merchant,page_url,hosts,region,observed):
    rows=[]; seen=set()
    for x in walk(docs):
        if not has_type(x,"Product") or not isinstance(x.get("name"),str) or not x["name"].strip(): continue
        raw=x.get("offers",[])
        for o in raw if isinstance(raw,list) else [raw]:
            if not isinstance(o,dict) or not has_type(o,"Offer") or o.get("priceCurrency")!="SAR": continue
            price=price_halalas(o.get("price"))
            if price is None: continue
            url=urljoin(page_url,str(o.get("url") or x.get("url") or page_url))
            if not allowed(url,hosts): continue
            availability=str(o.get("availability",""))
            if availability.rsplit("/",1)[-1] in ("OutOfStock","SoldOut","Discontinued"): continue
            key=(x["name"],url,price,region)
            if key in seen: continue
            seen.add(key)
            rows.append({"merchant":merchant,"title":x["name"].strip()[:160],"price_halalas":price,"currency":"SAR","source_url":url,"observed_page":page_url,"observed_at":observed,"region":region,"channel":"online","availability":availability,"advertised_valid_until":o.get("priceValidUntil"),"gtin":str(x.get("gtin") or x.get("gtin13") or x.get("gtin14") or "")[:32],"sku":str(x.get("sku") or "")[:80],"status":"candidate","is_sample":False})
    return rows
def discover(page,base,hosts):
    links=set()
    for href in page.links:
        url=urljoin(base,href).split("#")[0]
        if allowed(url,hosts) and url!=base and re.search(r"offer|promotion|brochure|leaflet|flyer|deal|catalog|\.pdf|عروض",urlsplit(url).path,re.I):
            links.add(url)
    return sorted(links)[:100]
def collect(source,hosts,permission,robots,previous,now,fetch_fn=fetch,robots_fn=robot_check,sleep=time.sleep):
    merchant=source["merchant"]; result={"merchant":merchant,"checked_at":now.isoformat(),"pages":[],"candidates":[],"flyer_links":[]}
    if not isinstance(permission,dict) or permission.get("allow_collection") is not True or not permission.get("authorization_ref"):
        result.update(status="permission_pending",reason="Collection authorization or terms review not recorded; official links remain available")
        return result
    region=permission.get("region")
    if not isinstance(region,str) or not region.strip(): region="Unspecified — not comparable"
    urls=list(dict.fromkeys(source["urls"]))[:5]
    if previous and previous.get("retry_after"):
        try:
            if datetime.fromisoformat(previous["retry_after"])>now:
                result.update(status="backoff",retry_after=previous["retry_after"]); return result
        except (ValueError,TypeError): pass
    seen=set()
    for url in urls:
        page_status={"url":url}
        try:
            delay=robots_fn(url,hosts,robots); sleep(delay)
            html=fetch_fn(url,hosts); p=Page(); p.feed(html)
            links=discover(p,url,hosts); result["flyer_links"].extend(links)
            # Bounded same-host catalogue discovery; PDFs are recorded, not downloaded.
            for child in links:
                if len(urls)>=5: break
                if child not in urls and not urlsplit(child).path.lower().endswith(".pdf"):
                    urls.append(child)
            rows=extract_products(p.docs,merchant,url,hosts,region,now.isoformat())
            for row in rows:
                k=(row["source_url"],row["title"],row["price_halalas"],row["region"])
                if k not in seen: result["candidates"].append(row); seen.add(k)
            page_status.update(status="checked",sha256=hashlib.sha256(html.encode()).hexdigest(),structured_prices=len(rows),catalogue_links=len(links))
        except HTTPError as e:
            page_status.update(status="http_error",code=e.code)
            if e.code in (401,403,429,503):
                result["retry_after"]=(now+timedelta(hours=24)).isoformat()
                result["pages"].append(page_status); break
        except Exception as e: page_status.update(status="blocked_or_unavailable",reason=str(e)[:200])
        result["pages"].append(page_status)
    result["flyer_links"]=sorted(set(result["flyer_links"]))[:100]
    result["status"]="price_candidates" if result["candidates"] else "catalogue_links_only" if result["flyer_links"] else "no_structured_data_or_blocked"
    return result
def main():
    a=argparse.ArgumentParser(); a.add_argument("--merchant",action="append"); args=a.parse_args()
    work=Path(os.environ.get("CYBERNEUM_WORKDIR",str(ROOT/"runtime"))).resolve(); work.mkdir(parents=True,exist_ok=True)
    lock=work/"retailer_collection.lock"; fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY); os.close(fd)
    try:
        registry=read(ROOT.parent/"plus"/"retailers.json",{})
        cfg=read(ROOT/"retailer_sources.json",{})
        permissions=read(work/"retailer_permissions.json",{})
        hosts={x["merchant"]:set(x["domains"]) for x in registry["retailers"]}
        previous=read(work/"retailer_collection.json",{}); previous={x["merchant"]:x for x in previous.get("sources",[])}
        now=datetime.now(timezone.utc); robots={}; results=[]
        for s in cfg["sources"]:
            if args.merchant and s["merchant"] not in args.merchant: continue
            result=collect(s,hosts[s["merchant"]],permissions.get(s["merchant"]),robots,previous.get(s["merchant"]),now)
            results.append(result); print(s["merchant"],result["status"],len(result["candidates"]),flush=True)
        # Never combine older candidates with fresh observations or assert promotion validity.
        report={"schema_version":1,"checked_at":now.isoformat(),"sources":results,"publish":False}
        write(work/"retailer_collection.json",report)
        write(work/"retailer_candidates.json",{"schema_version":1,"checked_at":now.isoformat(),"offers":[o for s in results for o in s["candidates"]]})
        print("Candidate collection complete. Public offers.json unchanged.")
    finally: lock.unlink(missing_ok=True)
if __name__=="__main__": main()
