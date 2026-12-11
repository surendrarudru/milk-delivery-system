import os, json, urllib.request
from datetime import date, timedelta

API = "https://" + "milk-delivery-api-bn26" + ".onrender.com"

def req(path, method="GET", body=None):
    hdrs = {"Content-Type": "application/json", "X-User-Role": "Admin", "X-Admin-Token": AUTH_TOKEN}
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(API + path, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(r, timeout=90) as resp:
        return json.loads(resp.read().decode("utf-8"))


AUTH_TOKEN = ""
for _pin in ['123456', '1234']:
    for _body in [{"pin": _pin, "role": "Admin"}, {"password": _pin, "role": "Admin"}, {"Password": _pin, "role": "Admin"}]:
        try:
            _r = urllib.request.Request(
                API + "/auth/admin-login",
                data=json.dumps(_body).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST"
            )
            with urllib.request.urlopen(_r, timeout=30) as _resp:
                _res = json.loads(_resp.read().decode("utf-8"))
                tok = _res.get("token") or _res.get("Token") or _res.get("access_token")
                if tok:
                    AUTH_TOKEN = tok
                    break
        except Exception:
            pass
    if AUTH_TOKEN:
        break

if not AUTH_TOKEN:
    raise SystemExit("Admin login failed with PINs: ['123456', '1234']")
print("Admin authenticated successfully with X-Admin-Token!")

RAW_DATA = {
    "CUST004": ("Morning", "1.5,"*29 + "1.5", 0, 150, 0),
    "CUST005": ("Morning", "0.5,0.5,0,0,0,0,0.5," + "0,"*22 + "0", 0, 650, 0),
    "CUST006": ("Morning", "0.5,"*6 + "0,"*7 + "1,1," + "0.5,"*14 + "0.5", 0, 0, 0),
    "CUST007": ("Morning", "0.5,"*29 + "0.5", 0, 50, 0),
    "CUST009": ("Morning", "0," + "1,"*24 + "0.5,0.5,1,0.5,1", 0, 0, 0),
    "CUST011": ("Morning", "0.5,"*29 + "0.5", 0, 1550, 0),
    "CUST014": ("Morning", "0.75,0,0.75,0,0.75,0,0.75,0.75,0.75,0.75,0,0.75,0.75,0,0.75,0.75,0.75,0.75,0.75,0,0,0.75,0.75,0.75,0.75,0.75,0.75,0.75,0.75,0.75", 0, 25, 0),
    "CUST016": ("Morning", "0.5,0,0.5,0.5,0.5,0,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0,0.5,0.5,0.5,0.5,0,0,0.5,0.5,0.5,0,0,0.5,0.5,0.5", 0, 1000, 0),
    "CUST017": ("Morning", "0.5,"*29 + "0.5", 0, 1590, 3050),
    "CUST019": ("Morning", "0.5,"*9 + "0," + "0.5,"*7 + "1," + "0.5,"*11 + "0.5", 0, 0, 0),
    "CUST020": ("Morning", "0,0," + "0.5,"*17 + "0,"*6 + "0.5,"*4 + "0.5", 0, 0, 0),
    "CUST021": ("Morning", "0.5,"*29 + "0", 0, 0, 0),
    "CUST022": ("Morning", "1,"*17 + "0,"*8 + "1,1,1,0,0", 0, 0, 0),
    "CUST023": ("Morning", "0.5,"*26 + "0,0,0.5,0.5", 0, 0, 0),
    "CUST024": ("Morning", "0.75,"*9 + "1.75," + "0.75,"*9 + "1.75," + "0.75,"*9 + "0.75", 0, 0, 0),
    "CUST026": ("Evening", "0.5,"*10 + "0," + "0.5,"*18 + "0.5", 0, 0, 0),
    "CUST027": ("Evening", "0.5,"*10 + "0," + "0.5,"*18 + "0.5", 0, 1500, 0),
    "CUST028": ("Evening", "2,"*15 + "1,"*14 + "1", 0, 6000, 0),
    "CUST030": ("Evening", "0.5,"*29 + "0.5", 400, 50, 0),
    "CUST034": ("Evening", "1," + "0.5,"*28 + "0.5", 0, 100, 0),
    "CUST035": ("Evening", "0.5,"*7 + "0,0,0," + "0.5,"*13 + "0,0,0,0,0.5,0.5,0.5", 0, 0, 0),
    "CUST036": ("Evening", "0.5,"*7 + "0,0," + "0.5,"*20 + "0.5", 0, 0, 0),
    "CUST041": ("Evening", "0.75,"*29 + "0.75", 0, 0, 50),
    "CUST042": ("Evening", "1.5,"*13 + "2.5," + "1.5,"*6 + "2.5," + "1.5,"*8 + "1.5", 0, 0, 0),
    "CUST045": ("Evening", "0.5,"*5 + "0.75,"*24 + "0.75", 0, 0, 0),
    "CUST048": ("Evening", "0.5,"*16 + "0,"*7 + "0.5,"*6 + "0.5", 0, 0, 0),
    "CUST050": ("Evening", "1,"*11 + "0,1,1,1,0,1,0,1,0,0,1,1,0,1,1,1,0,0,0", 0, 0, 0),
    "CUST051": ("Evening", "0.5,"*6 + "1," + "0.5,"*22 + "0.5", 0, 0, 0),
    "CUST052": ("Evening", "0.5,0,1," + "0.5,"*14 + "1," + "0.5,"*11 + "0.5", 400, 2150, 0),
    "CUST053": ("Evening", "0,"*11 + "0.5,"*18 + "0.5", 0, 0, 0),
    "CUST054": ("Evening", "1," + "0.5,"*24 + "1,1,0.5,1,1", 0, 0, 0),
    "CUST055": ("Evening", "1.5,"*29 + "1.5", 0, 0, 0),
    "CUST057": ("Evening", "0.75,"*29 + "0.75", 0, 2625, 0),
    "CUST058": ("Evening", "0.5,"*29 + "0.5", 0, 0, 100),
    "CUST059": ("Evening", "0.5,"*16 + "1,1," + "0.5,"*10 + "0,0.5", 0, 1250, 0),
    "CUST060": ("Morning", "0,0,0,0," + "1,"*16 + "0," + "1,"*8 + "1", 0, 0, 0),
}

DATA = {}
for k, (sh, s_vals, vp, od, adv) in RAW_DATA.items():
    arr = [float(x) for x in s_vals.split(",")]
    assert len(arr) == 30, f"{k} has {len(arr)} days"
    DATA[k] = (sh, arr, vp, od, adv)

custs = req("/customers-summary")
code_to_cust = {c.get("CustomerCode"): c for c in custs}

for shift in ["Morning", "Evening"]:
    sess_custs = req(f"/delivery/customers/{shift}")
    for day_idx in range(30):
        ds = (date(2026, 11, 1) + timedelta(days=day_idx)).isoformat()
        sess_data = req(f"/delivery/session/{ds}/{shift}")
        existing_map = {x["CustomerID"]: x for x in sess_data.get("Deliveries", [])}
        payload_list = []
        for sc in sess_custs:
            scid = sc["CustomerID"]
            scode = sc.get("CustomerCode")
            if scode in DATA:
                d_shift, d_arr, _, _, _ = DATA[scode]
                if d_shift == shift:
                    q = d_arr[day_idx]
                    payload_list.append({
                        "CustomerID": scid,
                        "DeliveryStatus": "Delivered" if q > 0 else "Undelivered",
                        "MilkQuantity": q,
                        "VeenaPusaDelivered": False,
                        "VeenaPusaQuantity": 0,
                        "Notes": ""
                    })
                    continue
            if scid in existing_map:
                ex = existing_map[scid]
                payload_list.append({
                    "CustomerID": scid,
                    "DeliveryStatus": ex["DeliveryStatus"],
                    "MilkQuantity": ex["MilkQuantity"],
                    "VeenaPusaDelivered": ex.get("VeenaPusaDelivered", False),
                    "VeenaPusaQuantity": ex.get("VeenaPusaQuantity", 0),
                    "Notes": ex.get("Notes", "")
                })
        req("/delivery/save", "POST", {
            "DeliveryDate": ds,
            "Session": shift,
            "DeliveryBoyID": 1,
            "Deliveries": payload_list
        })
    print(f"COMPLETED {shift} session entries for Nov 1 - Nov 30!")

for scode, (shift, days, vp_amt, old_due, adv_paid) in DATA.items():
    c = code_to_cust.get(scode)
    if not c:
        continue
    cid = int(c["CustomerID"])
    ledger = req(f"/customers/{cid}/ledger")
    ab = ledger.get("AccountBalances", {})
    cur_open = float(ab.get("OpeningBalance") or 0)
    cur_vp = float(ab.get("VeenaPusa") or 0)
    cur_milk = float(ab.get("Milk") or 0)

    if old_due > 0 and abs(cur_open - old_due) > 0.5:
        req(f"/customers/{cid}", "PUT", {
            "CustomerName": c["CustomerName"],
            "ReferenceName": c.get("ReferenceName") or "",
            "MobileNumber": c.get("MobileNumber") or "",
            "Address": c.get("Address") or "",
            "MorningDelivery": bool(c.get("MorningDelivery")),
            "EveningDelivery": bool(c.get("EveningDelivery")),
            "DefaultMilkQuantity": float(c.get("DefaultMilkQuantity") or 0.5),
            "MilkRate": float(c.get("MilkRate") or 100),
            "VennaPusaRate": float(c.get("VennaPusaRate") or 1000),
            "OpeningBalance": old_due,
            "RouteOrder": int(c.get("RouteOrder") or 1),
            "IsActive": True
        })
        print(f"  Synced Old Due for {scode}: Rs.{old_due}")

    if vp_amt > 0 and abs(cur_vp - vp_amt) > 0.5:
        req("/addons/veenapusa", "POST", {
            "CustomerID": cid,
            "EntryDate": "2026-11-30",
            "QuantityKg": 0,
            "Amount": vp_amt - cur_vp,
            "Notes": "Nov 2026 Veena Pusa"
        })
        print(f"  Added Veena Pusa for {scode}: Rs.{vp_amt}")

    if adv_paid > 0 and cur_milk >= 0:
        req("/payments", "POST", {
            "CustomerID": cid,
            "PaymentDate": "2026-11-30",
            "PaymentMode": "Cash",
            "OpeningBalanceAmount": 0,
            "MilkAmount": adv_paid,
            "VeenaPusaAmount": 0,
            "TotalAmount": adv_paid,
            "Notes": "Nov 2026 Advance Paid"
        })
        print(f"  Recorded Advance Paid for {scode}: Rs.{adv_paid}")

print("\nSUCCESS: All remaining customers' Nov 2026 deliveries, Old Dues, Veena Pusa & Advances synced!")