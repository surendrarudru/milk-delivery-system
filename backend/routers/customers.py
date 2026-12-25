"""FastAPI APIRouter module for customers."""
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
import main as core
from main import *  # noqa: F401,F403

router = APIRouter()

@router.get("/customers")
def get_customers():
    try:
        with engine.connect() as conn:
            res = conn.execute(text("""
                SELECT customer_id AS "CustomerID", customer_code AS "CustomerCode",
                       customer_name AS "CustomerName", reference_name AS "ReferenceName",
                       mobile_number AS "MobileNumber", address AS "Address",
                       milk_rate AS "MilkRate", venna_pusa_rate AS "VennaPusaRate",
                       morning_delivery AS "MorningDelivery", evening_delivery AS "EveningDelivery",
                       whatsapp_available AS "WhatsAppAvailable",
                       default_milk_quantity AS "DefaultMilkQuantity", is_active AS "IsActive"
                FROM customers ORDER BY customer_id
            """))
            return [dict(r._mapping) for r in res.fetchall()]
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int):
    try:
        with engine.connect() as conn:
            row = conn.execute(text("""
                SELECT customer_id AS "CustomerID", customer_code AS "CustomerCode",
                       customer_name AS "CustomerName", reference_name AS "ReferenceName",
                       mobile_number AS "MobileNumber", address AS "Address",
                       milk_rate AS "MilkRate", venna_pusa_rate AS "VennaPusaRate",
                       morning_delivery AS "MorningDelivery", evening_delivery AS "EveningDelivery",
                       whatsapp_available AS "WhatsAppAvailable",
                       default_milk_quantity AS "DefaultMilkQuantity", is_active AS "IsActive"
                FROM customers WHERE customer_id = :cid
            """), {"cid": customer_id}).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Customer not found")
            return dict(row._mapping)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/customers")
def add_customer(customer: CustomerCreate):
    try:
        data = customer.model_dump()
        with engine.begin() as conn:
            cid = conn.execute(text("""
                INSERT INTO customers (
                    customer_code, customer_name, reference_name, mobile_number, address,
                    milk_rate, venna_pusa_rate, morning_delivery, evening_delivery,
                    whatsapp_available, default_milk_quantity, is_active
                ) VALUES (
                    :CustomerCode, :CustomerName, :ReferenceName, :MobileNumber, :Address,
                    :MilkRate, :VennaPusaRate, :MorningDelivery, :EveningDelivery,
                    :WhatsAppAvailable, :DefaultMilkQuantity, :IsActive
                ) RETURNING customer_id
            """), data).scalar_one()

            # Calculate next route order per session to avoid duplicates
            if data["MorningDelivery"] and data["IsActive"]:
                nxt_ord = conn.execute(text("SELECT COALESCE(MAX(route_order), 0) + 1 FROM customer_routes WHERE session_type = 'Morning'"), ).scalar_one()
                nxt_rid = conn.execute(text("SELECT COALESCE(MAX(route_id), 0) + 1 FROM customer_routes")).scalar_one()
                conn.execute(text("INSERT INTO customer_routes (route_id, customer_id, session_type, route_order, is_active) VALUES (:rid, :cid, 'Morning', :ro, TRUE)"), {"rid": nxt_rid, "cid": cid, "ro": nxt_ord})
            if data["EveningDelivery"] and data["IsActive"]:
                nxt_ord = conn.execute(text("SELECT COALESCE(MAX(route_order), 0) + 1 FROM customer_routes WHERE session_type = 'Evening'"), ).scalar_one()
                nxt_rid = conn.execute(text("SELECT COALESCE(MAX(route_id), 0) + 1 FROM customer_routes")).scalar_one()
                conn.execute(text("INSERT INTO customer_routes (route_id, customer_id, session_type, route_order, is_active) VALUES (:rid, :cid, 'Evening', :ro, TRUE)"), {"rid": nxt_rid, "cid": cid, "ro": nxt_ord})
        return {"message": "Customer added successfully", "CustomerID": cid}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/customers/{customer_id}")
def update_customer(customer_id: int, customer: CustomerUpdate):
    try:
        data = customer.model_dump(exclude_unset=True)
        if not data:
            raise HTTPException(status_code=400, detail="No fields provided for update")
        col_map = {
            "CustomerName": "customer_name", "ReferenceName": "reference_name",
            "MobileNumber": "mobile_number", "Address": "address",
            "MilkRate": "milk_rate", "VennaPusaRate": "venna_pusa_rate",
            "MorningDelivery": "morning_delivery", "EveningDelivery": "evening_delivery",
            "WhatsAppAvailable": "whatsapp_available", "DefaultMilkQuantity": "default_milk_quantity",
            "IsActive": "is_active"
        }
        with engine.begin() as conn:
            if not conn.execute(text("SELECT 1 FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone():
                raise HTTPException(status_code=404, detail="Customer not found")
            set_sql = ", ".join(f"{col_map[k]} = :{k}" for k in data if k in col_map)
            data["cid"] = customer_id
            conn.execute(text(f"UPDATE customers SET {set_sql} WHERE customer_id = :cid"), data)
            upd = conn.execute(text("SELECT morning_delivery, evening_delivery, is_active FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            for sess, enabled in [("Morning", upd.morning_delivery), ("Evening", upd.evening_delivery)]:
                route = conn.execute(text("SELECT route_id FROM customer_routes WHERE customer_id = :cid AND session_type = :s"), {"cid": customer_id, "s": sess}).fetchone()
                active_flag = bool(enabled) and bool(upd.is_active)
                if route:
                    conn.execute(text("UPDATE customer_routes SET is_active = :a WHERE customer_id = :cid AND session_type = :s"), {"a": active_flag, "cid": customer_id, "s": sess})
                elif active_flag:
                    nxt_id = conn.execute(text("SELECT COALESCE(MAX(route_id), 0) + 1 FROM customer_routes")).scalar_one()
                    nxt_ord = conn.execute(text("SELECT COALESCE(MAX(route_order), 0) + 1 FROM customer_routes WHERE session_type = :s"), {"s": sess}).scalar_one()
                    conn.execute(text("INSERT INTO customer_routes (route_id, customer_id, session_type, route_order, is_active) VALUES (:rid, :cid, :s, :ro, TRUE)"), {"rid": nxt_id, "cid": customer_id, "s": sess, "ro": nxt_ord})
        return {"message": "Customer updated successfully", "CustomerID": customer_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/customers/{customer_id}")
def delete_customer(customer_id: int):
    try:
        with engine.begin() as conn:
            cust = conn.execute(text("SELECT is_active FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            if cust.is_active:
                raise HTTPException(status_code=400, detail="Active customers cannot be deleted")
            for tbl in ["delivery_details", "monthly_bills", "customer_payments", "ledger_entries"]:
                if conn.execute(text(f"SELECT 1 FROM {tbl} WHERE customer_id = :cid LIMIT 1"), {"cid": customer_id}).fetchone():
                    raise HTTPException(status_code=400, detail=f"Customer has records in {tbl}. Cannot permanently delete.")
            conn.execute(text("DELETE FROM customer_routes WHERE customer_id = :cid"), {"cid": customer_id})
            conn.execute(text("DELETE FROM customers WHERE customer_id = :cid"), {"cid": customer_id})
        return {"message": "Customer permanently deleted", "CustomerID": customer_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/payments")
def get_customer_payments(customer_id: int):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_name FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            rows = conn.execute(text("SELECT payment_id AS \"PaymentID\", payment_date AS \"PaymentDate\", payment_mode AS \"PaymentMode\", total_paid AS \"TotalAmount\", notes AS \"Notes\" FROM customer_payments WHERE customer_id = :cid ORDER BY payment_date DESC, payment_id DESC"), {"cid": customer_id}).fetchall()
            plist = [{**dict(r._mapping), "Allocations": []} for r in rows]
            return {"CustomerID": cust.customer_id, "CustomerName": cust.customer_name, "TotalPayments": len(plist), "Payments": plist}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

