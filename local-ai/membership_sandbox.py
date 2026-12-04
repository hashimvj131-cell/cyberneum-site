"""Sandbox membership projection, not a deployed webhook or customer login service."""
import sqlite3, json, uuid
from datetime import datetime, timezone
from paddle_sandbox import identifier, verify_signature
PRICE="pri_01m90h3qygrxr55p2pzn7h5b41"
SCHEMA="""
CREATE TABLE IF NOT EXISTS bindings(sub TEXT PRIMARY KEY, customer TEXT NOT NULL, user_id TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, kind TEXT NOT NULL, occurred TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscriptions(sub TEXT PRIMARY KEY, customer TEXT NOT NULL, status TEXT NOT NULL, start TEXT, end TEXT, eligible INTEGER NOT NULL, observed TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payments(txn TEXT PRIMARY KEY, sub TEXT NOT NULL, customer TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS holds(adj TEXT PRIMARY KEY, txn TEXT NOT NULL, sub TEXT NOT NULL);
"""
def setup(db):
    db.executescript(SCHEMA)
def utc(v):
    if not isinstance(v,str):raise ValueError("Timestamp required")
    t=datetime.fromisoformat(v.replace("Z","+00:00"))
    if t.tzinfo is None:raise ValueError("Timezone required")
    return t.astimezone(timezone.utc).isoformat(timespec="microseconds")
def period(row,key):
    p=row.get(key)
    if not isinstance(p,dict):raise ValueError("Billing period missing")
    a,z=utc(p.get("starts_at")),utc(p.get("ends_at"))
    if a>=z:raise ValueError("Invalid period")
    return a,z
def matching_items(row):
    items=row.get("items")
    if not isinstance(items,list) or len(items)!=1 or not isinstance(items[0],dict):return False
    i=items[0];p=i.get("price")
    return isinstance(p,dict) and p.get("id")==PRICE and type(i.get("quantity")) is int and i["quantity"]==1
def bind_verified_account(db,user_id,sub,customer):
    """Trusted operator only, after independently confirming authenticated user and provider ownership.
    Never invoke using browser custom_data, email or an unverified checkout callback."""
    u=str(uuid.UUID(user_id));identifier(sub,"sub");identifier(customer,"ctm")
    with db:
        db.execute("INSERT INTO bindings(sub,customer,user_id) VALUES(?,?,?)",(sub,customer,u))
def ingest(db,raw,signature,secret,now=None):
    event=verify_signature(raw,signature,secret,now)
    eid=event["event_id"];kind=event.get("event_type");when=utc(event.get("occurred_at"));data=event["data"]
    if not isinstance(kind,str) or len(kind)>100:raise ValueError("Invalid event type")
    with db:
        if db.execute("INSERT OR IGNORE INTO events VALUES(?,?,?)",(eid,kind,when)).rowcount==0:return "duplicate"
        if kind.startswith("subscription."):
            sub=identifier(data.get("id"),"sub");customer=identifier(data.get("customer_id"),"ctm");status=data.get("status")
            if status not in ("active","trialing","past_due","paused","canceled"):raise ValueError("Unknown subscription status")
            a,z=(None,None) if data.get("current_billing_period") is None else period(data,"current_billing_period")
            eligible=int(matching_items(data) and data.get("currency_code")=="USD" and data.get("collection_mode")=="automatic")
            # Same-timestamp conflicts fail closed until a newer provider snapshot.
            prior=db.execute("SELECT customer,status,start,end,eligible,observed FROM subscriptions WHERE sub=?",(sub,)).fetchone()
            incoming=(customer,status,a,z,eligible,when)
            if prior and prior[-1]>when:return "stale"
            if prior and prior[-1]==when:
                if prior!=incoming:db.execute("UPDATE subscriptions SET eligible=0 WHERE sub=?",(sub,))
                return "same_timestamp"
            db.execute("INSERT OR REPLACE INTO subscriptions VALUES(?,?,?,?,?,?,?)",(sub,*incoming))
        elif kind=="transaction.completed":
            if data.get("subscription_id") is None:return "ignored"
            sub=identifier(data.get("subscription_id"),"sub");customer=identifier(data.get("customer_id"),"ctm");txn=identifier(data.get("id"),"txn")
            if data.get("status")!="completed" or data.get("currency_code")!="USD" or not matching_items(data):return "ineligible_payment"
            a,z=period(data,"billing_period")
            old=db.execute("SELECT sub,customer,start,end FROM payments WHERE txn=?",(txn,)).fetchone()
            if old and old!=(sub,customer,a,z):raise ValueError("Conflicting transaction")
            db.execute("INSERT OR IGNORE INTO payments VALUES(?,?,?,?,?)",(txn,sub,customer,a,z))
        elif kind in ("adjustment.created","adjustment.updated"):
            action=data.get("action")
            # Conservative manual review: never automatically lift a refund/dispute hold.
            if action in ("refund","chargeback","chargeback_warning") and data.get("status") in ("approved","pending_approval") and data.get("subscription_id") is not None:
                adj=identifier(data.get("id"),"adj");txn=identifier(data.get("transaction_id"),"txn");sub=identifier(data.get("subscription_id"),"sub")
                db.execute("INSERT OR IGNORE INTO holds VALUES(?,?,?)",(adj,txn,sub))
        else:return "ignored"
    return "recorded"
def entitlement(db,user_id,at):
    u=str(uuid.UUID(user_id));now=utc(at)
    row=db.execute("""SELECT s.sub,s.status,s.start,s.end,s.eligible,s.customer
      FROM bindings b JOIN subscriptions s ON s.sub=b.sub AND s.customer=b.customer WHERE b.user_id=?""",(u,)).fetchone()
    if not row:return {"access":False,"reason":"unbound_or_no_subscription"}
    sub,status,a,z,eligible,customer=row
    if db.execute("SELECT 1 FROM holds WHERE sub=?",(sub,)).fetchone():return {"access":False,"reason":"adjustment_review"}
    if status!="active" or not eligible or not a or not z or not a<=now<z:return {"access":False,"reason":"inactive_or_expired"}
    if not db.execute("SELECT 1 FROM payments WHERE sub=? AND customer=? AND start=? AND end=?",(sub,customer,a,z)).fetchone():return {"access":False,"reason":"awaiting_completed_payment"}
    return {"access":True,"reason":"sandbox_paid_period","valid_until":z}
