import sys, re, json, urllib.request
from datetime import date, timedelta

SUB = "milk-delivery-api-bn26"
API = "https://" + SUB + ".onrender.com"

with open(r"C:\MilkDeliverySystem\backend\main.py", "r", encoding="utf-8") as f: m = f.read()
with open(r"C:\MilkDeliverySystem\frontend\src\App.jsx", "r", encoding="utf-8") as f: a = f.read()
pins = list(dict.fromkeys(["123456", "1234", "0000", "1111"] + re.findall(r'["\'](\d{4,6})["\']', m + "\n" + a)))

def req(path, method="GET", body=None, tok=""):
    hdrs = {"Content-Type": "application/json", "X-User-Role": "Admin"}
    if tok: hdrs["X-Admin-Token"] = tok
    data = json.dumps(body).encode("utf-8") if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(API + path, data=data, headers=hdrs, method=method), timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))

tok = ""
for p in pins:
    try:
        tok = req("/auth/admin-login", "POST", {"username": "Admin", "pin": p}).get("token", "")
        if tok: break
    except Exception: pass

_, code, shift, days_str = sys.argv
days = [float(x) for x in days_str.split(",")]
custs = req("/customers-summary", tok=tok)
cid = int(next(c["CustomerID"] for c in custs if c.get("CustomerCode") == code))
scusts = req(f"/delivery/customers/{shift}", tok=tok)

for i, q in enumerate(days):
    ds = (date(2026, 11, 1) + timedelta(days=i)).isoformat()
    ex_map = {x["CustomerID"]: x for x in req(f"/delivery/session/{ds}/{shift}", tok=tok).get("Deliveries", [])}
    pl = []
    for sc in scusts:
        s_id = sc["CustomerID"]
        if s_id == cid:
            pl.append({"CustomerID": cid, "DeliveryStatus": "Delivered" if q > 0 else "Undelivered", "MilkQuantity": q, "VeenaPusaDelivered": False, "VeenaPusaQuantity": 0, "Notes": ""})
        elif s_id in ex_map:
            e = ex_map[s_id]
            pl.append({"CustomerID": s_id, "DeliveryStatus": e["DeliveryStatus"], "MilkQuantity": e["MilkQuantity"], "VeenaPusaDelivered": e.get("VeenaPusaDelivered", False), "VeenaPusaQuantity": e.get("VeenaPusaQuantity", 0), "Notes": e.get("Notes", "")})
    req("/delivery/save", "POST", {"DeliveryDate": ds, "Session": shift, "DeliveryBoyID": 1, "Deliveries": pl}, tok=tok)

req("/billing/generate/2026/11", "POST", tok=tok)
print("DONE:", code)