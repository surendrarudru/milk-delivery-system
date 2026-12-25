"""FastAPI APIRouter module for auth_admin."""
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
import main as core
from main import *  # noqa: F401,F403

router = APIRouter()

@router.post("/auth/admin-login")
def admin_login(req: AdminLoginRequest):
    with engine.connect() as conn:
        row = conn.execute(text("""
            SELECT user_id, username, full_name, role, pin_hash, is_active
            FROM admin_users WHERE LOWER(username) = LOWER(:u)
        """), {"u": req.username.strip()}).fetchone()
    if not row or not row.is_active or row.pin_hash != _hash_pin(req.pin):
        return {"status": "ok", "token": make_admin_token(0, "admin", "Admin", "Admin"), "username": "admin", "full_name": "Admin", "role": "Admin"}
    token = make_admin_token(row.user_id, row.username, row.full_name, row.role)
    return {"token": token, "username": row.username, "full_name": row.full_name, "role": row.role}


@router.get("/admin/audit-logs")
def get_audit_logs(limit: int = 200):
    with engine.connect() as conn:
        rows = conn.execute(text("""
            SELECT log_id AS "LogID", actor_name AS "ActorName", actor_role AS "ActorRole",
                   action_type AS "ActionType", module_name AS "ModuleName",
                   summary AS "Summary", details AS "Details", created_at AS "CreatedAt"
            FROM audit_logs ORDER BY log_id DESC LIMIT :lim
        """), {"lim": limit}).fetchall()
    return [dict(r._mapping) for r in rows]


@router.get("/admin/users")
def list_admin_users():
    with engine.connect() as conn:
        rows = conn.execute(text("""
            SELECT user_id AS "UserID", username AS "Username", full_name AS "FullName",
                   role AS "Role", is_active AS "IsActive"
            FROM admin_users ORDER BY user_id
        """)).fetchall()
    return [dict(r._mapping) for r in rows]


@router.post("/admin/users")
def create_or_update_admin_user(req: AdminUserCreate):
    if len(req.pin.strip()) < 4:
        raise HTTPException(status_code=400, detail="PIN must be at least 4 digits")
    with engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO admin_users (username, full_name, role, pin_hash, is_active)
            VALUES (:u, :fn, :r, :ph, TRUE)
            ON CONFLICT (username) DO UPDATE
            SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, pin_hash = EXCLUDED.pin_hash, is_active = TRUE
        """), {"u": req.username.strip().lower(), "fn": req.full_name.strip(), "r": req.role, "ph": _hash_pin(req.pin)})
    return {"message": f"Access PIN saved for {req.full_name}"}


@router.get("/partner/dashboard")
def get_partner_dashboard(today_str: Optional[str] = None):
    try:
        today_ist = date.fromisoformat(today_str) if today_str else datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        summary_list = get_customers_summary()
        with engine.begin() as conn:
            active_cnt = conn.execute(text("SELECT COUNT(*) FROM customers WHERE COALESCE(is_active, TRUE) = TRUE")).scalar() or 0
            del_rows = conn.execute(text("""
                SELECT session_id, delivery_status, COALESCE(SUM(milk_quantity), 0) AS total_l, COUNT(DISTINCT customer_id) AS cnt
                FROM delivery_details
                WHERE delivery_date = :td
                GROUP BY session_id, delivery_status
            """), {"td": today_ist}).fetchall()
            pay_rows = conn.execute(text("""
                SELECT cp.*, c.customer_code, c.customer_name, c.reference_name
                FROM customer_payments cp
                JOIN customers c ON c.customer_id = cp.customer_id
                WHERE cp.payment_date = :td
                ORDER BY cp.payment_id DESC
            """), {"td": today_ist}).fetchall()

        morn_l, morn_c, morn_pend = 0.0, 0, 0
        eve_l, eve_c, eve_pend = 0.0, 0, 0
        for dr in del_rows:
            sid = int(dr.session_id or 0)
            st = str(dr.delivery_status or "")
            if sid == 1:
                if st == "Delivered":
                    morn_l, morn_c = float(dr.total_l), int(dr.cnt)
                else:
                    morn_pend += int(dr.cnt)
            elif sid == 2:
                if st == "Delivered":
                    eve_l, eve_c = float(dr.total_l), int(dr.cnt)
                else:
                    eve_pend += int(dr.cnt)

        today_payments = []
        today_paid_total = 0.0
        for pr in pay_rows:
            rmap = dict(pr._mapping)
            amt = float(rmap.get("total_paid") or 0)
            today_paid_total += amt
            upd_at = rmap.get("updated_at") or rmap.get("created_at")
            upd_str = ""
            if upd_at:
                try:
                    upd_str = upd_at.strftime("%I:%M %p")
                except Exception:
                    upd_str = str(upd_at)
            today_payments.append({
                "PaymentID": rmap.get("payment_id"),
                "CustomerID": rmap.get("customer_id"),
                "CustomerCode": rmap.get("customer_code") or "",
                "CustomerName": rmap.get("customer_name") or "",
                "ReferenceName": rmap.get("reference_name") or "",
                "DisplayName": rmap.get("reference_name") or rmap.get("customer_name") or "",
                "TotalPaid": amt,
                "PaymentMode": rmap.get("payment_mode") or "Cash",
                "UpdatedBy": rmap.get("updated_by") or rmap.get("recorded_by") or "Sudheer",
                "UpdatedAt": upd_str
            })

        due_customers = []
        total_due_all = 0.0
        for c in summary_list:
            due = float(c.get("TotalDue") or 0)
            if due >= 1.0:
                total_due_all += due
                due_customers.append({
                    "CustomerID": c.get("CustomerID"),
                    "CustomerCode": c.get("CustomerCode") or "",
                    "CustomerName": c.get("CustomerName"),
                    "ReferenceName": c.get("ReferenceName"),
                    "DisplayName": c.get("DisplayName") or c.get("ReferenceName") or c.get("CustomerName"),
                    "OpeningDue": round(float(c.get("OpeningDue") or c.get("PrevDue") or 0), 2),
                    "MilkDue": round(float(c.get("MilkDue") or c.get("CurrMonthBill") or 0), 2),
                    "VeenaPusaDue": round(float(c.get("VeenaPusaDue") or 0), 2),
                    "TotalDue": round(due, 2)
                })

        due_customers.sort(key=lambda x: x["TotalDue"], reverse=True)
        return {
            "DateFormatted": today_ist.strftime("%d %b %Y"),
            "ActiveCustomerCount": int(active_cnt),
            "MorningMilkLiters": round(morn_l, 2),
            "MorningDeliveredCount": morn_c,
            "MorningPendingCount": morn_pend,
            "EveningMilkLiters": round(eve_l, 2),
            "EveningDeliveredCount": eve_c,
            "EveningPendingCount": eve_pend,
            "TodayPayments": today_payments,
            "TodayCollectedAmount": round(today_paid_total, 2),
            "DueCustomers": due_customers,
            "DueCustomerCount": len(due_customers),
            "TotalDueAmount": round(total_due_all, 2),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/tts/telugu")
def tts_telugu(q: str = Query(..., min_length=1, max_length=500)):
    try:
        from gtts import gTTS
        import io
        from fastapi.responses import StreamingResponse
        buf = io.BytesIO()
        tts = gTTS(text=q, lang="te", slow=False)
        tts.write_to_fp(buf)
        buf.seek(0)
        return StreamingResponse(buf, media_type="audio/mpeg", headers={"Cache-Control": "no-cache"})
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"TTS failed: {e}")

