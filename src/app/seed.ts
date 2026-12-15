import { collection, doc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './core/firebase';
import { dayKey, round2 } from './core/fmt';
import { Coll, ISOLATION_ON, currentStore } from './core/store';
import { Data } from './data';
import { PREFIX } from './meta';

/**
 * Demo data for showing the system to a client.
 * Every record it writes carries `demo: true`, and "حذف البيانات التجريبية" removes exactly
 * those records again - nothing a real user entered is touched.
 */
const ago = (days: number, h = 12, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(h, m, 0, 0);
  return d;
};
const at = (days: number, h = 12, m = 0) => ago(days, h, m).toISOString();
const day = (days: number) => dayKey(ago(days));

export const demoColls = (d: Data): Coll<any>[] => [
  d.categories, d.products, d.customers, d.suppliers, d.sales, d.returns,
  d.purchases, d.moves, d.shifts, d.cashMoves, d.custPays, d.suppPays,
];

export const demoCount = (d: Data) => d.products.items().filter((p: any) => p.demo).length;

export const demoTotal = (d: Data) => demoColls(d).reduce((n, c) => n + (c.items() as any[]).filter((x) => x.demo).length, 0);

/** يمسح كل السجلات التجريبية. يتخطى أي سجل ترفضه القواعد ويستمر، ويرجع عدد ما مُسح وما فشل. */
export async function clearDemo(d: Data, onProgress?: (done: number, total: number) => void) {
  const all: { c: Coll<any>; id: string }[] = [];
  for (const c of demoColls(d)) {
    let docs: { id: string; data: any }[] = [];
    try { docs = await c.allDocs(); } catch { docs = (c.items() as any[]).map((x) => ({ id: x.id, data: x })); }
    for (const doc of docs) if (doc.data?.demo) all.push({ c, id: doc.id });
  }
  const total = all.length;
  let n = 0;
  let failed = 0;
  for (let i = 0; i < all.length; i += 12) {
    const chunk = all.slice(i, i + 12);
    const res = await Promise.allSettled(chunk.map((x) => x.c.remove(x.id)));
    for (const r of res) { if (r.status === 'fulfilled') n++; else failed++; }
    onProgress?.(Math.min(i + 12, total), total);
  }
  return { deleted: n, failed, total };
}

const CATS = [
  ['cat-groc', 'بقالة جافة'],
  ['cat-dairy', 'ألبان وأجبان'],
  ['cat-drink', 'مشروبات'],
  ['cat-clean', 'منظفات'],
  ['cat-bake', 'مخبوزات'],
] as const;

const PRODS: [string, string, string, string, string, string, number, number, number, number][] = [
  // id, name, sku, barcode, categoryId, unit, cost, price, stock, minStock
  ['p-rice', 'أرز مصري فاخر ١ كجم', 'SKU-1001', '6221031450013', 'cat-groc', 'كيس', 22, 29, 40, 10],
  ['p-sugar', 'سكر أبيض ١ كجم', 'SKU-1002', '6221031450020', 'cat-groc', 'كيس', 24, 31, 8, 12],
  ['p-oil', 'زيت عافية ١ لتر', 'SKU-1003', '6221031450037', 'cat-groc', 'زجاجة', 58, 72, 24, 8],
  ['p-pasta', 'مكرونة إسباجتي ٤٠٠ جم', 'SKU-1004', '6221031450044', 'cat-groc', 'كيس', 9, 13, 60, 15],
  ['p-milk', 'لبن جهينة ١ لتر', 'SKU-2001', '6221031450051', 'cat-dairy', 'كرتونة', 30, 37, 18, 6],
  ['p-cheese', 'جبنة بيضاء ٥٠٠ جم', 'SKU-2002', '6221031450068', 'cat-dairy', 'علبة', 44, 56, 12, 5],
  ['p-yogurt', 'زبادي طبيعي ١٠٠ جم', 'SKU-2003', '6221031450075', 'cat-dairy', 'كوب', 4, 6, 50, 20],
  ['p-water', 'مياه معدنية ١.٥ لتر', 'SKU-3001', '6221031450082', 'cat-drink', 'زجاجة', 5, 8, 96, 24],
  ['p-juice', 'عصير مانجو ١ لتر', 'SKU-3002', '6221031450099', 'cat-drink', 'كرتونة', 18, 24, 30, 10],
  ['p-soap', 'صابون غسيل ٢.٥ كجم', 'SKU-4001', '6221031450105', 'cat-clean', 'عبوة', 65, 82, 15, 5],
  ['p-bread', 'خبز فينو (٥ أرغفة)', 'SKU-5001', '6221031450112', 'cat-bake', 'كيس', 6, 9, 25, 10],
];

const CUSTS: [string, string, string, string, number, number][] = [
  ['c-1', 'محمد عبد الرحمن', '01001234567', 'شارع الجمهورية، المنصورة', 2000, 145.5],
  ['c-2', 'سارة إبراهيم', '01109876543', 'شارع الجيش، طنطا', 1000, 0],
  ['c-3', 'محمود السيد', '01223334455', 'المعادي، القاهرة', 500, 320],
  ['c-4', 'نادية فتحي', '01555667788', 'سيدي جابر، الإسكندرية', 0, 0],
];

const SUPPS: [string, string, string, string, number][] = [
  ['s-1', 'شركة النيل للتوزيع', '0223456789', 'المنطقة الصناعية، العبور', 1250],
  ['s-2', 'مخازن الدلتا للألبان', '0402223344', 'طنطا', 0],
  ['s-3', 'مؤسسة الأمانة للمنظفات', '0233445566', 'شبرا الخيمة', 480],
];

export async function seedDemo(d: Data, byName: string) {
  const demo = true;
  const put = (c: Coll<any>, id: string, rec: Record<string, unknown>) =>
    c.set(id, { ...rec, demo, createdAt: at(30, 9), createdBy: 'demo-seed' });

  for (const [id, name] of CATS) await put(d.categories, id, { name });
  for (const [id, name, sku, barcode, categoryId, unit, cost, price, stock, minStock] of PRODS) {
    await put(d.products, id, { name, sku, barcode, categoryId, unit, price, stock, minStock, active: true });
    // التكلفة بتتسجل في تاريخ التكلفة بتاريخ افتتاحي (مش على مستند الصنف)
    if (cost > 0) await d.costs.add({ itemId: id, cost, from: day(30) });
  }
  // Balances are never written as a plain field: each one is recorded as an admin adjustment
  // (possys_balance_moves) in the same batch, which is the only way the rules accept a change.
  for (const [id, name, phone, address, creditLimit] of CUSTS) {
    await put(d.customers, id, { name, phone, address, creditLimit, balance: 0, notes: '' });
  }
  for (const [id, name, phone, address] of SUPPS) {
    await put(d.suppliers, id, { name, phone, address, balance: 0, notes: '' });
  }
  const bal = writeBatch(db);
  const st0 = currentStore.id ? { storeId: currentStore.id } : {};
  for (const [id, , , , , balance] of CUSTS) {
    if (!balance) continue;
    bal.set(doc(db, PREFIX + '_balance_moves', 'bm-' + id), { customerId: id, amount: balance, reason: 'رصيد افتتاحي (بيانات تجريبية)', demo, createdAt: at(30, 9), createdBy: 'demo-seed', ...st0 });
    bal.update(d.customers.ref(id), { balance, lastMovementId: 'bm-' + id, lastMovementKind: 'adjust', updatedAt: at(30, 9) });
  }
  for (const [id, , , , balance] of SUPPS) {
    if (!balance) continue;
    bal.set(doc(db, PREFIX + '_balance_moves', 'bm-' + id), { supplierId: id, amount: balance, reason: 'رصيد افتتاحي (بيانات تجريبية)', demo, createdAt: at(30, 9), createdBy: 'demo-seed', ...st0 });
    bal.update(d.suppliers.ref(id), { balance, lastMovementId: 'bm-' + id, lastMovementKind: 'adjust', updatedAt: at(30, 9) });
  }
  await bal.commit();

  // Two closed shifts, so the cash-drawer and shift reports have history.
  const shifts = [
    { id: 'sh-2', no: 2, date: 1, open: 1000 },
    { id: 'sh-1', no: 1, date: 2, open: 800 },
  ];
  const shiftCash: Record<string, number> = { 'sh-1': 0, 'sh-2': 0 };

  // Sales: a few invoices per shift, mixed cash / card / credit.
  type Line = { id: string; qty: number };
  const sales: { id: string; no: number; shift: string; days: number; h: number; cust: string; method: 'cash' | 'card' | 'credit'; lines: Line[] }[] = [
    { id: 'sale-1', no: 1, shift: 'sh-1', days: 2, h: 11, cust: 'c-1', method: 'cash', lines: [{ id: 'p-rice', qty: 2 }, { id: 'p-oil', qty: 1 }, { id: 'p-water', qty: 6 }] },
    { id: 'sale-2', no: 2, shift: 'sh-1', days: 2, h: 13, cust: '', method: 'card', lines: [{ id: 'p-milk', qty: 2 }, { id: 'p-cheese', qty: 1 }, { id: 'p-bread', qty: 2 }] },
    { id: 'sale-3', no: 3, shift: 'sh-1', days: 2, h: 16, cust: 'c-3', method: 'credit', lines: [{ id: 'p-soap', qty: 1 }, { id: 'p-sugar', qty: 3 }] },
    { id: 'sale-4', no: 4, shift: 'sh-2', days: 1, h: 10, cust: '', method: 'cash', lines: [{ id: 'p-juice', qty: 3 }, { id: 'p-yogurt', qty: 10 }] },
    { id: 'sale-5', no: 5, shift: 'sh-2', days: 1, h: 14, cust: 'c-2', method: 'cash', lines: [{ id: 'p-pasta', qty: 4 }, { id: 'p-rice', qty: 1 }, { id: 'p-water', qty: 12 }] },
    { id: 'sale-6', no: 6, shift: 'sh-2', days: 1, h: 18, cust: '', method: 'card', lines: [{ id: 'p-milk', qty: 1 }, { id: 'p-bread', qty: 3 }] },
  ];

  for (const s of sales) {
    const items = s.lines.map((l) => {
      const p = PRODS.find((x) => x[0] === l.id)!;
      return { productId: p[0], name: p[1], qty: l.qty, price: p[7], cost: p[6] };
    });
    const subtotal = round2(items.reduce((n, i) => n + i.qty * i.price, 0));
    const total = subtotal;
    const cash = s.method === 'cash' ? total : 0;
    const card = s.method === 'card' ? total : 0;
    const credit = s.method === 'credit' ? total : 0;
    const cust = CUSTS.find((c) => c[0] === s.cust);
    if (s.method === 'cash') shiftCash[s.shift] = round2(shiftCash[s.shift] + total);
    await put(d.sales, s.id, {
      no: s.no, date: day(s.days), at: at(s.days, s.h), shiftId: s.shift,
      cashierId: 'demo-cashier', cashierName: byName,
      customerId: s.cust, customerName: cust ? cust[1] : '',
      items, subtotal, discount: 0, tax: 0, total,
      cash, card, credit, change: 0, returned: {}, returnedTotal: 0,
    });
    for (const i of items) {
      await put(d.moves, 'mv-' + s.id + '-' + i.productId, {
        productId: i.productId, productName: i.name, type: 'sale', qty: -i.qty,
        ref: '#' + s.no, note: '', date: day(s.days), at: at(s.days, s.h), by: byName,
      });
    }
  }

  // Purchases from two suppliers.
  const purchases = [
    { id: 'pur-1', no: 1, days: 3, supp: 's-1', paid: 500, lines: [{ id: 'p-rice', qty: 20, cost: 22 }, { id: 'p-sugar', qty: 15, cost: 24 }] },
    { id: 'pur-2', no: 2, days: 1, supp: 's-2', paid: 0, lines: [{ id: 'p-milk', qty: 24, cost: 30 }, { id: 'p-yogurt', qty: 40, cost: 4 }] },
  ];
  for (const p of purchases) {
    const items = p.lines.map((l) => ({ productId: l.id, name: PRODS.find((x) => x[0] === l.id)![1], qty: l.qty, cost: l.cost }));
    const total = round2(items.reduce((n, i) => n + i.qty * i.cost, 0));
    const sup = SUPPS.find((s) => s[0] === p.supp)!;
    await put(d.purchases, p.id, {
      no: p.no, date: day(p.days), supplierId: sup[0], supplierName: sup[1], items, total, paid: p.paid, note: '',
    });
  }

  for (const sh of shifts) {
    const expected = round2(sh.open + shiftCash[sh.id]);
    await put(d.shifts, sh.id, {
      no: sh.no, status: 'closed', openedAt: at(sh.date, 9), openedBy: 'demo-cashier', openedByName: byName,
      openingCash: sh.open, closedAt: at(sh.date, 22), countedCash: expected, expectedCash: expected, diff: 0, notes: '',
    });
  }

  await put(d.custPays, 'cp-1', {
    customerId: 'c-3', customerName: 'محمود السيد', amount: 100, method: 'cash', shiftId: 'sh-2',
    date: day(1), at: at(1, 12), note: 'دفعة من الحساب',
  });
  await put(d.suppPays, 'sp-1', {
    supplierId: 's-1', supplierName: 'شركة النيل للتوزيع', amount: 500, date: day(2), at: at(2, 12), note: 'سداد جزء من المستحق',
  });
  await put(d.cashMoves, 'cm-1', {
    shiftId: 'sh-2', type: 'out', amount: 60, reason: 'مصاريف نقل', at: at(1, 15), date: day(1), byName,
  });

  // الأرقام تكمل من أكبر رقم موجود فعلاً، مش من رقم ثابت: الديمو يفضل زي ما هو، وأي فاتورة
  // حقيقية اتكتبت قبل إعادة الضبط بيفضل رقمها واللي بعدها يكمل من غير تكرار.
  const counters: Record<string, number> = { sale: 6, return: 0, purchase: 2, shift: 2 };
  const maxNo = (docs: { data: () => Record<string, unknown> }[], floor: number) =>
    docs.reduce((m, x) => Math.max(m, Number(x.data()['no']) || 0), floor);
  try {
    const scoped = ISOLATION_ON && currentStore.id ? [where('storeId', '==', currentStore.id)] : [];
    const [sl, rt, pu, sh] = await Promise.all([
      getDocs(query(collection(db, PREFIX + '_sales'), ...scoped)),
      getDocs(query(collection(db, PREFIX + '_returns'), ...scoped)),
      getDocs(query(collection(db, PREFIX + '_purchases'), ...scoped)),
      getDocs(query(collection(db, PREFIX + '_shifts'), ...scoped)),
    ]);
    counters['sale'] = maxNo(sl.docs, counters['sale']);
    counters['return'] = maxNo(rt.docs, counters['return']);
    counters['purchase'] = maxNo(pu.docs, counters['purchase']);
    counters['shift'] = maxNo(sh.docs, counters['shift']);
  } catch {
    // القراءة اترفضت أو النت قطع: أرقام الديمو كافية والعداد هيكمل منها
  }
  await setDoc(doc(db, PREFIX + '_meta', 'counters'), counters, { merge: true });
  return sales.length;
}

/** زر «إعادة ضبط الديمو»: يمسح السجلات التجريبية ثم يحمّلها من جديد. */
export async function resetDemo(d: Data, byName: string, onProgress?: (done: number, total: number) => void) {
  const cleared = await clearDemo(d, onProgress);
  const products = await seedDemo(d, byName);
  return { cleared, products };
}
