# نظام نقاط البيع | Point of Sale System

**Live demo:** https://eh-pos-system.pages.dev

A complete, Arabic-first (RTL) point-of-sale system for a retail shop, built with Angular 20 and Firebase (Firestore + Email/Password authentication). It runs entirely in the browser and keeps all data in Firestore, so a cashier at the till and the owner in the back office work on the same data live.

---

## Modules

| Module | What it does |
| --- | --- |
| **لوحة التحكم (Home)** | Today's sales, transactions, average basket, low-stock list, open shift and cash-drawer status. |
| **الكاشير (Cashier)** | Fast till screen: search by name/SKU/barcode, keyboard-type barcode scanner input, quantity edit, per-line discount, invoice discount, cash/card/wallet/credit payment, change calculation, hold and resume, printable receipt. |
| **سجل المبيعات (Sales)** | Search and filter past invoices, view a sale, print it again, and make returns (full or per line) with stock and balance corrections. |
| **المنتجات والأقسام (Products & categories)** | Product catalogue: name, SKU, barcode, category, unit, cost, price, min stock, active flag; category editor; printable barcode labels (Code128, generated in-app). |
| **المخزون (Stock)** | Stock on hand per product, movement history (sale/return/purchase/adjustment), manual stocktake adjustment with a reason, low-stock alerts and a reorder list. |
| **المشتريات (Purchases)** | Purchase invoices from suppliers: receive stock, update cost, record paid/remaining, purchase history. |
| **الموردون (Suppliers)** | Supplier directory with balances owed and supplier payments. |
| **العملاء والآجل (Customers & credit)** | Customer directory, credit limit and balance, credit sales, customer payments, statement of account. |
| **الورديات والخزينة (Shifts & cash drawer)** | Open a shift with an opening float, record cash in/out (expense, deposit, pickup), close the shift with a counted-cash reconciliation and expected-vs-counted difference. |
| **التقارير (Reports)** | Sales by day, by product, by category, by cashier, by payment method; profit (price vs cost); returns; purchases; stock value; date-range filters and print. |
| **المستخدمون والأدوار (Users & roles)** | Create staff logins, assign roles, deactivate users; role editor with per-permission checkboxes. |
| **الإعدادات (Settings)** | Shop name, address, phone, tax rate, currency, receipt footer, allow/deny negative stock, default minimum stock. |

## Roles and permissions

| Role | Default permissions |
| --- | --- |
| `admin` (مدير النظام) | Everything, including users, roles and settings. |
| `manager` (مدير فرع) | Everything except user management and settings. |
| `cashier` (كاشير) | Sell, returns, customers, shifts and cash drawer. |
| `stock` (أمين مخزن) | Products, stock, purchases and suppliers. |

Permissions live in Firestore (`possys_roles/{role}.perms`). The UI hides menus, routes and buttons the role cannot use, and `firestore.rules` in this repo enforces the same permission strings on the server **once it is published to the Firebase project** (Firestore -> Rules -> paste -> Publish). Until that file is published, the project's existing rules apply and the UI check is the only gate.

## Tech

- Angular 20, standalone components, signals, hash-based routing.
- Firestore for data, Firebase Auth (Email/Password).
- Code128 barcode rendering and label sheets, print styles for 80 mm receipts and A4 reports.
- Full RTL layout, responsive down to 360 px.

## Run locally

```bash
npm install
npm start            # http://localhost:4200
npm run build        # production build in dist/pos
```

## Backend setup (Firebase)

1. Create a Firebase project (Spark/free plan is enough) and add a **Web app**.
2. Put the web app config into `src/app/core/firebase-config.ts`.
3. **Authentication → Sign-in method → Email/Password → Enable.**
4. **Firestore Database → Create database** (production mode).
5. **Firestore → Rules**: paste `firestore.rules` from this repo and publish.
6. Sign in with the owner email set in `src/app/meta.ts` (`ADMIN_EMAIL`). On that first sign-in the app creates the admin profile and the four default roles. Other staff accounts are created from **المستخدمون**.

### قاعدة بيانات منفصلة لكل عميل — 5 خطوات

كل عميل بياخد مشروع Firebase لوحده، وبياناته ما بتختلطش ببيانات أي حد تاني. الخطوات بالترتيب:

1. **مشروع جديد:** من https://console.firebase.google.com → Add project. خطة Spark (مجانية) كافية للبداية. اسم المشروع زي `eh-pos-<اسم-المحل>`.
2. **تطبيق ويب:** Project settings → Your apps → Web (`</>`) → سجّل التطبيق → انسخ كائن `firebaseConfig`.
3. **التشغيل والصلاحيات:** Authentication → Sign-in method → فعّل **Email/Password**. بعدها Firestore Database → Create database (production mode).
4. **القواعد:** Firestore → Rules → الصق محتوى `firestore.rules` من الريبو ده بالحرف → Publish. (الملف بيتبني من `rules.config.json` بـ `node gen-rules.mjs` — لو عدّلت في الكونفيج، ولّد الملف من جديد والصقه.)
5. **البناء والنشر:** حط الـ`firebaseConfig` في `src/app/core/firebase-config.ts`، وغيّر `ADMIN_EMAIL` في `src/app/meta.ts` لإيميل صاحب المحل، بعدها `npm run build` وارفع `dist/pos` (Cloudflare Pages أو أي هوست ستاتيك). أول دخول بإيميل المدير بينشئ بروفايله والأدوار الافتراضية، وبعدها من **الإعدادات → تجهيز عزل المتجر** مرة واحدة عشان كل السجلات تتختم برقم المتجر.

**التحقق بعد التسليم (دقيقتين):** من متصفح تاني (من غير تسجيل دخول) جرّب قراءة `https://firestore.googleapis.com/v1/projects/<PROJECT_ID>/databases/(default)/documents/possys_products` — لازم ترجع **403**. وحساب جديد متسجل من غير بروفايل لازم ياخد 403 في القراءة والكتابة.

**ملاحظات:** الإعدادات بتتخزن في `possys_meta/settings` جوه نفس المشروع، ومفيش أي مفتاح أو سر في الكود غير `firebaseConfig` العام (اللي محمي بالقواعد). مفيش حاجة مشتركة بين عميل وعميل — لا قاعدة بيانات ولا مستخدمين ولا فواتير.

### Security rules model

`firestore.rules` is generated from `rules.config.json` by `gen-rules.mjs` (`node gen-rules.mjs`). Collections are namespaced with the `possys_` prefix:

- `possys_users/{uid}` — staff profiles (role, active). A signed-in user needs an active profile.
- `possys_roles/{role}` — permission lists per role.
- `possys_meta/settings` — shop settings; `possys_meta/counters` — receipt/invoice number sequences.
- `possys_categories`, `possys_products`, `possys_customers`, `possys_suppliers`, `possys_sales`, `possys_returns`, `possys_purchases`, `possys_stock_moves`, `possys_shifts`, `possys_cash_moves`, `possys_cust_payments`, `possys_supp_payments`.

In `firestore.rules`, reads and writes check the permission string for that action. The cross-cutting writes a sale or return makes (product stock, customer balance, sale return totals) are allowed only on the exact fields they need, so a cashier cannot change prices or rewrite history.

## Deploy (Cloudflare Pages)

`npm run build`, then upload `dist/pos` as a static site (Cloudflare Pages direct upload, Netlify, GitHub Pages, or any static host). Routing is hash-based, so no SPA rewrite rules are needed.

## Notes and limits

- **Returns and tax:** a return refunds the item value after the invoice discount, calculated in proportion to the original subtotal. Tax is not included in the refund amount. If you sell with tax and refund often, tell us and we will change the calculation.

- All data in the demo is fictional sample data.
- Barcode input is keyboard-type only (a USB/Bluetooth scanner that types into the search field); there is no camera scanning and no cash-drawer or printer driver integration.
- Receipt numbers come from a Firestore transaction, so they need a network connection.
- Staff are deactivated rather than deleted so historical sales keep their author.
