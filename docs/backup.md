# النسخ الاحتياطي اليدوي (خطة Spark المجانية)

Firestore على الخطة المجانية لا يوفّر تصديراً من الكونسول (التصدير يحتاج Bucket + Blaze)، فالناسخة اليدوية بتتعمل بسحب البيانات من الـ REST API بحساب المدير وحفظها ملفات JSON.

## خطوتان أسبوعياً
1. شغّل السكربت `python3 tools/backup.py` واكتب بريد المدير وكلمة المرور، هيعمل مجلد `backup-YYYY-MM-DD/` فيه ملف JSON لكل مجموعة.
2. انقل المجلد لمكان خارج الجهاز (Drive أو غيره) واحتفظ بآخر 4 نسخ على الأقل.

## السكربت
```python
#!/usr/bin/env python3
"""نسخة احتياطية كاملة. التشغيل: python3 tools/backup.py"""
import json, os, getpass, urllib.request, urllib.error
from datetime import date

KEY = "PUT_WEB_API_KEY_HERE"          # من firebase-config.ts
PROJECT = "eh-pos-system"
COLLECTIONS = [
    "possys_categories", "possys_products", "possys_customers", "possys_suppliers",
    "possys_sales", "possys_returns", "possys_purchases", "possys_stock_moves",
    "possys_shifts", "possys_cash_moves", "possys_cust_payments", "possys_supp_payments",
    "possys_users", "possys_roles", "possys_meta", "possys_items",
]

def post(url, data):
    req = urllib.request.Request(url, data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req).read())

def main():
    email = input("بريد المدير: ").strip()
    pw = getpass.getpass("كلمة المرور: ")
    tok = post(f"https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key={KEY}",
               {"email": email, "password": pw, "returnSecureToken": True})["idToken"]
    out = f"backup-{date.today().isoformat()}"
    os.makedirs(out, exist_ok=True)
    base = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
    for c in COLLECTIONS:
        docs, page = [], ""
        while True:
            url = f"{base}/{c}?pageSize=300" + (f"&pageToken={page}" if page else "")
            req = urllib.request.Request(url, headers={"Authorization": "Bearer " + tok})
            try:
                r = json.loads(urllib.request.urlopen(req).read())
            except urllib.error.HTTPError as e:
                print(f"  {c}: تخطي ({e.code})"); break
            docs += r.get("documents", [])
            page = r.get("nextPageToken", "")
            if not page: break
        with open(os.path.join(out, c + ".json"), "w", encoding="utf-8") as f:
            json.dump(docs, f, ensure_ascii=False)
        print(f"  {c}: {len(docs)} مستند")
    print("تم الحفظ في", out)

if __name__ == "__main__":
    main()
```

## استرجاع
الاسترجاع على Spark يدوي: خد `fields` من كل مستند في ملف JSON واكتبه على نفس مساره بـ PATCH مع توكن مدير.
لو حصلت كارثة كبيرة، الأسرع إعادة زرع البيانات ثم استرجاع المبيعات والفواتير فقط (أهم حاجة) بنفس الطريقة.
