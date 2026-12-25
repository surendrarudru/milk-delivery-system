"""FastAPI APIRouter module for billing."""
from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
import main as core
from main import *  # noqa: F401,F403

router = APIRouter()

@router.get("/billing/calendar/{year}/{month}")
def get_monthly_billing_calendar(year: int, month: int):
    _, total_days = calendar.monthrange(year, month)
    sd = date(year, month, 1)
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    try:
        with engine.connect() as conn:
            rows = conn.execute(text("SELECT ds.delivery_date, ds.session_type, ds.session_status, COUNT(dd.detail_id) AS cnt FROM delivery_sessions ds LEFT JOIN delivery_details dd ON dd.session_id = ds.session_id WHERE ds.delivery_date >= :sd AND ds.delivery_date < :ed GROUP BY ds.delivery_date, ds.session_type, ds.session_status"), {"sd": sd, "ed": ed}).fetchall()
        lookup = {(r.delivery_date, r.session_type): {"Status": "Complete" if r.session_status == "Completed" else "Pending", "SavedCount": r.cnt} for r in rows}
        days = [{"Date": date(year, month, d).isoformat(), "Morning": lookup.get((date(year, month, d), "Morning"), {"Status": "Missing", "SavedCount": 0}), "Evening": lookup.get((date(year, month, d), "Evening"), {"Status": "Missing", "SavedCount": 0})} for d in range(1, total_days + 1)]
        return {"Year": year, "Month": month, "TotalDays": total_days, "Days": days}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/customers/{customer_id}/opening-balance")
def add_customer_opening_balance(customer_id: int, request: OpeningBalanceRequest):
    if request.Amount < 0:
        raise HTTPException(status_code=400, detail="Opening balance cannot be negative")
    try:
        with engine.begin() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_name FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            if conn.execute(text("SELECT ledger_id FROM ledger_entries WHERE customer_id = :cid AND category = 'OpeningBalance' AND entry_type = 'DEBIT'"), {"cid": customer_id}).fetchone():
                raise HTTPException(status_code=400, detail="Opening balance already exists for this customer")
            if request.Amount == 0:
                return {"message": "Zero opening balance recorded", "CustomerID": customer_id, "OpeningAmount": 0}
            lid = conn.execute(text("INSERT INTO ledger_entries (customer_id, entry_date, category, entry_type, amount, reference_id, description) VALUES (:cid, :od, 'OpeningBalance', 'DEBIT', :amt, NULL, :desc) RETURNING ledger_id"), {"cid": customer_id, "od": request.OpeningDate, "amt": request.Amount, "desc": request.Notes or "Opening Outstanding Balance"}).scalar_one()
        return {"message": "Opening balance saved successfully", "CustomerID": customer_id, "LedgerID": lid, "OpeningAmount": request.Amount}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/addons/old-due")
def add_old_due_debit(req: OldDueAddonRequest):
    if req.Amount <= 0:
        raise HTTPException(status_code=400, detail="Due amount must be greater than 0")
    cat = req.AccountType if req.AccountType in ["OpeningBalance", "Milk"] else "OpeningBalance"
    try:
        with engine.begin() as conn:
            if not conn.execute(text("SELECT 1 FROM customers WHERE customer_id = :cid"), {"cid": req.CustomerID}).fetchone():
                raise HTTPException(status_code=404, detail="Customer not found")
            desc = f"Old / Missed Due ({req.Notes})" if req.Notes else "Old / Missed Due Entry"
            lid = conn.execute(text("""
                INSERT INTO ledger_entries (customer_id, entry_date, category, entry_type, amount, reference_id, description)
                VALUES (:cid, :ed, :cat, 'DEBIT', :amt, NULL, :desc)
                RETURNING ledger_id
            """), {"cid": req.CustomerID, "ed": req.EntryDate, "cat": cat, "amt": req.Amount, "desc": desc}).scalar_one()
            _upsert_customer_bill(conn, req.CustomerID, req.EntryDate.year, req.EntryDate.month)
        return {"message": "Due amount added to customer account & synced!", "LedgerID": lid}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/addons/veenapusa")
def add_veenapusa_addon_bill(req: VeenaPusaAddonRequest):
    if req.Amount <= 0:
        raise HTTPException(status_code=400, detail="Veena Pusa bill amount must be greater than 0")
    try:
        with engine.begin() as conn:
            cust = conn.execute(text("SELECT customer_id FROM customers WHERE customer_id = :cid"), {"cid": req.CustomerID}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            qty_txt = f"{req.QuantityKg} KG - " if req.QuantityKg > 0 else ""
            desc = f"Veena Pusa Add-on ({qty_txt}{req.Notes})" if req.Notes else f"Veena Pusa Add-on ({qty_txt.rstrip(' - ') or 'Bill'})"
            lid = conn.execute(text("""
                INSERT INTO ledger_entries (customer_id, entry_date, category, entry_type, amount, reference_id, description)
                VALUES (:cid, :ed, 'VeenaPusa', 'DEBIT', :amt, NULL, :desc)
                RETURNING ledger_id
            """), {"cid": req.CustomerID, "ed": req.EntryDate, "amt": req.Amount, "desc": desc}).scalar_one()
            _upsert_customer_bill(conn, req.CustomerID, req.EntryDate.year, req.EntryDate.month)
        return {"message": "Veena Pusa add-on bill added & synced!", "LedgerID": lid}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/payments")
def add_payment(payment: PaymentCreate):
    tot = Decimal(str(payment.TotalAmount))
    m_amt = Decimal(str(payment.MilkAmount))
    v_amt = Decimal(str(payment.VeenaPusaAmount))
    o_amt = Decimal(str(payment.OpeningBalanceAmount))
    if tot <= 0 or m_amt < 0 or v_amt < 0 or o_amt < 0 or (m_amt + v_amt + o_amt) != tot:
        raise HTTPException(status_code=400, detail="Invalid payment amounts or allocations")
    try:
        with engine.begin() as conn:
            if not conn.execute(text("SELECT 1 FROM customers WHERE customer_id = :cid"), {"cid": payment.CustomerID}).fetchone():
                raise HTTPException(status_code=404, detail="Customer not found")
            pid = conn.execute(text("INSERT INTO customer_payments (customer_id, payment_date, payment_mode, total_paid, notes) VALUES (:cid, :pd, :pm, :tot, :notes) RETURNING payment_id"), {"cid": payment.CustomerID, "pd": payment.PaymentDate, "pm": payment.PaymentMode, "tot": tot, "notes": payment.Notes}).scalar_one()
            for acc, amt in [("OpeningBalance", o_amt), ("Milk", m_amt), ("VeenaPusa", v_amt)]:
                if amt > 0:
                    conn.execute(text("INSERT INTO ledger_entries (customer_id, entry_date, category, entry_type, amount, reference_id, description) VALUES (:cid, :pd, :acc, 'CREDIT', :amt, :pid, :desc)"), {"cid": payment.CustomerID, "pd": payment.PaymentDate, "acc": acc, "amt": amt, "pid": pid, "desc": f"{acc} payment ({payment.PaymentMode})"})
            _upsert_customer_bill(conn, payment.CustomerID, payment.PaymentDate.year, payment.PaymentDate.month)
        return {"message": "Payment saved & Monthly Bill synced!", "PaymentID": pid, "CustomerID": payment.CustomerID, "TotalAmount": tot}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/ledger")
def get_customer_ledger(customer_id: int):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_name, customer_code FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            rows = conn.execute(text("SELECT ledger_id, entry_date, category, entry_type, amount, reference_id, description FROM ledger_entries WHERE customer_id = :cid ORDER BY entry_date ASC, ledger_id ASC"), {"cid": customer_id}).fetchall()
            bals = {"OpeningBalance": Decimal("0"), "Milk": Decimal("0"), "VeenaPusa": Decimal("0")}
            txs = []
            for r in rows:
                amt = Decimal(str(r.amount or 0))
                d = amt if r.entry_type == "DEBIT" else Decimal("0")
                c = amt if r.entry_type == "CREDIT" else Decimal("0")
                bals[r.category] = bals.get(r.category, Decimal("0")) + d - c
                txs.append({"LedgerID": r.ledger_id, "TransactionDate": r.entry_date, "TransactionType": "Bill" if r.entry_type == "DEBIT" else "Payment", "AccountType": r.category, "DebitAmount": d, "CreditAmount": c, "Balance": bals[r.category], "ReferenceID": r.reference_id, "Description": r.description})
            return {"CustomerID": cust.customer_id, "CustomerCode": cust.customer_code, "CustomerName": cust.customer_name, "AccountBalances": bals, "CombinedBalance": sum(bals.values()), "TransactionsCount": len(txs), "Transactions": txs}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/card-balance")
def get_customer_card_balance(customer_id: int):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_code, customer_name FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(status_code=404, detail="Customer not found")
            bals = get_customer_ledger_balances(conn, customer_id)
            net = sum(bals.values())
            due = net if net > 0 else Decimal("0")
            adv = -net if net < 0 else Decimal("0")
            st = "DUE" if due > 0 else ("ADVANCE" if adv > 0 else "NO DUE")
            return {"CustomerID": cust.customer_id, "CustomerCode": cust.customer_code, "CustomerName": cust.customer_name, "AccountBalances": bals, "TotalDue": due, "TotalAdvance": adv, "PaymentStatus": st, "StatusAmount": due if due > 0 else adv}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/billing/preview/{customer_id}/{year}/{month}")
def preview_monthly_bill(customer_id: int, year: int, month: int):
    sd = date(year, month, 1)
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_name FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            dt = conn.execute(text("SELECT COALESCE(SUM(milk_quantity), 0) AS mq, COALESCE(SUM(milk_quantity * milk_rate), 0) AS ma, COALESCE(SUM(venna_pusa_quantity), 0) AS vq, COALESCE(SUM(venna_pusa_quantity * venna_pusa_rate), 0) AS va FROM delivery_details WHERE customer_id = :cid AND delivery_date >= :sd AND delivery_date < :ed"), {"cid": customer_id, "sd": sd, "ed": ed}).fetchone()
            bals = get_customer_ledger_balances(conn, customer_id)
            m_due = max(Decimal("0"), Decimal(str(dt.ma)) + bals["Milk"])
            v_due = max(Decimal("0"), Decimal(str(dt.va)) + bals["VeenaPusa"])
            tot_due = max(Decimal("0"), bals["OpeningBalance"]) + m_due + v_due
            return {"CustomerID": cust.customer_id, "CustomerName": cust.customer_name, "BillYear": year, "BillMonth": month, "MilkTotalQuantity": float(dt.mq), "MilkTotal": float(dt.ma), "VeenaPusaTotalQuantity": float(dt.vq), "VeenaPusaTotal": float(dt.va), "PreviousOpeningBalance": float(bals["OpeningBalance"]), "PreviousMilkBalance": float(bals["Milk"]), "PreviousVeenaPusaBalance": float(bals["VeenaPusa"]), "MilkAmountDue": float(m_due), "VeenaPusaAmountDue": float(v_due), "TotalAmountDue": float(tot_due)}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/billing/generate/{customer_id}/{year}/{month}")
def generate_monthly_bill(customer_id: int, year: int, month: int):
    try:
        with engine.begin() as conn:
            if not conn.execute(text("SELECT 1 FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone():
                raise HTTPException(404, "Customer not found")
            bid, tot_due, mode = _upsert_customer_bill(conn, customer_id, year, month)
            return {"message": f"Monthly bill {mode} up-to-date!", "BillID": bid, "TotalAmountDue": tot_due}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/billing/unfinalize/{bill_id}")
def unfinalize_monthly_bill(bill_id: int):
    try:
        with engine.begin() as conn:
            bill = conn.execute(text("SELECT bill_id, customer_id, bill_status FROM monthly_bills WHERE bill_id = :bid"), {"bid": bill_id}).fetchone()
            if not bill:
                raise HTTPException(404, "Bill not found")
            conn.execute(text("""
                DELETE FROM ledger_entries
                WHERE customer_id = :cid AND reference_id = :bid AND entry_type = 'DEBIT' AND category IN ('Milk', 'VeenaPusa')
            """), {"cid": bill.customer_id, "bid": bill.bill_id})
            conn.execute(text("UPDATE monthly_bills SET bill_status = 'Generated' WHERE bill_id = :bid"), {"bid": bill.bill_id})
        return {"message": "Bill unfinalized and removed from ledger!", "BillID": bill.bill_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/billing/reset-all/{year}/{month}")
def reset_all_monthly_bills(year: int, month: int):
    try:
        with engine.begin() as conn:
            conn.execute(text("""
                DELETE FROM ledger_entries
                WHERE entry_type = 'DEBIT' AND category IN ('Milk', 'VeenaPusa')
                  AND reference_id IN (SELECT bill_id FROM monthly_bills WHERE bill_year = :y AND bill_month = :m)
            """), {"y": year, "m": month})
            res = conn.execute(text("DELETE FROM monthly_bills WHERE bill_year = :y AND bill_month = :m"), {"y": year, "m": month})
        return {"message": f"Cleared {res.rowcount} bills!", "deleted": res.rowcount}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/billing/finalize/{bill_id}")
def finalize_monthly_bill(bill_id: int):
    try:
        with engine.begin() as conn:
            bill = conn.execute(text("SELECT bill_id, customer_id, bill_year, bill_month, bill_status, milk_total, venna_pusa_total FROM monthly_bills WHERE bill_id = :bid"), {"bid": bill_id}).fetchone()
            if not bill:
                raise HTTPException(404, "Bill not found")
            _sync_bill_to_ledger(conn, bill.bill_id, bill.customer_id, bill.bill_year, bill.bill_month, Decimal(str(bill.milk_total or 0)), Decimal(str(bill.venna_pusa_total or 0)))
            conn.execute(text("UPDATE monthly_bills SET bill_status = 'Finalized' WHERE bill_id = :bid"), {"bid": bill.bill_id})
        return {"message": "Monthly bill finalized & synced to Payments!", "BillID": bill.bill_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers/{customer_id}/bills")
def get_customer_bill_history(customer_id: int):
    try:
        with engine.connect() as conn:
            cust = conn.execute(text("SELECT customer_id, customer_code, customer_name FROM customers WHERE customer_id = :cid"), {"cid": customer_id}).fetchone()
            if not cust:
                raise HTTPException(404, "Customer not found")
            rows = conn.execute(text("""
                SELECT bill_id AS "BillID", customer_id AS "CustomerID", bill_year AS "BillYear", bill_month AS "BillMonth",
                       milk_total AS "MilkTotal", venna_pusa_total AS "VeenaPusaTotal",
                       previous_opening_balance AS "PreviousOpeningBalance", previous_milk_balance AS "PreviousMilkBalance",
                       previous_venna_pusa_balance AS "PreviousVeenaPusaBalance",
                       (milk_total + GREATEST(previous_milk_balance, 0)) AS "MilkAmountDue",
                       (venna_pusa_total + GREATEST(previous_venna_pusa_balance, 0)) AS "VeenaPusaAmountDue",
                       total_amount_due AS "TotalAmountDue", bill_status AS "BillStatus", generated_at AS "GeneratedAt"
                FROM monthly_bills WHERE customer_id = :cid ORDER BY bill_year DESC, bill_month DESC
            """), {"cid": customer_id}).fetchall()
            bals = get_customer_ledger_balances(conn, customer_id)
            return {"CustomerID": cust.customer_id, "CustomerCode": cust.customer_code, "CustomerName": cust.customer_name, "BillCount": len(rows), "CurrentBalances": {k: float(v) for k, v in bals.items()}, "Bills": [dict(r._mapping) for r in rows]}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customers-summary")
def get_customers_summary():
    try:
        with engine.connect() as conn:
            custs = conn.execute(text("""
                SELECT customer_id AS "CustomerID", customer_code AS "CustomerCode",
                       customer_name AS "CustomerName", reference_name AS "ReferenceName",
                       mobile_number AS "MobileNumber", address AS "Address",
                       milk_rate AS "MilkRate", venna_pusa_rate AS "VennaPusaRate",
                       morning_delivery AS "MorningDelivery", evening_delivery AS "EveningDelivery",
                       whatsapp_available AS "WhatsAppAvailable",
                       default_milk_quantity AS "DefaultMilkQuantity", is_active AS "IsActive"
                FROM customers ORDER BY customer_id
            """)).fetchall()

            today_ist = datetime.now(IST).date()
            curr_month_prefix = f"{today_ist.year:04d}-{today_ist.month:02d}"
            curr_mm_yyyy = f"{today_ist.month:02d}/{today_ist.year:04d}"
            curr_m_yyyy = f"{today_ist.month}/{today_ist.year:04d}"

            finalized_curr_custs = set()
            draft_bill_ids = set()
            try:
                mb_rows = conn.execute(text("SELECT * FROM monthly_bills")).fetchall()
                for mr in mb_rows:
                    md = dict(mr._mapping)
                    bid = md.get("bill_id") or md.get("BillID")
                    yr = md.get("bill_year") or md.get("BillYear")
                    mo = md.get("bill_month") or md.get("BillMonth")
                    st = str(md.get("bill_status") or md.get("BillStatus") or "").strip().lower()
                    cid_m = md.get("customer_id") or md.get("CustomerID")
                    if st == "finalized":
                        if yr == today_ist.year and mo == today_ist.month and cid_m:
                            finalized_curr_custs.add(cid_m)
                    else:
                        if bid is not None:
                            draft_bill_ids.add(int(bid))
            except Exception:
                pass

            led_rows = conn.execute(text("SELECT * FROM ledger_entries")).fetchall()

        bal_map = {}
        running_map = {}
        for r in led_rows:
            rd = dict(r._mapping)
            cid = rd.get("customer_id") or rd.get("CustomerID")
            if not cid:
                continue
            cat = rd.get("category") or rd.get("Category") or "Milk"
            etype = str(rd.get("entry_type") or rd.get("EntryType") or "").upper()
            val = Decimal(str(rd.get("amount") or rd.get("Amount") or 0))
            raw_dt = rd.get("transaction_date") or rd.get("entry_date") or rd.get("EntryDate") or rd.get("created_at")
            dt_str = str(raw_dt)[:7] if raw_dt is not None else ""
            desc_low = str(rd.get("description") or rd.get("Description") or "").lower()
            ref_id = rd.get("reference_id") or rd.get("ReferenceID")

            b = bal_map.setdefault(cid, {"OpeningBalance": Decimal("0"), "Milk": Decimal("0"), "VeenaPusa": Decimal("0")})

            is_draft_ref = (ref_id is not None and int(ref_id) in draft_bill_ids and "milk bill" in desc_low)
            is_curr_milk_desc = (curr_mm_yyyy in desc_low or curr_m_yyyy in desc_low) and ("milk bill" in desc_low)
            is_curr_vp_addon = ((cat.replace(" ", "").lower() == "veenapusa" or "veena pusa" in desc_low) and "bill for" not in desc_low and dt_str == curr_month_prefix)
            is_curr_unfinalized = (
                etype == "DEBIT"
                and cid not in finalized_curr_custs
                and (
                    is_draft_ref
                    or is_curr_milk_desc
                    or is_curr_vp_addon
                    or (cat == "Milk" and dt_str == curr_month_prefix and "reversal" not in desc_low and "old" not in desc_low and "due" not in desc_low)
                )
            )

            if is_curr_unfinalized:
                running_map[cid] = running_map.get(cid, Decimal("0")) + val
            else:
                b[cat] = b.get(cat, Decimal("0")) + (val if etype == "DEBIT" else -val)

        out = []
        for c in custs:
            d = dict(c._mapping)
            cid = c.CustomerID
            bals = bal_map.get(cid, {"OpeningBalance": Decimal("0"), "Milk": Decimal("0"), "VeenaPusa": Decimal("0")})
            net = sum(bals.values())
            due = net if net >= Decimal("1") else Decimal("0")
            adv = -net if net <= Decimal("-1") else Decimal("0")
            running_amt = running_map.get(cid, Decimal("0"))
            d["AccountBalances"] = {k: float(v) for k, v in bals.items()}
            d["TotalDue"] = float(due)
            d["TotalAdvance"] = float(adv)
            d["CurrentMonthRunning"] = float(running_amt)
            d["PaymentStatus"] = "DUE" if due >= Decimal("1") else ("ADVANCE" if adv >= Decimal("1") else "NO DUE")
            d["StatusAmount"] = float(due if due >= Decimal("1") else adv)
            out.append(d)
        return out
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/billing/monthly-summary/{year}/{month}")
def get_monthly_billing_summary(year: int, month: int):
    try:
        with engine.connect() as conn:
            custs = conn.execute(text("""
                SELECT customer_id AS "CustomerID", customer_code AS "CustomerCode",
                       customer_name AS "CustomerName", mobile_number AS "MobileNumber",
                       milk_rate AS "MilkRate", venna_pusa_rate AS "VennaPusaRate"
                FROM customers WHERE is_active = TRUE ORDER BY customer_id
            """)).fetchall()

            bills = conn.execute(text("""
                SELECT bill_id AS "BillID", customer_id AS "CustomerID",
                       bill_year AS "BillYear", bill_month AS "BillMonth",
                       milk_total AS "MilkTotal", venna_pusa_total AS "VeenaPusaTotal",
                       previous_opening_balance AS "PreviousOpeningBalance",
                       previous_milk_balance AS "PreviousMilkBalance",
                       previous_venna_pusa_balance AS "PreviousVeenaPusaBalance",
                       total_amount_due AS "TotalAmountDue", bill_status AS "BillStatus", generated_at AS "GeneratedAt"
                FROM monthly_bills WHERE bill_year = :y AND bill_month = :m
            """), {"y": year, "m": month}).fetchall()

        bill_map = {b.CustomerID: dict(b._mapping) for b in bills}
        _, last_day = calendar.monthrange(year, month)
        return {
            "Year": year,
            "Month": month,
            "Rows": [{**dict(c._mapping), "Bill": bill_map.get(c.CustomerID)} for c in custs]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/billing/generate-all/{year}/{month}")
def generate_all_monthly_bills(year: int, month: int):
    try:
        with engine.begin() as conn:
            active_ids = [r.customer_id for r in conn.execute(text("SELECT customer_id FROM customers WHERE is_active = TRUE")).fetchall()]
            created, updated = 0, 0
            for cid in active_ids:
                _, _, mode = _upsert_customer_bill(conn, cid, year, month)
                if mode == "created":
                    created += 1
                else:
                    updated += 1
        return {"message": f"Up-to-date: {created} new, {updated} refreshed!", "created": created, "updated": updated}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/billing/finalize-all/{year}/{month}")
def finalize_all_monthly_bills(year: int, month: int):
    try:
        with engine.begin() as conn:
            bills = conn.execute(text("""
                SELECT bill_id, customer_id, milk_total, venna_pusa_total
                FROM monthly_bills WHERE bill_year = :y AND bill_month = :m
            """), {"y": year, "m": month}).fetchall()
            for b in bills:
                _sync_bill_to_ledger(conn, b.bill_id, b.customer_id, year, month, Decimal(str(b.milk_total or 0)), Decimal(str(b.venna_pusa_total or 0)))
                conn.execute(text("UPDATE monthly_bills SET bill_status = 'Finalized' WHERE bill_id = :bid"), {"bid": b.bill_id})
        return {"message": f"Finalized & synced {len(bills)} bills to Payments!", "finalized": len(bills)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reports/trends")
def get_reports_trends(year: int = 2026, month: int = 12, months: int = 6):
    months = max(3, min(12, months))
    periods = []
    cy, cm = year, month
    for _ in range(months):
        periods.append((cy, cm))
        cm -= 1
        if cm == 0:
            cm = 12
            cy -= 1
    periods.reverse()

    start_y, start_m = periods[0]
    sd = date(start_y, start_m, 1)
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)

    try:
        with engine.connect() as conn:
            deliv = conn.execute(text("""
                SELECT EXTRACT(YEAR FROM delivery_date)::int AS y,
                       EXTRACT(MONTH FROM delivery_date)::int AS m,
                       COALESCE(SUM(milk_quantity), 0) AS litres,
                       COALESCE(SUM(milk_quantity * milk_rate), 0) AS milk_rev,
                       COALESCE(SUM(venna_pusa_quantity * venna_pusa_rate), 0) AS vp_rev
                FROM delivery_details
                WHERE delivery_date >= :sd AND delivery_date < :ed
                GROUP BY 1, 2
            """), {"sd": sd, "ed": ed}).fetchall()

            vp_addons = conn.execute(text("""
                SELECT EXTRACT(YEAR FROM entry_date)::int AS y,
                       EXTRACT(MONTH FROM entry_date)::int AS m,
                       COALESCE(SUM(amount), 0) AS addon_amt
                FROM ledger_entries
                WHERE category = 'VeenaPusa' AND entry_type = 'DEBIT'
                  AND reference_id IS NULL AND entry_date >= :sd AND entry_date < :ed
                GROUP BY 1, 2
            """), {"sd": sd, "ed": ed}).fetchall()

            pays = conn.execute(text("""
                SELECT EXTRACT(YEAR FROM payment_date)::int AS y,
                       EXTRACT(MONTH FROM payment_date)::int AS m,
                       COALESCE(SUM(total_paid), 0) AS collected
                FROM customer_payments
                WHERE payment_date >= :sd AND payment_date < :ed
                GROUP BY 1, 2
            """), {"sd": sd, "ed": ed}).fetchall()

            bills = conn.execute(text("""
                SELECT bill_year AS y, bill_month AS m,
                       COALESCE(SUM(total_amount_due), 0) AS billed_due
                FROM monthly_bills
                WHERE (bill_year * 12 + bill_month) >= :s_idx
                  AND (bill_year * 12 + bill_month) <= :e_idx
                GROUP BY 1, 2
            """), {"s_idx": start_y * 12 + start_m, "e_idx": year * 12 + month}).fetchall()

        d_map = {(r.y, r.m): r for r in deliv}
        va_map = {(r.y, r.m): float(r.addon_amt or 0) for r in vp_addons}
        p_map = {(r.y, r.m): float(r.collected or 0) for r in pays}
        b_map = {(r.y, r.m): float(r.billed_due or 0) for r in bills}

        m_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
        out = []
        for py, pm in periods:
            dr = d_map.get((py, pm))
            litres = float(dr.litres or 0) if dr else 0.0
            milk_rev = float(dr.milk_rev or 0) if dr else 0.0
            vp_rev = (float(dr.vp_rev or 0) if dr else 0.0) + va_map.get((py, pm), 0.0)
            total_rev = round(milk_rev + vp_rev, 2)
            collected = round(p_map.get((py, pm), 0.0), 2)
            due = round(b_map[(py, pm)] if (py, pm) in b_map else max(0.0, total_rev - collected), 2)
            out.append({
                "Year": py,
                "Month": pm,
                "Label": f"{m_names[pm - 1]} {str(py)[2:]}",
                "MilkLitres": round(litres, 2),
                "MilkRevenue": round(milk_rev, 2),
                "VeenaPusaRevenue": round(vp_rev, 2),
                "TotalRevenue": total_rev,
                "Collected": collected,
                "PendingDue": due
            })
        return out
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/reports/monthly-overview/{year}/{month}")
def get_reports_monthly_overview(year: int, month: int):
    sd = date(year, month, 1)
    ed = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    try:
        with engine.connect() as conn:
            custs = conn.execute(text("""
                SELECT customer_id, customer_code, customer_name, reference_name, is_active
                FROM customers ORDER BY customer_id
            """)).fetchall()

            rows = conn.execute(text("""
                SELECT customer_id,
                       COALESCE(SUM(milk_quantity), 0) AS mq,
                       COALESCE(SUM(milk_quantity * milk_rate), 0) AS ma,
                       COALESCE(SUM(venna_pusa_quantity), 0) AS vq,
                       COALESCE(SUM(venna_pusa_quantity * venna_pusa_rate), 0) + COALESCE((SELECT SUM(amount) FROM ledger_entries le WHERE le.customer_id = delivery_details.customer_id AND le.category = 'VeenaPusa' AND le.entry_type = 'DEBIT' AND le.reference_id IS NULL AND le.entry_date >= :sd AND le.entry_date < :ed), 0) AS va
                FROM delivery_details
                WHERE delivery_date >= :sd AND delivery_date < :ed
                GROUP BY customer_id
            """), {"sd": sd, "ed": ed}).fetchall()

        d_map = {r.customer_id: r for r in rows}
        out = []
        for c in custs:
            d = d_map.get(c.customer_id)
            mq = float(d.mq) if d else 0.0
            ma = float(d.ma) if d else 0.0
            vq = float(d.vq) if d else 0.0
            va = float(d.va) if d else 0.0
            out.append({
                "CustomerID": c.customer_id,
                "CustomerCode": c.customer_code,
                "CustomerName": c.customer_name,
                "ReferenceName": c.reference_name,
                "IsActive": c.is_active,
                "MilkTotalQuantity": mq,
                "MilkTotal": ma,
                "VeenaPusaTotalQuantity": vq,
                "VeenaPusaTotal": va,
                "MonthTotal": ma + va,
            })
        return out
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

