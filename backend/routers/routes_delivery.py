"""FastAPI APIRouter module for routes_delivery."""
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
import main as core
from main import *  # noqa: F401,F403

router = APIRouter()

@router.get("/routes/{session}")
def get_routes(session: str):
    session = validate_session(session)
    try:
        with engine.connect() as conn:
            res = conn.execute(text("""
                SELECT c.customer_id AS "CustomerID", c.customer_code AS "CustomerCode",
                       c.customer_name AS "CustomerName", c.reference_name AS "ReferenceName",
                       c.mobile_number AS "MobileNumber", c.default_milk_quantity AS "DefaultMilkQuantity",
                       c.milk_rate AS "MilkRate", c.venna_pusa_rate AS "VennaPusaRate",
                       cr.session_type AS "Session", cr.route_order AS "RouteOrder"
                FROM customer_routes cr
                INNER JOIN customers c ON cr.customer_id = c.customer_id
                WHERE cr.session_type = :s AND cr.is_active = TRUE AND c.is_active = TRUE
                ORDER BY cr.route_order ASC
            """), {"s": session})
            return [dict(r._mapping) for r in res.fetchall()]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/routes/{session}/reorder")
def reorder_route(session: str, request: RouteReorderRequest):
    session = validate_session(session)
    try:
        with engine.begin() as conn:
            # Validate all customer IDs exist, belong to the session, and are active
            for cid in request.customer_ids:
                cust = conn.execute(text("SELECT customer_id, is_active, morning_delivery, evening_delivery FROM customers WHERE customer_id = :cid"), {"cid": cid}).fetchone()
                if not cust:
                    raise HTTPException(status_code=404, detail=f"Customer {cid} not found")
                if not cust.is_active:
                    raise HTTPException(status_code=400, detail=f"Customer {cid} is inactive and cannot be reordered")
                # Verify the customer has a route for this session type
                route = conn.execute(text("SELECT route_id FROM customer_routes WHERE customer_id = :cid AND session_type = :s"), {"cid": cid, "s": session}).fetchone()
                if not route:
                    raise HTTPException(status_code=400, detail=f"Customer {cid} has no route for {session} session")
            # Now update the route orders
            for order, cid in enumerate(request.customer_ids, start=1):
                conn.execute(text("UPDATE customer_routes SET route_order = :o WHERE customer_id = :c AND session_type = :s"), {"o": order, "c": cid, "s": session})
        return {"message": f"{session} route updated successfully", "total_customers": len(request.customer_ids)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/delivery/boys")
def get_delivery_boys():
    try:
        with engine.connect() as conn:
            res = conn.execute(text("""
                SELECT delivery_boy_id AS "DeliveryBoyID", delivery_boy_name AS "DeliveryBoyName",
                       mobile_number AS "MobileNumber"
                FROM delivery_boys WHERE is_active = TRUE ORDER BY delivery_boy_name
            """))
            return [dict(r._mapping) for r in res.fetchall()]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/delivery/customers/{session}")
def get_delivery_customers(session: str):
    return get_routes(session)


@router.get("/delivery/session/{delivery_date}/{session}")
def get_delivery_session(delivery_date: date, session: str):
    session = validate_session(session)
    try:
        with engine.connect() as conn:
            s_row = conn.execute(text("SELECT session_id, delivery_date, session_type, session_status FROM delivery_sessions WHERE delivery_date = :d AND session_type = :s"), {"d": delivery_date, "s": session}).fetchone()
            if not s_row:
                return {"DeliverySessionID": None, "DeliveryDate": str(delivery_date), "Session": session, "DeliveryBoyID": 1, "SessionStatus": "NotStarted", "Deliveries": []}
            res = conn.execute(text("""
                SELECT detail_id AS "DeliveryDetailID", customer_id AS "CustomerID", delivery_status AS "DeliveryStatus",
                       milk_quantity AS "MilkQuantity", milk_rate AS "MilkRate",
                       (milk_quantity * milk_rate) AS "MilkAmount",
                       (venna_pusa_quantity > 0) AS "VeenaPusaDelivered",
                       venna_pusa_quantity AS "VeenaPusaQuantity", venna_pusa_rate AS "VeenaPusaRate",
                       (venna_pusa_quantity * venna_pusa_rate) AS "VeenaPusaAmount",
                       ((milk_quantity * milk_rate) + (venna_pusa_quantity * venna_pusa_rate)) AS "TotalAmount",
                       remarks AS "Notes"
                FROM delivery_details WHERE session_id = :sid ORDER BY customer_id
            """), {"sid": s_row.session_id})
            return {"DeliverySessionID": s_row.session_id, "DeliveryDate": str(s_row.delivery_date), "Session": s_row.session_type, "DeliveryBoyID": 1, "SessionStatus": s_row.session_status, "Deliveries": [dict(r._mapping) for r in res.fetchall()]}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/delivery/save")
def save_deliveries(request: DeliverySaveRequest):
    session = validate_session(request.Session)
    try:
        with engine.begin() as conn:
            custs = {r.customer_id: r for r in conn.execute(text("SELECT customer_id, milk_rate, venna_pusa_rate FROM customers")).fetchall()}
            ex = conn.execute(text("SELECT session_id, session_status FROM delivery_sessions WHERE delivery_date = :d AND session_type = :s"), {"d": request.DeliveryDate, "s": session}).fetchone()
            if ex:
                reopenable_dates = {"2026-12-23", "2026-12-24", "2026-12-25"}

                if ex.session_status == "Completed" and request.DeliveryDate.isoformat() not in reopenable_dates:
                    raise HTTPException(status_code=400, detail="This delivery session is already completed")

                if ex.session_status == "Completed" and request.DeliveryDate.isoformat() in reopenable_dates:
                    conn.execute(
                        text("UPDATE delivery_sessions SET session_status = 'Open' WHERE session_id = :sid"),
                        {"sid": ex.session_id}
                    )

                sid = ex.session_id
            else:
                sid = conn.execute(text("INSERT INTO delivery_sessions (delivery_date, session_type, session_status) VALUES (:d, :s, 'Open') RETURNING session_id"), {"d": request.DeliveryDate, "s": session}).scalar_one()

            for item in request.Deliveries:
                c = custs.get(item.CustomerID)
                m_rate = Decimal(str(c.milk_rate if c else 0))
                v_rate = Decimal(str(c.venna_pusa_rate if c else 0))
                m_qty = Decimal("0") if item.DeliveryStatus == "Undelivered" else Decimal(str(item.MilkQuantity))
                v_qty = Decimal("0") if (item.DeliveryStatus == "Undelivered" or not item.VeenaPusaDelivered) else Decimal(str(item.VennaPusaQuantity))
                old = conn.execute(text("SELECT detail_id FROM delivery_details WHERE session_id = :sid AND customer_id = :cid"), {"sid": sid, "cid": item.CustomerID}).fetchone()
                if old:
                    conn.execute(text("UPDATE delivery_details SET delivery_status=:st, milk_quantity=:mq, venna_pusa_quantity=:vq, remarks=:rm WHERE detail_id=:did"), {"st": item.DeliveryStatus, "mq": m_qty, "vq": v_qty, "rm": item.Notes, "did": old.detail_id})
                else:
                    conn.execute(text("INSERT INTO delivery_details (session_id, customer_id, delivery_date, session_type, delivery_status, milk_quantity, milk_rate, venna_pusa_quantity, venna_pusa_rate, remarks) VALUES (:sid, :cid, :dd, :s, :st, :mq, :mr, :vq, :vr, :rm)"), {"sid": sid, "cid": item.CustomerID, "dd": request.DeliveryDate, "s": session, "st": item.DeliveryStatus, "mq": m_qty, "mr": m_rate, "vq": v_qty, "vr": v_rate, "rm": item.Notes})
                _upsert_customer_bill(conn, item.CustomerID, request.DeliveryDate.year, request.DeliveryDate.month)
        return {"message": "Delivery records saved successfully", "delivery_date": str(request.DeliveryDate), "session": session}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/delivery/session/{delivery_date}/{session}/complete")
def complete_delivery_session(delivery_date: date, session: str):
    session = validate_session(session)
    try:
        with engine.begin() as conn:
            res = conn.execute(text("SELECT session_id FROM delivery_sessions WHERE delivery_date = :d AND session_type = :s"), {"d": delivery_date, "s": session}).fetchone()
            if not res:
                raise HTTPException(status_code=404, detail="Delivery session not found")
            conn.execute(text("UPDATE delivery_sessions SET session_status = 'Completed' WHERE session_id = :sid"), {"sid": res.session_id})
        return {"message": "Delivery session completed successfully", "date": str(delivery_date), "session": session}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/delivery-calendar/{year}/{month}")
def get_customer_delivery_calendar(customer_id: int, year: int, month: int):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, default_milk_quantity, morning_delivery, evening_delivery FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            _, total_days = calendar.monthrange(year, month)
            sd = date(year, month, 1)
            ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
            rows = conn.execute(text("SELECT ds.delivery_date, ds.session_type, ds.session_status, dd.detail_id, dd.delivery_status, dd.milk_quantity, (dd.milk_quantity * dd.milk_rate) AS ma, (dd.venna_pusa_quantity > 0) AS vd, dd.venna_pusa_quantity, (dd.venna_pusa_quantity * dd.venna_pusa_rate) AS va FROM delivery_sessions ds LEFT JOIN delivery_details dd ON dd.session_id = ds.session_id AND dd.customer_id = :cid WHERE ds.delivery_date >= :sd AND ds.delivery_date < :ed"), {"cid": customer_id, "sd": sd, "ed": ed}).fetchall()
            records = {}
            for r in rows:
                records.setdefault(r.delivery_date.isoformat(), {})[r.session_type] = {"DeliveryDetailID": r.detail_id, "SessionStatus": r.session_status, "DeliveryStatus": r.delivery_status, "MilkQuantity": r.milk_quantity, "MilkAmount": r.ma, "VeenaPusaDelivered": r.vd, "VeenaPusaQuantity": r.venna_pusa_quantity, "VeenaPusaAmount": r.va, "TotalAmount": (r.ma or 0) + (r.va or 0)}
            sched = (["Morning"] if cust.morning_delivery else []) + (["Evening"] if cust.evening_delivery else [])
            def_qty = Decimal(str(cust.default_milk_quantity or 0))
            today = date.today()
            days = []
            for d in range(1, total_days + 1):
                cur = date(year, month, d)
                key = cur.isoformat()
                dr = records.get(key, {})
                if cur > today or not sched:
                    color = "Grey"
                else:
                    sr = [dr.get(s) for s in sched]
                    if any(x is None or x.get("DeliveryDetailID") is None or x.get("DeliveryStatus") == "Undelivered" for x in sr):
                        color = "Red"
                    elif any(Decimal(str(x.get("MilkQuantity") or 0)) != def_qty for x in sr):
                        color = "Yellow"
                    else:
                        color = "Green"
                days.append({"Date": key, "Color": color, "Morning": dr.get("Morning"), "Evening": dr.get("Evening")})
            return {"CustomerID": customer_id, "Year": year, "Month": month, "DefaultMilkQuantity": def_qty, "ScheduledSessions": sched, "TotalDays": total_days, "Days": days}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/delivery-history/{delivery_date}")
def get_customer_delivery_history(customer_id: int, delivery_date: date):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_name, default_milk_quantity FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            rows = conn.execute(text("""
                SELECT ds.session_id AS "DeliverySessionID", ds.session_type AS "Session", ds.session_status AS "SessionStatus",
                       dd.detail_id AS "DeliveryDetailID", dd.delivery_status AS "DeliveryStatus",
                       dd.milk_quantity AS "MilkQuantity", dd.milk_rate AS "MilkRate",
                       (dd.milk_quantity * dd.milk_rate) AS "MilkAmount",
                       (dd.venna_pusa_quantity > 0) AS "VeenaPusaDelivered",
                       dd.venna_pusa_quantity AS "VeenaPusaQuantity", dd.venna_pusa_rate AS "VeenaPusaRate",
                       (dd.venna_pusa_quantity * dd.venna_pusa_rate) AS "VeenaPusaAmount",
                       ((dd.milk_quantity * dd.milk_rate) + (dd.venna_pusa_quantity * dd.venna_pusa_rate)) AS "TotalAmount",
                       dd.remarks AS "Notes"
                FROM delivery_sessions ds LEFT JOIN delivery_details dd ON dd.session_id = ds.session_id AND dd.customer_id = :cid
                WHERE ds.delivery_date = :dd ORDER BY CASE WHEN ds.session_type = 'Morning' THEN 1 ELSE 2 END
            """), {"cid": customer_id, "dd": delivery_date}).fetchall()
            return {"CustomerID": customer_id, "CustomerName": cust.customer_name, "DeliveryDate": delivery_date.isoformat(), "DefaultMilkQuantity": cust.default_milk_quantity, "Sessions": [dict(r._mapping) for r in rows]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/customers/{customer_id}/delivery-month-bulk")
def save_customer_month_bulk(customer_id: int, req: MonthGridBulkRequest):
    session = validate_session(req.Session)
    try:
        with engine.begin() as conn:
            cust = conn.execute(text("SELECT milk_rate, venna_pusa_rate FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            mr, vr = Decimal(str(cust.milk_rate or 0)), Decimal(str(cust.venna_pusa_rate or 0))
            for item in req.Days:
                s_row = conn.execute(text("SELECT session_id FROM delivery_sessions WHERE delivery_date = :d AND session_type = :s"), {"d": item.DeliveryDate, "s": session}).fetchone()
                sid = s_row.session_id if s_row else conn.execute(text("INSERT INTO delivery_sessions (delivery_date, session_type, session_status) VALUES (:d, :s, 'Open') RETURNING session_id"), {"d": item.DeliveryDate, "s": session}).scalar_one()
                q = Decimal(str(item.MilkQuantity or 0))
                st = "Delivered" if q > 0 else "Undelivered"
                old = conn.execute(text("SELECT detail_id FROM delivery_details WHERE session_id = :sid AND customer_id = :cid"), {"sid": sid, "cid": customer_id}).fetchone()
                if old:
                    conn.execute(text("UPDATE delivery_details SET delivery_status=:st, milk_quantity=:mq WHERE detail_id=:did"), {"st": st, "mq": q, "did": old.detail_id})
                else:
                    conn.execute(text("INSERT INTO delivery_details (session_id, customer_id, delivery_date, session_type, delivery_status, milk_quantity, milk_rate, venna_pusa_quantity, venna_pusa_rate, remarks) VALUES (:sid, :cid, :dd, :s, :st, :mq, :mr, 0, :vr, '')"), {"sid": sid, "cid": customer_id, "dd": item.DeliveryDate, "s": session, "st": st, "mq": q, "mr": mr, "vr": vr})
            for ym in {(item.DeliveryDate.year, item.DeliveryDate.month) for item in req.Days}:
                _upsert_customer_bill(conn, customer_id, ym[0], ym[1])
        return {"message": f"Saved {len(req.Days)} days for {session} & synced Payments/Ledger!", "count": len(req.Days)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/delivery/manual-entry")
def add_manual_delivery_entry(req: ManualDeliveryEntry):
    session = validate_session(req.Session)
    try:
        with engine.begin() as conn:
            cust = conn.execute(text("SELECT milk_rate, venna_pusa_rate FROM customers WHERE customer_id = :cid"), {"cid": req.CustomerID}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            sess_row = conn.execute(text("SELECT session_id FROM delivery_sessions WHERE delivery_date = :d AND session_type = :s"), {"d": req.DeliveryDate, "s": session}).fetchone()
            if sess_row:
                sid = sess_row.session_id
            else:
                sid = conn.execute(text("INSERT INTO delivery_sessions (delivery_date, session_type, session_status) VALUES (:d, :s, 'Open') RETURNING session_id"), {"d": req.DeliveryDate, "s": session}).scalar_one()

            m_qty = Decimal("0") if req.DeliveryStatus == "Undelivered" else Decimal(str(req.MilkQuantity))
            v_qty = Decimal("0") if (req.DeliveryStatus == "Undelivered" or not req.VeenaPusaDelivered) else Decimal(str(req.VeenaPusaQuantity))
            old = conn.execute(text("SELECT detail_id FROM delivery_details WHERE session_id = :sid AND customer_id = :cid"), {"sid": sid, "cid": req.CustomerID}).fetchone()
            if old:
                conn.execute(text("UPDATE delivery_details SET delivery_status=:st, milk_quantity=:mq, venna_pusa_quantity=:vq, remarks=:rm WHERE detail_id=:did"), {"st": req.DeliveryStatus, "mq": m_qty, "vq": v_qty, "rm": req.Notes, "did": old.detail_id})
            else:
                conn.execute(text("INSERT INTO delivery_details (session_id, customer_id, delivery_date, session_type, delivery_status, milk_quantity, milk_rate, venna_pusa_quantity, venna_pusa_rate, remarks) VALUES (:sid, :cid, :dd, :s, :st, :mq, :mr, :vq, :vr, :rm)"), {"sid": sid, "cid": req.CustomerID, "dd": req.DeliveryDate, "s": session, "st": req.DeliveryStatus, "mq": m_qty, "mr": Decimal(str(cust.milk_rate or 0)), "vq": v_qty, "vr": Decimal(str(cust.venna_pusa_rate or 0)), "rm": req.Notes})
            _upsert_customer_bill(conn, req.CustomerID, req.DeliveryDate.year, req.DeliveryDate.month)
        return {"message": "Manual delivery entry saved & synced!"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/delivery/correction/{detail_id}")
def correct_delivery_record(detail_id: int, request: DeliveryCorrectionRequest):
    try:
        with engine.begin() as conn:
            old = conn.execute(text("SELECT detail_id, customer_id, delivery_date FROM delivery_details WHERE detail_id = :did"), {"did": detail_id}).fetchone()
            if not old:
                raise HTTPException(status_code=404, detail="Delivery record not found")
            m_qty = Decimal("0") if request.DeliveryStatus == "Undelivered" else Decimal(str(request.MilkQuantity))
            v_qty = Decimal("0") if (request.DeliveryStatus == "Undelivered" or not request.VeenaPusaDelivered) else Decimal(str(request.VeenaPusaQuantity))
            conn.execute(text("UPDATE delivery_details SET delivery_status=:st, milk_quantity=:mq, venna_pusa_quantity=:vq, remarks=:rm WHERE detail_id=:did"), {"st": request.DeliveryStatus, "mq": m_qty, "vq": v_qty, "rm": request.Notes, "did": detail_id})
            _upsert_customer_bill(conn, old.customer_id, old.delivery_date.year, old.delivery_date.month)
            return {"message": "Delivery record corrected & synced successfully", "DeliveryDetailID": detail_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/routes/{session_type}/auto-alert")
async def start_auto_alert(session_type: str, payload: dict):
    return {"status": "desktop_only"}


@router.post("/delivery/session/notify-undelivered")
async def notify_undelivered_deliveries(payload: dict):
    return {"status": "desktop_only"}

