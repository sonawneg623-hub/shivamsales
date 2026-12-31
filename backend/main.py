import os
from datetime import datetime
from fastapi import FastAPI, Depends, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from supabase import create_client

sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"])
ADMIN = os.environ["ADMIN_EMAIL"].lower()

def admin(authorization: str = Header("")):
    try:
        user = sb.auth.get_user(authorization.removeprefix("Bearer ")).user
        assert user.email.lower() == ADMIN
    except Exception:
        raise HTTPException(401, "कृपया पुन्हा लॉगिन करा")

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=[os.environ["FRONTEND_URL"]], allow_methods=["*"], allow_headers=["*"])
api = {"dependencies": [Depends(admin)]}

class Item(BaseModel):
    name: str = Field(min_length=1)
    category: str
    subcategory: str = ""
    bundle_length: float = Field(0, ge=0)
    bundle_price: float = Field(0, ge=0)
    alt_price: float = Field(0, ge=0)
    parent_id: int | None = None
    unit: str
    price: float = Field(ge=0)
    active: bool = True
    size: str = ""
    length: str = ""
    hsn: str = ""
    company: str = ""
    grade: str = ""
    hp: str = ""
    stage: str = ""
    gst: float = Field(0, ge=0, le=40)
class Customer(BaseModel):
    name: str = Field(min_length=1)
    mobile: str = ""
    village: str = ""
class Line(BaseModel):
    item_id: int
    mode: str = ""
    rate: float | None = Field(None, gt=0)
    qty: float = Field(gt=0)
class Bill(BaseModel):
    customer_id: int
    paid: float = Field(ge=0)
    items: list[Line] = Field(min_length=1)
    discount: float = Field(0, ge=0)
    percent: bool = False
class Payment(BaseModel):
    customer_id: int
    amount: float = Field(gt=0)

@app.get("/health")
def health(): return {"ok": True}

@app.get("/items", **api)
def items(): return sb.table("items").select("*").eq("active", True).order("category").order("name").execute().data
@app.post("/items", **api)
def add_item(x: Item): return sb.table("items").insert(x.model_dump()).execute().data
@app.put("/items/{id}", **api)
def edit_item(id: int, x: Item): return sb.table("items").update(x.model_dump(exclude=None if "parent_id" in x.model_fields_set else {"parent_id"})).eq("id", id).execute().data

@app.get("/customers", **api)
def customers(): return sb.table("customer_balances").select("*").eq("active", True).order("name").execute().data
@app.post("/customers", **api)
def add_customer(x: Customer): return sb.table("customers").insert(x.model_dump()).execute().data

@app.get("/bills", **api)
def recent(): return sb.table("bills").select("*, customers(*), bill_items(*)").order("id", desc=True).limit(50).execute().data

@app.post("/bills", **api)
def add_bill(x: Bill):
    try:
        bid = sb.rpc("create_bill", {"p_customer": x.customer_id, "p_paid": x.paid, "p_discount": x.discount, "p_percent": x.percent,
                     "p_items": [l.model_dump() for l in x.items]}).execute().data
    except Exception as e:
        m = getattr(e, "message", "") or ""
        if m.startswith("STOCK:"):
            raise HTTPException(400, m[6:] + " उपलब्ध नाही (साठा अपुरा)")
        raise HTTPException(400, "बिल तयार झाले नाही. रक्कम व साहित्य तपासा")
    return get_bill(bid)
@app.get("/bills/{id}", **api)
def get_bill(id: int): return sb.table("bills").select("*, customers(*), bill_items(*)").eq("id", id).single().execute().data
@app.get("/customers/{id}/bills", **api)
def history(id: int): return sb.table("bills").select("*").eq("customer_id", id).order("id", desc=True).execute().data
@app.post("/payments", **api)
def pay(x: Payment):
    balance = float(sb.table("customer_balances").select("balance").eq("id", x.customer_id).single().execute().data["balance"])
    if x.amount > balance + 0.001:
        raise HTTPException(400, "उधारीपेक्षा जास्त रक्कम जमा करता येणार नाही")
    return sb.table("payments").insert(x.model_dump()).execute().data

@app.put("/customers/{id}", **api)
def edit_customer(id: int, x: Customer): return sb.table("customers").update(x.model_dump(exclude_unset=True)).eq("id", id).execute().data

@app.delete("/customers/{id}", **api)
def delete_customer(id: int):
    c = sb.table("customer_balances").select("balance").eq("id", id).single().execute().data
    if float(c["balance"]) != 0:
        raise HTTPException(400, "बाकी शून्य नसल्यामुळे ग्राहक काढता येत नाही")
    return sb.table("customers").update({"active": False}).eq("id", id).execute().data

@app.delete("/items/{id}", **api)
def delete_item(id: int): return sb.table("items").update({"active": False}).eq("id", id).execute().data

@app.get("/items/{id}/ledger", **api)
def ledger(id: int):
    return {"sales": sb.table("bill_items").select("*, bills(created_at, customers(name))").eq("item_id", id).execute().data,
            "entries": sb.table("stock_entries").select("*").eq("item_id", id).execute().data}

class Stock(BaseModel):
    qty: float

@app.post("/items/{id}/stock", **api)
def stock(id: int, x: Stock):
    try:
        sb.rpc("add_stock", {"p_item": id, "p_qty": x.qty}).execute()
    except Exception:
        raise HTTPException(400, "साठा बदलता आला नाही")
    return {"ok": True}

def fetch_all(query):
    rows = []
    while True:
        page = query().range(len(rows), len(rows) + 999).execute().data
        rows += page
        if len(page) < 1000:
            return rows

@app.get("/customers/{id}/payments", **api)
def payment_history(id: int):
    return sb.table("payments").select("*").eq("customer_id", id).order("id", desc=True).execute().data

@app.get("/analytics", **api)
def analytics(start: datetime, end: datetime):
    def between(table, columns):
        return fetch_all(lambda: sb.table(table).select(columns).gte("created_at", start.isoformat())
                         .lt("created_at", end.isoformat()).order("id", desc=True))
    return {"bills": between("bills", "*, customers(name)"), "payments": between("payments", "*")}

class Confirm(BaseModel):
    password: str = Field(min_length=1)

@app.post("/bills/{id}/delete", **api)
def remove_bill(id: int, x: Confirm):
    try:
        # a separate client, so signing in never changes the service client's access
        create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_KEY"]).auth.sign_in_with_password(
            {"email": ADMIN, "password": x.password})
    except Exception:
        raise HTTPException(403, "पासवर्ड चुकीचा आहे")
    try:
        sb.rpc("delete_bill", {"p_bill": id}).execute()
    except Exception:
        raise HTTPException(400, "बिल काढता आले नाही")
    return {"ok": True}
