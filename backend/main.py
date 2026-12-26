import os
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
    unit: str
    price: float = Field(ge=0)
    active: bool = True
class Customer(BaseModel):
    name: str = Field(min_length=1)
    mobile: str = ""
    village: str = ""
class Line(BaseModel):
    item_id: int
    qty: float = Field(gt=0)
class Bill(BaseModel):
    customer_id: int
    paid: float = Field(ge=0)
    items: list[Line] = Field(min_length=1)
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
def edit_item(id: int, x: Item): return sb.table("items").update(x.model_dump()).eq("id", id).execute().data

@app.get("/customers", **api)
def customers(): return sb.table("customer_balances").select("*").order("name").execute().data
@app.post("/customers", **api)
def add_customer(x: Customer): return sb.table("customers").insert(x.model_dump()).execute().data

@app.post("/bills", **api)
def add_bill(x: Bill):
    try:
        bid = sb.rpc("create_bill", {"p_customer": x.customer_id, "p_paid": x.paid,
                     "p_items": [l.model_dump() for l in x.items]}).execute().data
    except Exception:
        raise HTTPException(400, "बिल तयार झाले नाही. रक्कम व साहित्य तपासा")
    return get_bill(bid)
@app.get("/bills/{id}", **api)
def get_bill(id: int): return sb.table("bills").select("*, customers(*), bill_items(*)").eq("id", id).single().execute().data
@app.get("/customers/{id}/bills", **api)
def history(id: int): return sb.table("bills").select("*").eq("customer_id", id).order("id", desc=True).execute().data
@app.post("/payments", **api)
def pay(x: Payment): return sb.table("payments").insert(x.model_dump()).execute().data
