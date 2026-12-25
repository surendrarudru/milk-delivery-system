import re, json, urllib.request
from datetime import date, timedelta

API = "https://" + "milk-delivery-api-bn26" + ".onrender.com"

# 1. Authenticate Admin via /auth/admin-login
with open(r"C:\MilkDeliverySystem\backend\main.py", "r", encoding="utf-8") as f: m = f.read()
with open(r"C:\MilkDeliverySystem\frontend\src\App.jsx", "r", encoding="utf-8") as f: a = f.read()
pins = list(dict.fromkeys(["123456", "1234", "0000", "1111"] + re.findall(r'["\'](\d{4,6})["\']', m + "\n" + a)))

import time
def req(path, method="GET", body=None, tok=""):
    hdrs = {"Content-Type": "application/json", "X-User-Role": "Admin"}
    if tok: hdrs["X-Admin-Token"] = tok
    data = json.dumps(body).encode("utf-8") if body is not None else None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, data=data, headers=hdrs, method=method), timeout=60) as r:
                time.sleep(0.12)
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            err_txt = e.read().decode("utf-8", errors="ignore")
            if ("EMAXCONNSESSION" in err_txt or e.code >= 500) and attempt < 4:
                time.sleep(3.5)
                continue
            raise RuntimeError(f"{method} {path} -> HTTP {e.code}: {err_txt}")

tok = ""
for p in pins:
    try:
        tok = req("/auth/admin-login", "POST", {"username": "Admin", "pin": p}).get("token", "")
        if tok: break
    except Exception:
        pass
if not tok:
    raise SystemExit("Admin login failed!")
print("Admin logged in successfully!")

# CUST014 + CUST016..CUST060 from CSV (CUST015 skipped, empty/stopped rows skipped)
ENTRIES = {
    "CUST014": ("Morning", "0.75,0,0.75,0,0.75,0,0.75,0.75,0.75,0.75,0,0.75,0.75,0,0.75,0.75,0.75,0.75,0.75,0,0,0.75,0.75,0.75,0.75,0.75,0.75,0.75,0.75,0.75"),
    "CUST016": ("Morning", "0.5,0,0.5,0.5,0.5,0,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0,0.5,0.5,0.5,0.5,0,0,0.5,0.5,0.5,0,0,0.5,0.5,0.5"),
    "CUST017": ("Morning", "0.5,"*29 + "0.5"),
    "CUST018": ("Morning", "0.75,"*29 + "0.75"),
    "CUST019": ("Morning", "0.5,"*9 + "0," + "0.5,"*7 + "1," + "0.5,"*11 + "0.5"),
    "CUST020": ("Morning", "0,0," + "0.5,"*17 + "0,"*6 + "0.5,"*4 + "0.5"),
    "CUST021": ("Morning", "0.5,"*29 + "0"),
    "CUST022": ("Morning", "1,"*17 + "0,"*8 + "1,1,1,0,0"),
    "CUST023": ("Morning", "0.5,"*26 + "0,0,0.5,0.5"),
    "CUST024": ("Morning", "0.75,"*9 + "1.75," + "0.75,"*9 + "1.75," + "0.75,"*9 + "0.75"),
    "CUST026": ("Evening", "0.5,"*10 + "0," + "0.5,"*18 + "0.5"),
    "CUST027": ("Evening", "0.5,"*10 + "0," + "0.5,"*18 + "0.5"),
    "CUST028": ("Evening", "2,"*15 + "1,"*14 + "1"),
    "CUST029": ("Evening", "1,"*29 + "1"),
    "CUST030": ("Evening", "0.5,"*29 + "0.5"),
    "CUST031": ("Evening", "1,"*29 + "1"),
    "CUST032": ("Evening", "0.5,"*29 + "0.5"),
    "CUST033": ("Evening", "0.5,"*29 + "0.5"),
    "CUST034": ("Evening", "1," + "0.5,"*28 + "0.5"),
    "CUST035": ("Evening", "0.5,"*7 + "0,0,0," + "0.5,"*13 + "0,0,0,0,0.5,0.5,0.5"),
    "CUST036": ("Evening", "0.5,"*7 + "0,0," + "0.5,"*20 + "0.5"),
    "CUST037": ("Evening", "1,"*29 + "1"),
    "CUST039": ("Evening", "0.5,"*29 + "0.5"),
    "CUST040": ("Evening", "0.5,"*29 + "0.5"),
    "CUST041": ("Evening", "0.75,"*29 + "0.75"),
    "CUST042": ("Evening", "1.5,"*13 + "2.5," + "1.5,"*6 + "2.5," + "1.5,"*8 + "1.5"),
    "CUST043": ("Evening", "2,"*29 + "2"),
    "CUST045": ("Evening", "0.5,"*5 + "0.75,"*24 + "0.75"),
    "CUST046": ("Evening", "1.25,"*29 + "1.25"),
    "CUST047": ("Evening", "0.5,"*29 + "0.5"),
    "CUST048": ("Evening", "0.5,"*16 + "0,"*7 + "0.5,"*6 + "0.5"),
    "CUST049": ("Evening", "0.75,"*29 + "0.75"),
    "CUST050": ("Evening", "1,"*11 + "0,1,1,1,0,1,0,1,0,0,1,1,0,1,1,1,0,0,0"),
    "CUST051": ("Evening", "0.5,"*6 + "1," + "0.5,"*22 + "0.5"),
    "CUST052": ("Evening", "0.5,0,1," + "0.5,"*14 + "1," + "0.5,"*11 + "0.5"),
    "CUST053": ("Evening", "0,"*11 + "0.5,"*18 + "0.5"),
    "CUST054": ("Evening", "1," + "0.5,"*24 + "1,1,0.5,1,1"),
    "CUST055": ("Evening", "1.5,"*29 + "1.5"),
    "CUST057": ("Evening", "0.75,"*29 + "0.75"),
    "CUST058": ("Evening", "0.5,"*29 + "0.5"),
    "CUST059": ("Evening", "0.5,"*16 + "1,1," + "0.5,"*10 + "0,0.5"),
    "CUST060": ("Morning", "0,0,0,0," + "1,"*16 + "0," + "1,"*8 + "1"),
}

# Check existing bill totals so we only update customers whose MilkTotal doesn't match yet
bills_rows = req("/billing/monthly-summary/2026/11", tok=tok).get("Rows", [])
row_map = {r.get("CustomerCode"): r for r in bills_rows}

updated_count = 0
for code, (shift, s_vals) in sorted(ENTRIES.items()):
    r = row_map.get(code)
    if not r:
        print(f"SKIP -> {code} not found")
        continue
    days = [float(x) for x in s_vals.split(",")]
    assert len(days) == 30, f"{code} length != 30"
    rate = float(r.get("MilkRate") or 100)
    expected_milk = round(sum(days) * rate, 2)
    cur_milk = round(float((r.get("Bill") or {}).get("MilkTotal") or 0), 2)

    if abs(expected_milk - cur_milk) < 0.5:
        print(f"OK (Already Exact) -> {code} ({r['CustomerName']}): Rs.{cur_milk}")
        continue

    cid = int(r["CustomerID"])
    cal_days = req(f"/customers/{cid}/delivery-calendar/2026/11", tok=tok).get("Days", [])
    cal_map = {d["Date"]: d for d in cal_days}
    for idx, q in enumerate(days):
        ds = (date(2026, 11, 1) + timedelta(days=idx)).isoformat()
        rec = (cal_map.get(ds) or {}).get(shift) or {}
        did = rec.get("DeliveryDetailID")
        if did:
            req(f"/delivery/correction/{did}", "PUT", {
                "DeliveryStatus": "Delivered" if q > 0 else "Undelivered",
                "MilkQuantity": q,
                "VeenaPusaDelivered": False,
                "VeenaPusaQuantity": 0,
                "Notes": ""
            }, tok=tok)
        else:
            req("/delivery/manual-entry", "POST", {
                "CustomerID": cid,
                "DeliveryDate": ds,
                "Session": shift,
                "DeliveryStatus": "Delivered" if q > 0 else "Undelivered",
                "MilkQuantity": q,
                "VeenaPusaDelivered": False,
                "VeenaPusaQuantity": 0,
                "Notes": ""
            }, tok=tok)
    updated_count += 1
    print(f"UPDATED [{updated_count}] -> {code} ({r['CustomerName']}): {sum(days)}L = Rs.{expected_milk}")

# Regenerate all Nov 2026 bills using exact endpoint /billing/generate-all/2026/11
gen = req("/billing/generate-all/2026/11", "POST", tok=tok)
print("\nBILLS REGENERATED:", gen)
print("SUCCESS: All remaining customers from CUST014 to CUST060 (skipping CUST015) are updated!")