import { Injectable, computed, inject } from '@angular/core';
import { addDoc, collection, increment, writeBatch, doc, runTransaction } from 'firebase/firestore';
import { Auth } from './core/auth';
import { db } from './core/firebase';
import { Meta } from './core/meta-store';
import { Coll, audit, currentStore, type Base } from './core/store';
import { costAt, type CostRow } from './core/costs';
import { dayKey, round2, sumBy } from './core/fmt';

export interface Category extends Base { name: string }
export interface Product extends Base {
  name: string; barcode: string; sku: string; categoryId: string; unit: string;
  /** التكلفة مش هنا: بتتسجل في possys_costs (تاريخ تكلفة) عشان الكاشير ما يشوفهاش. */
  price: number; stock: number; minStock: number; active: boolean;
  /** سعر الجملة (اختياري) — بيظهر في الكاشير كسعر تاني للاختيار */
  priceWholesale?: number;
  /** صورة المنتج (dataURL مصغّرة) */
  image?: string;
  /** تاريخ انتهاء الصلاحية yyyy-mm-dd (اختياري) */
  expiry?: string;
  /** رقم الدفعة/التشغيلة */
  batch?: string;
  /** تتبّع الصلاحية مفعّل لهذا الصنف */
  trackExpiry?: boolean;
}
export interface Customer extends Base { name: string; phone: string; address: string; creditLimit: number; balance: number; notes: string }
export interface Supplier extends Base { name: string; phone: string; address: string; balance: number; notes: string }
export interface SaleItem { productId: string; name: string; qty: number; price: number; listPrice?: number; /** تكلفة وقت البيع — للسجلات القديمة بس؛ الجديد بيتحسب من تاريخ التكلفة */ cost?: number }
export interface Sale extends Base {
  no: number; date: string; at: string; shiftId: string; cashierId: string; cashierName: string;
  customerId: string; customerName: string; items: SaleItem[];
  subtotal: number; discount: number; tax: number; total: number;
  /** نوع الخصم اللي اتطبق: مبلغ أو نسبة */
  discountKind?: 'amount' | 'percent';
  /** قيمة الخصم كما أدخلها الكاشير (مبلغ أو نسبة) */
  discountInput?: number;
  /** اسم من وافق على الخصم لو عدّى الحد المسموح */
  discountApprovedBy?: string;
  cash: number; card: number; wallet: number; credit: number; change: number;
  returned?: Record<string, number>; returnedTotal?: number;
}
export interface Return extends Base {
  no: number; date: string; at: string; saleId: string; saleNo: number; shiftId: string; cashierName: string;
  customerId: string; items: SaleItem[]; total: number; method: 'cash' | 'credit';
}
export interface Purchase extends Base {
  no: number; date: string; supplierId: string; supplierName: string;
  items: { productId: string; name: string; qty: number; cost: number }[]; total: number; paid: number; note: string;
}
export interface StockMove extends Base { productId: string; productName: string; type: 'sale' | 'return' | 'purchase' | 'adjust'; qty: number; ref: string; note: string; date: string; at: string; by: string }
export interface Shift extends Base {
  no: number; status: 'open' | 'closed'; openedAt: string; openedBy: string; openedByName: string; openingCash: number;
  closedAt?: string; countedCash?: number; expectedCash?: number; diff?: number; notes?: string;
}
export interface CashMove extends Base { shiftId: string; type: 'in' | 'out'; amount: number; reason: string; at: string; date: string; byName: string }
export interface CustPayment extends Base { customerId: string; customerName: string; amount: number; method: 'cash' | 'card'; shiftId: string; date: string; at: string; note: string }
export interface SuppPayment extends Base { supplierId: string; supplierName: string; amount: number; date: string; note: string }
/** مصروف مستقل بره درج الكاشير: إيجار، كهرباء، رواتب، صيانة… */
export interface Expense extends Base {
  date: string; category: string; amount: number; note: string;
  method: 'cash' | 'bank' | 'wallet'; paidBy: string;
}

@Injectable({ providedIn: 'root' })
export class Data {
  private auth = inject(Auth);
  readonly meta = inject(Meta);
  readonly categories = new Coll<Category>('possys_categories', 'products.view');
  readonly products = new Coll<Product>('possys_products', 'products.view');
  /** تاريخ التكلفة — بيتحمّل بس لصاحب صلاحية costs.view، والكاشير ما بيشوفهوش. */
  readonly costs = new Coll<CostRow>('possys_costs', 'costs.view');
  readonly customers = new Coll<Customer>('possys_customers', 'customers.view');
  readonly suppliers = new Coll<Supplier>('possys_suppliers', 'purchases.view');
  readonly sales = new Coll<Sale>('possys_sales', 'sales.view', { field: 'date', days: 400 });
  readonly returns = new Coll<Return>('possys_returns', 'sales.view', { field: 'date', days: 400 });
  readonly purchases = new Coll<Purchase>('possys_purchases', 'purchases.view', { field: 'date', days: 400 });
  readonly moves = new Coll<StockMove>('possys_stock_moves', 'stock.view', { field: 'date', days: 120 });
  readonly shifts = new Coll<Shift>('possys_shifts', 'shifts.manage');
  readonly cashMoves = new Coll<CashMove>('possys_cash_moves', 'shifts.manage', { field: 'date', days: 400 });
  readonly custPays = new Coll<CustPayment>('possys_cust_payments', 'customers.view', { field: 'date', days: 400 });
  readonly suppPays = new Coll<SuppPayment>('possys_supp_payments', 'purchases.view', { field: 'date', days: 400 });
  readonly expenses = new Coll<Expense>('possys_expenses', 'reports.view', { field: 'date', days: 400 });

  readonly myShift = computed(() => {
    const uid = this.auth.profile()?.uid;
    return this.shifts.items().find((s) => s.status === 'open' && s.openedBy === uid);
  });
  readonly lowStock = computed(() => this.products.items().filter((p) => p.active && p.stock <= p.minStock));
  catName(id: string) { return this.categories.get(id)?.name ?? '—'; }

  private me() { const p = this.auth.profile()!; return { id: p.uid, name: p.name }; }
  private ref(coll: string, id: string) { return doc(db, 'possys_' + coll, id); }
  // كل مستند بيتكتب بختم فيه المتجر — من غير storeId القواعد بترفض البيع/المرتجع/الحركات
  private stamp() {
    const n = new Date();
    const store = currentStore.id ? { storeId: currentStore.id } : {};
    return { at: n.toISOString(), date: dayKey(n), ...store };
  }

  /** Expected cash in the drawer for a shift: opening + cash sales - cash refunds + cash in - cash out + cash collections. */
  expectedCash(s: Shift) {
    const sid = s.id;
    return round2(
      s.openingCash +
        sumBy(this.sales.items().filter((x) => x.shiftId === sid), (x) => x.cash) -
        sumBy(this.returns.items().filter((x) => x.shiftId === sid && x.method === 'cash'), (x) => x.total) +
        sumBy(this.cashMoves.items().filter((x) => x.shiftId === sid), (x) => (x.type === 'in' ? x.amount : -x.amount)) +
        sumBy(this.custPays.items().filter((x) => x.shiftId === sid && x.method === 'cash'), (x) => x.amount),
    );
  }

  async openShift(openingCash: number, openedByName?: string) {
    const no = await this.meta.next('shift');
    const m = this.me();
    const typed = (openedByName ?? '').trim();
    const id = await this.shifts.add({ no, status: 'open', openedAt: new Date().toISOString(), openedBy: m.id, openedByName: typed || m.name, openingCash });
    audit('open', 'possys_shifts', id, { no, openingCash });
  }
  async closeShift(s: Shift, counted: number, notes: string) {
    const expected = this.expectedCash(s);
    await this.shifts.update(s.id, { status: 'closed', closedAt: new Date().toISOString(), countedCash: counted, expectedCash: expected, diff: round2(counted - expected), notes });
    audit('close', 'possys_shifts', s.id, { no: s.no, expected, counted, diff: round2(counted - expected) });
  }
  async cashMove(shiftId: string, type: 'in' | 'out', amount: number, reason: string) {
    await this.cashMoves.add({ shiftId, type, amount, reason, ...this.stamp(), byName: this.me().name });
  }

  /** بيع كامل داخل معاملة واحدة: الترقيم + خصم المخزون + الفاتورة + رصيد العميل. */
  async completeSale(d: {
    items: SaleItem[]; discount: number; tax: number; cash: number; card: number; wallet?: number; credit: number; change: number;
    customer?: Customer;
    discountKind?: 'amount' | 'percent'; discountInput?: number; discountApprovedBy?: string; approvedByUid?: string; approvedAt?: string;
  }) {
    const shift = this.myShift();
    if (!shift) throw new Error('افتح وردية أولاً');
    const subtotal = round2(sumBy(d.items, (i) => i.qty * i.price));
    const total = round2(subtotal - d.discount + d.tax);
    // إجمالي أسعار القائمة قبل أي خصم (سطر أو عام) — القواعد بتتحقق منه عشان ما يبقاش فيه خصم مخفي
    const grossTotal = round2(sumBy(d.items, (i) => i.qty * (i.listPrice ?? i.price)));
    const discountTotal = round2(grossTotal - subtotal + d.discount);
    const m = this.me(), st = this.stamp();
    const id = this.sales.newId();
    const allowNeg = !!this.meta.settings()['allowNegativeStock'];
    const counterRef = doc(db, 'possys_meta', 'counters');
    const qtyBy = new Map<string, { qty: number; name: string }>();
    for (const i of d.items) { const e = qtyBy.get(i.productId) ?? { qty: 0, name: i.name }; e.qty += i.qty; qtyBy.set(i.productId, e); }
    const pids = [...qtyBy.keys()];

    const no = await runTransaction(db, async (tx) => {
      // كل القراءات الأول (شرط Firestore)، وبعدها كل الكتابات
      const cSnap = await tx.get(counterRef);
      const n = ((cSnap.data()?.['sale'] as number) ?? 0) + 1;
      const snaps = [];
      for (const pid of pids) snaps.push(await tx.get(this.ref('products', pid)));
      if (!allowNeg) {
        for (let k = 0; k < pids.length; k++) {
          const want = qtyBy.get(pids[k])!.qty;
          const have = (snaps[k].data()?.['stock'] as number) ?? 0;
          if (have < want) throw new Error(`الكمية المتاحة من «${qtyBy.get(pids[k])!.name}» هي ${have} فقط`);
        }
      }
      tx.set(counterRef, { sale: n }, { merge: true });
      tx.set(this.ref('sales', id), {
        no: n, ...st, shiftId: shift.id, cashierId: m.id, cashierName: m.name,
        customerId: d.customer?.id ?? '', customerName: d.customer?.name ?? '',
        items: d.items, subtotal, grossTotal, discountTotal, discount: d.discount, tax: d.tax, total,
        discountKind: d.discountKind ?? 'amount', discountInput: d.discountInput ?? d.discount, discountApprovedBy: d.discountApprovedBy ?? '', approvedByUid: d.approvedByUid ?? '', approvedAt: d.approvedAt ?? '',
        cash: round2(d.cash - d.change), card: d.card, wallet: round2(d.wallet ?? 0), credit: d.credit, change: d.change,
        returned: {}, returnedTotal: 0, createdAt: st.at, createdBy: m.id,
      });
      for (const [pid, e] of qtyBy) {
        tx.update(this.ref('products', pid), { stock: increment(-e.qty), updatedAt: st.at });
        tx.set(this.ref('stock_moves', this.moves.newId()), { productId: pid, productName: e.name, type: 'sale', qty: -e.qty, ref: '#' + n, note: '', ...st, by: m.name, createdAt: st.at, createdBy: m.id });
      }
      if (d.customer && d.credit > 0) tx.update(this.ref('customers', d.customer.id), { balance: increment(d.credit), updatedAt: st.at, lastMovementId: id, lastMovementKind: 'sale' });
      return n;
    });
    audit('create', 'possys_sales', id, {
      no, total, items: d.items.length,
      discount: d.discount,
      discountKind: d.discountKind ?? 'amount',
      discountInput: d.discountInput ?? d.discount,
      discountApprovedBy: d.discountApprovedBy || undefined,
      approvedByUid: d.approvedByUid || undefined,
      customer: d.customer?.name || undefined,
      cash: d.cash, card: d.card, wallet: d.wallet ?? 0, credit: d.credit,
    });
    return { id, no, total };
  }

  async returnItems(sale: Sale, lines: { item: SaleItem; qty: number }[], method: 'cash' | 'credit') {
    const shift = this.myShift();
    if (method === 'cash' && !shift) throw new Error('افتح وردية لصرف المرتجع نقداً');
    const items = lines.filter((l) => l.qty > 0).map((l) => ({ ...l.item, qty: l.qty }));
    if (!items.length) throw new Error('اختر كمية للإرجاع');
    const total = round2(sumBy(items, (i) => i.qty * i.price) * (sale.subtotal ? (sale.subtotal - sale.discount) / sale.subtotal : 1));
    const no = await this.meta.next('return');
    const m = this.me(), st = this.stamp();
    const b = writeBatch(db);
    const rid = this.returns.newId();
    b.set(this.ref('returns', rid), {
      no, ...st, saleId: sale.id, saleNo: sale.no, shiftId: shift?.id ?? '', cashierName: m.name,
      customerId: sale.customerId, items, total, method, createdAt: st.at, createdBy: m.id,
    });
    const upd: Record<string, unknown> = { returnedTotal: increment(total), updatedAt: st.at };
    for (const i of items) {
      upd['returned.' + i.productId] = increment(i.qty);
      b.update(this.ref('products', i.productId), { stock: increment(i.qty), updatedAt: st.at });
      b.set(this.ref('stock_moves', this.moves.newId()), { productId: i.productId, productName: i.name, type: 'return', qty: i.qty, ref: 'مرتجع #' + no, note: '', ...st, by: m.name, createdAt: st.at, createdBy: m.id });
    }
    b.update(this.ref('sales', sale.id), upd);
    if (method === 'credit' && sale.customerId) b.update(this.ref('customers', sale.customerId), { balance: increment(-total), updatedAt: st.at, lastMovementId: rid, lastMovementKind: 'return' });
    await b.commit();
    audit('return', 'possys_returns', rid, { no, saleNo: sale.no, total, method, items: items.map((i) => `${i.name} x${i.qty} @${i.price}`).join(' · ') });
    return { no, total };
  }

  /** التكلفة السارية للصنف في تاريخ معين (افتراضياً النهاردة). undefined = مفيش تكلفة مسجلة. */
  costOf(itemId: string, date = dayKey()) { return costAt(this.costs.items(), itemId, date); }
  /** بيسجل تكلفة جديدة للصنف بتاريخها لو اتغيرت عن السارية — ده اللي بيخلي ربح الفترة القديمة ثابت. */
  async setCost(itemId: string, cost: number, from = dayKey()) {
    const c = round2(Number(cost) || 0);
    const cur = this.costOf(itemId, from);
    if (cur !== undefined && round2(cur) === c) return;
    await this.costs.add({ itemId, cost: c, from });
  }

  async receivePurchase(d: { supplier: Supplier; items: Purchase['items']; paid: number; note: string; date: string }) {
    const total = round2(sumBy(d.items, (i) => i.qty * i.cost));
    const no = await this.meta.next('purchase');
    const m = this.me(), st = this.stamp();
    const b = writeBatch(db);
    const pid = this.purchases.newId();
    const due = round2(total - d.paid);
    b.set(this.ref('purchases', pid), {
      no, date: d.date, supplierId: d.supplier.id, supplierName: d.supplier.name, items: d.items, total, paid: d.paid, due, note: d.note,
      createdAt: st.at, createdBy: m.id,
    });
    for (const i of d.items) {
      b.update(this.ref('products', i.productId), { stock: increment(i.qty), updatedAt: st.at });
      b.set(this.ref('stock_moves', this.moves.newId()), { productId: i.productId, productName: i.name, type: 'purchase', qty: i.qty, ref: 'شراء #' + no, note: d.supplier.name, date: d.date, at: st.at, by: m.name, createdAt: st.at, createdBy: m.id });
    }
    if (due !== 0) b.update(this.ref('suppliers', d.supplier.id), { balance: increment(due), updatedAt: st.at, lastMovementId: pid, lastMovementKind: 'purchase' });
    await b.commit();
    // تكلفة الشراء بتتسجل بتاريخ الفاتورة، مش بتتكتب على مستند الصنف
    for (const i of d.items) await this.setCost(i.productId, i.cost, d.date);
    return { no, total };
  }

  async adjustStock(p: Product, counted: number, note: string) {
    const diff = counted - p.stock;
    const m = this.me(), st = this.stamp();
    const b = writeBatch(db);
    b.update(this.ref('products', p.id), { stock: increment(diff), updatedAt: st.at });
    b.set(this.ref('stock_moves', this.moves.newId()), { productId: p.id, productName: p.name, type: 'adjust', qty: diff, ref: 'جرد', note, ...st, by: m.name, createdAt: st.at, createdBy: m.id });
    await b.commit();
  }

  async addExpense(d: { date: string; category: string; amount: number; note: string; method: 'cash' | 'bank' | 'wallet' }) {
    const st = this.stamp(), m = this.me();
    const id = await this.expenses.add({ date: d.date, category: d.category, amount: round2(d.amount), note: d.note, method: d.method, paidBy: m.name }, undefined, { category: d.category, amount: round2(d.amount), method: d.method });
    return st;
  }
  async updateExpense(id: string, d: { date: string; category: string; amount: number; note: string; method: 'cash' | 'bank' | 'wallet' }) {
    const before = this.expenses.get(id);
    const changes: Record<string, unknown> = {};
    if (before && before.category !== d.category) changes['البند'] = `${before.category} → ${d.category}`;
    if (before && Number(before.amount) !== round2(d.amount)) changes['المبلغ'] = `${before.amount} → ${round2(d.amount)}`;
    if (before && (before.note ?? '') !== (d.note ?? '')) changes['البيان'] = 'اتغيّر';
    await this.expenses.update(id, { date: d.date, category: d.category, amount: round2(d.amount), note: d.note, method: d.method }, changes);
  }
  async removeExpense(id: string) {
    const e = this.expenses.get(id);
    await this.expenses.remove(id, { category: e?.category, amount: e?.amount });
  }

  async collectFromCustomer(c: Customer, amount: number, method: 'cash' | 'card', note: string) {
    const shift = this.myShift();
    if (method === 'cash' && !shift) throw new Error('افتح وردية لاستلام النقدية');
    const st = this.stamp(), m = this.me();
    const b = writeBatch(db);
    const pid = this.custPays.newId();
    b.set(this.ref('cust_payments', pid), { customerId: c.id, customerName: c.name, amount, method, shiftId: shift?.id ?? '', ...st, note, createdAt: st.at, createdBy: m.id });
    b.update(this.ref('customers', c.id), { balance: increment(-amount), updatedAt: st.at, lastMovementId: pid, lastMovementKind: 'payment' });
    await b.commit();
    audit('collect', 'possys_cust_payments', pid, { customer: c.name, amount, method });
  }
  async payToSupplier(s: Supplier, amount: number, note: string) {
    const st = this.stamp(), m = this.me();
    const b = writeBatch(db);
    const sid = this.suppPays.newId();
    b.set(this.ref('supp_payments', sid), { supplierId: s.id, supplierName: s.name, amount, ...st, note, createdAt: st.at, createdBy: m.id });
    b.update(this.ref('suppliers', s.id), { balance: increment(-amount), updatedAt: st.at, lastMovementId: sid, lastMovementKind: 'supp_payment' });
    await b.commit();
  }
}
