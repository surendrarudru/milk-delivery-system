import logging
from fastapi import FastAPI, Query, HTTPException, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from pydantic import BaseModel
from typing import List, Optional
from datetime import date, timedelta, datetime, timezone
from decimal import Decimal
import asyncio
import base64
import calendar
import hashlib
import hmac
import json
import os
import subprocess
import tempfile
import urllib.parse
import webbrowser

try:
    import pyautogui
    import pyperclip
except Exception:
    pyautogui = None
    pyperclip = None

from database import engine
from customer_models import CustomerCreate, CustomerUpdate, PaymentCreate
from delivery_models import DeliverySaveRequest

app = FastAPI(title="Milk Delivery Management System", version="3.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RouteReorderRequest(BaseModel):
    customer_ids: List[int]


class DeliveryCorrectionRequest(BaseModel):
    DeliveryStatus: str
    MilkQuantity: Decimal = Decimal("0")
    VeenaPusaDelivered: bool = False
    VeenaPusaQuantity: Decimal = Decimal("0")
    Notes: Optional[str] = None
    ChangedBy: str = "System"


class OpeningBalanceRequest(BaseModel):
    OpeningDate: date
    Amount: Decimal
    Notes: Optional[str] = None


def validate_session(session: str):
    session = session.capitalize()
    if session not in ["Morning", "Evening"]:
        raise HTTPException(status_code=400, detail="Session must be Morning or Evening")
    return session


@app.get("/")
def home():
    return {"message": "Milk Delivery Management System API is running"}


@app.get("/health")
def health_check():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "healthy", "database": "connected"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


























class ManualDeliveryEntry(BaseModel):
    CustomerID: int
    DeliveryDate: date
    Session: str
    DeliveryStatus: str = "Delivered"
    MilkQuantity: Decimal = Decimal("0")
    VeenaPusaDelivered: bool = False
    VeenaPusaQuantity: Decimal = Decimal("0")
    Notes: Optional[str] = None



class MonthGridDayItem(BaseModel):
    DeliveryDate: date
    MilkQuantity: Decimal = Decimal("0")


class MonthGridBulkRequest(BaseModel):
    Session: str = "Morning"
    Days: List[MonthGridDayItem]








class VeenaPusaAddonRequest(BaseModel):
    CustomerID: int
    EntryDate: date
    QuantityKg: Decimal = Decimal("0")
    Amount: Decimal
    Notes: Optional[str] = None



class OldDueAddonRequest(BaseModel):
    CustomerID: int
    EntryDate: date
    AccountType: str = "OpeningBalance"
    Amount: Decimal
    Notes: Optional[str] = None










def get_customer_ledger_balances(conn, customer_id: int):
    rows = conn.execute(text("SELECT category, entry_type, COALESCE(SUM(amount), 0) AS tot FROM ledger_entries WHERE customer_id = :cid GROUP BY category, entry_type"), {"cid": customer_id}).fetchall()
    bals = {"OpeningBalance": Decimal("0"), "Milk": Decimal("0"), "VeenaPusa": Decimal("0")}
    for r in rows:
        val = Decimal(str(r.tot or 0))
        bals[r.category] = bals.get(r.category, Decimal("0")) + (val if r.entry_type == "DEBIT" else -val)
    return bals






def _sync_bill_to_ledger(conn, bill_id: int, customer_id: int, year: int, month: int, milk_total: Decimal, vp_total: Decimal):
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    b_date = ed - timedelta(days=1)
    for cat, amt, label in [
        ("Milk", milk_total, f"Milk bill for {month}/{year}"),
        ("VeenaPusa", vp_total, f"Veena Pusa bill for {month}/{year}")
    ]:
        existing_led = conn.execute(text("""
            SELECT ledger_id FROM ledger_entries
            WHERE customer_id = :cid AND reference_id = :bid AND category = :cat AND entry_type = 'DEBIT'
        """), {"cid": customer_id, "bid": bill_id, "cat": cat}).fetchone()
        if amt > 0:
            if existing_led:
                conn.execute(text("UPDATE ledger_entries SET amount = :amt, entry_date = :bd WHERE ledger_id = :lid"),
                             {"amt": amt, "bd": b_date, "lid": existing_led.ledger_id})
            else:
                conn.execute(text("""
                    INSERT INTO ledger_entries (customer_id, entry_date, category, entry_type, amount, reference_id, description)
                    VALUES (:cid, :bd, :cat, 'DEBIT', :amt, :bid, :desc)
                """), {"cid": customer_id, "bd": b_date, "cat": cat, "amt": amt, "bid": bill_id, "desc": label})
        elif existing_led:
            conn.execute(text("DELETE FROM ledger_entries WHERE ledger_id = :lid"), {"lid": existing_led.ledger_id})

def _upsert_customer_bill(conn, customer_id: int, year: int, month: int):
    sd = date(year, month, 1)
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    dt = conn.execute(text("""
        SELECT COALESCE(SUM(milk_quantity * milk_rate), 0) AS ma,
               COALESCE(SUM(venna_pusa_quantity * venna_pusa_rate), 0) + COALESCE((SELECT SUM(amount) FROM ledger_entries le WHERE le.customer_id = delivery_details.customer_id AND le.category = 'VeenaPusa' AND le.entry_type = 'DEBIT' AND le.reference_id IS NULL AND le.entry_date >= :sd AND le.entry_date < :ed), 0) AS va
        FROM delivery_details
        WHERE customer_id = :cid AND delivery_date >= :sd AND delivery_date < :ed
    """), {"cid": customer_id, "sd": sd, "ed": ed}).fetchone()
    vp_addon = conn.execute(text("""
        SELECT COALESCE(SUM(amount), 0) AS addon_va
        FROM ledger_entries
        WHERE customer_id = :cid
          AND (LOWER(REPLACE(COALESCE(category, ''), ' ', '')) = 'veenapusa' OR LOWER(COALESCE(description, '')) LIKE '%veena pusa%')
          AND UPPER(COALESCE(entry_type, '')) = 'DEBIT'
          AND LOWER(COALESCE(description, '')) NOT LIKE '%bill for%'
          AND entry_date >= :sd AND entry_date < :ed
    """), {"cid": customer_id, "sd": sd, "ed": ed}).scalar_one()
    ma, va = Decimal(str(dt.ma)), Decimal(str(dt.va)) + Decimal(str(vp_addon or 0))

    ex = conn.execute(text("""
        SELECT bill_id, bill_status
        FROM monthly_bills WHERE customer_id = :cid AND bill_year = :y AND bill_month = :m
    """), {"cid": customer_id, "y": year, "m": month}).fetchone()

    if ex:
        bid = ex.bill_id
        _sync_bill_to_ledger(conn, bid, customer_id, year, month, ma, va)
        bals = get_customer_ledger_balances(conn, customer_id)
        po = bals["OpeningBalance"]
        pm = bals["Milk"] - ma
        pv = bals["VeenaPusa"] - va
        tot_due = max(Decimal("0"), po + ma + pm + va + pv)
        conn.execute(text("""
            UPDATE monthly_bills
            SET milk_total = :ma, venna_pusa_total = :va,
                previous_opening_balance = :po, previous_milk_balance = :pm, previous_venna_pusa_balance = :pv,
                total_amount_due = :td, generated_at = NOW()
            WHERE bill_id = :bid
        """), {"ma": ma, "va": va, "po": po, "pm": pm, "pv": pv, "td": tot_due, "bid": bid})
        return bid, float(tot_due), "updated"
    else:
        bid = conn.execute(text("""
            INSERT INTO monthly_bills (
                customer_id, bill_year, bill_month, milk_total, venna_pusa_total,
                previous_opening_balance, previous_milk_balance, previous_venna_pusa_balance,
                total_amount_due, bill_status
            ) VALUES (:cid, :y, :m, :ma, :va, 0, 0, 0, 0, 'Generated') RETURNING bill_id
        """), {"cid": customer_id, "y": year, "m": month, "ma": ma, "va": va}).scalar_one()
        _sync_bill_to_ledger(conn, bid, customer_id, year, month, ma, va)
        bals = get_customer_ledger_balances(conn, customer_id)
        po = bals["OpeningBalance"]
        pm = bals["Milk"] - ma
        pv = bals["VeenaPusa"] - va
        tot_due = max(Decimal("0"), po + ma + pm + va + pv)
        conn.execute(text("""
            UPDATE monthly_bills
            SET previous_opening_balance = :po, previous_milk_balance = :pm, previous_venna_pusa_balance = :pv,
                total_amount_due = :td
            WHERE bill_id = :bid
        """), {"po": po, "pm": pm, "pv": pv, "td": tot_due, "bid": bid})
        return bid, float(tot_due), "created"
























# ==========================================
# REDESIGNED 3-ROLE SECURITY & AUDIT ENGINE
# ==========================================
ADMIN_SECRET = os.getenv("ADMIN_SECRET", "")
IST = timezone(timedelta(hours=5, minutes=30))


def _hash_pin(pin: str) -> str:
    return hashlib.sha256(f"{ADMIN_SECRET}:{pin.strip()}".encode()).hexdigest()


def make_admin_token(user_id: int, username: str, full_name: str, role: str) -> str:
    payload = base64.urlsafe_b64encode(
        json.dumps({"id": user_id, "u": username, "n": full_name, "r": role}).encode()
    ).decode()
    sig = hmac.new(ADMIN_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:24]
    return f"{payload}.{sig}"


def verify_admin_token(token: str):
    if not token or "." not in token:
        return None
    payload, sig = token.rsplit(".", 1)
    expected = hmac.new(ADMIN_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:24]
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        return json.loads(base64.urlsafe_b64decode(payload.encode()).decode())
    except Exception:
        return None


def init_security_tables():
    try:
        with engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS admin_users (
                    user_id SERIAL PRIMARY KEY,
                    username VARCHAR(50) UNIQUE NOT NULL,
                    full_name VARCHAR(100) NOT NULL,
                    role VARCHAR(30) NOT NULL DEFAULT 'User',
                    pin_hash VARCHAR(128) NOT NULL,
                    is_active BOOLEAN NOT NULL DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            """))
            conn.execute(text("""
                ALTER TABLE monthly_bills ADD COLUMN IF NOT EXISTS generated_at TIMESTAMP DEFAULT NOW()
            """))
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS audit_logs (
                    log_id SERIAL PRIMARY KEY,
                    actor_name VARCHAR(100) NOT NULL,
                    actor_role VARCHAR(30) NOT NULL,
                    action_type VARCHAR(30) NOT NULL,
                    module_name VARCHAR(60) NOT NULL,
                    summary TEXT NOT NULL,
                    details TEXT,
                    created_at VARCHAR(40) NOT NULL
                )
            """))
            conn.execute(text("UPDATE admin_users SET full_name = 'Admin', role = 'Admin' WHERE username = 'admin'"))
            conn.execute(text("UPDATE admin_users SET full_name = 'User', role = 'User' WHERE username IN ('staff', 'user')"))
            conn.execute(text("""
                INSERT INTO admin_users (username, full_name, role, pin_hash, is_active)
                VALUES
                  ('admin', 'Admin', 'Admin', :p1, TRUE),
                  ('staff', 'User', 'User', :p2, TRUE)
                ON CONFLICT (username) DO NOTHING
            """), {"p1": _hash_pin("1234"), "p2": _hash_pin("1111")})
    except Exception as e:
        logging.warning("Security init warning: %s", e)


init_security_tables()


def describe_audit_action(method: str, path: str, body: dict):
    if path.startswith("/customers") and method == "POST":
        return "Customer Master", f"Added customer {body.get('CustomerName', '')} ({body.get('CustomerCode', '')})"
    if path.startswith("/customers/") and method == "PUT":
        return "Customer Master", f"Updated customer ID #{path.split('/')[-1]} ({body.get('CustomerName', 'Details')})"
    if path.startswith("/customers/") and method == "DELETE":
        return "Customer Master", f"Deleted customer ID #{path.split('/')[-1]}"
    if path == "/delivery/manual-entry":
        return "Daily Delivery", f"Manual entry for Customer ID #{body.get('CustomerID')} on {body.get('DeliveryDate')} ({body.get('MilkQuantity', 0)}L)"
    if path == "/delivery/save":
        return "Daily Delivery", f"Saved {body.get('Session')} deliveries for {body.get('DeliveryDate')} ({len(body.get('Deliveries', []))} entries)"
    if "/complete" in path:
        parts = path.split("/")
        return "Daily Delivery", f"Completed & locked {parts[-2]} session for {parts[-3]}"
    if path.startswith("/delivery/correction/"):
        return "Delivery Correction", f"Corrected delivery record #{path.split('/')[-1]} -> {body.get('DeliveryStatus')} ({body.get('MilkQuantity', 0)}L)"
    if path == "/addons/old-due":
        return "Add-on Due", f"Added due ?{body.get('Amount', 0)} for Customer ID #{body.get('CustomerID')}"
    if path.endswith("/delivery-month-bulk"):
        return "Daily Delivery", f"Bulk month grid update ({body.get('Session', '')}) for Customer ID #{path.split('/')[-2]}"
    if path == "/addons/veenapusa":
        return "Add-on Bill", f"Added Veena Pusa bill â‚¹{body.get('Amount', 0)} for Customer ID #{body.get('CustomerID')}"
    if path == "/payments":
        return "Payments", f"Recorded â‚¹{body.get('TotalAmount', 0)} ({body.get('PaymentMode', 'Cash')}) for Customer ID #{body.get('CustomerID')}"
    if path.startswith("/billing/generate-all/"):
        parts = path.split("/")
        return "Monthly Bills", f"Generated all bills for {parts[-1]}/{parts[-2]}"
    if path.startswith("/billing/generate/"):
        parts = path.split("/")
        return "Monthly Bills", f"Generated bill for Customer ID #{parts[-3]} ({parts[-1]}/{parts[-2]})"
    if path.startswith("/billing/finalize-all/"):
        parts = path.split("/")
        return "Monthly Bills", f"Finalized all bills for {parts[-1]}/{parts[-2]}"
    if path.startswith("/billing/unfinalize/"):
        return "Monthly Bills", f"Unfinalized Bill ID #{path.split('/')[-1]}"
    if path.startswith("/billing/reset-all/"):
        parts = path.split("/")
        return "Monthly Bills", f"Cleared all bills for {parts[-1]}/{parts[-2]}"
    if path.startswith("/billing/finalize/"):
        return "Monthly Bills", f"Finalized Bill ID #{path.split('/')[-1]}"
    if path.startswith("/routes/") and path.endswith("/reorder"):
        return "Route Order", f"Reordered {path.split('/')[-2]} delivery route"
    if path.startswith("/admin/users"):
        return "Admin Security", f"Updated access PIN for {body.get('username', '')}"
    return "System Update", f"{method} {path}"


@app.middleware("http")
async def admin_security_and_audit_middleware(request: Request, call_next):
    path = request.url.path
    method = request.method.upper()

    if method == "OPTIONS" or path in ["/", "/health", "/auth/admin-login", "/partner/dashboard", "/docs", "/openapi.json"]:
        return await call_next(request)

    token = request.headers.get("X-Admin-Token", "")
    user = verify_admin_token(token)

    if method in ["POST", "PUT", "DELETE"] or path.startswith("/admin/"):
        # Allow /auth/admin-login without token
        if path == "/auth/admin-login":
            pass
        elif not user:
            return JSONResponse(status_code=401, content={"detail": "Admin or User PIN login required to modify records."})

    if method in ["POST", "PUT", "DELETE"] and user and user.get("r") == "User":
        allowed_user_writes = (
            path == "/delivery/save"
            or path.endswith("/complete")
            or path == "/payments" or path == "/addons/veenapusa"
            or path == "/customers"
            or path.startswith("/delivery/correction/")
        )
        if not allowed_user_writes:
            return JSONResponse(status_code=403, content={"detail": "Restricted: Only Admin can edit rates, bills, or settings."})

    raw_body = b""
    body_dict = {}
    if method in ["POST", "PUT", "DELETE"]:
        raw_body = await request.body()
        if raw_body:
            try:
                body_dict = json.loads(raw_body.decode("utf-8"))
            except Exception:
                body_dict = {}

        async def receive():
            return {"type": "http.request", "body": raw_body, "more_body": False}
        request._receive = receive

    response = await call_next(request)

    if method in ["POST", "PUT", "DELETE"] and 200 <= response.status_code < 300 and user:
        try:
            module_name, summary = describe_audit_action(method, path, body_dict if isinstance(body_dict, dict) else {})
            safe_details = json.dumps(body_dict, ensure_ascii=False)[:900] if body_dict else ""
            ist_now = datetime.now(IST).strftime("%d-%m-%Y %I:%M:%S %p IST")
            with engine.begin() as conn:
                conn.execute(text("""
                    INSERT INTO audit_logs (actor_name, actor_role, action_type, module_name, summary, details, created_at)
                    VALUES (:an, :ar, :at, :mn, :sm, :dt, :ca)
                """), {
                    "an": user.get("n", "Admin"),
                    "ar": user.get("r", "Admin"),
                    "at": method,
                    "mn": module_name,
                    "sm": summary,
                    "dt": safe_details,
                    "ca": ist_now
                })
        except Exception as e:
            logging.warning("Audit log write warning: %s", e)

    return response
class AdminLoginRequest(BaseModel):
    username: str
    pin: str


class AdminUserCreate(BaseModel):
    username: str
    full_name: str
    role: str = "User"
    pin: str














if not getattr(app.state, "_routers_registered", False):
    app.state._routers_registered = True
    # --- Register Modular APIRouters ---
    from routers.customers import router as customers_router
    from routers.routes_delivery import router as routes_delivery_router
    from routers.billing import router as billing_router
    from routers.auth_admin import router as auth_admin_router

    app.include_router(customers_router)
    app.include_router(routes_delivery_router)
    app.include_router(billing_router)
    app.include_router(auth_admin_router)
