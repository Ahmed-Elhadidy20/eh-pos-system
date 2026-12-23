import type { DemoState } from './demo';
import { DEFAULT_ROLES } from '../meta';

/**
 * بيانات الديمو الجاهزة للكاشير — في الذاكرة بس، مفيش أي كتابة على السيرفر.
 * نفس شكل السجلات اللي الشاشات بتقراها، عشان الديمو يبان متجر شغال ببياناته.
 */

const ago = (days: number, h = 12, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(h, m, 0, 0);
  return d;
};
const day = (days: number) => {
  const d = ago(days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const at = (days: number, h = 12, m = 0) => ago(days, h, m).toISOString();
const round2 = (n: number) => Math.round(n * 100) / 100;

const CATS: [string, string][] = [
  ['cat-groc', 'بقالة جافة'],
  ['cat-dairy', 'ألبان وأجبان'],
  ['cat-drink', 'مشروبات'],
  ['cat-clean', 'منظفات'],
  ['cat-bake', 'مخبوزات'],
];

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

export function buildPosDemo(): DemoState {
  const rows: Record<string, any[]> = {};
  const push = (coll: string, rec: Record<string, any>) => (rows['possys_' + coll] ??= []).push(rec);
  const base = { demo: true, createdAt: at(30, 9), createdBy: 'demo-seed' };
  const by = 'مدير (ديمو)';

  for (const [id, name] of CATS) push('categories', { id, name, ...base });
  for (const [id, name, sku, barcode, categoryId, unit, cost, price, stock, minStock] of PRODS) {
    push('products', { id, name, sku, barcode, categoryId, unit, price, stock, minStock, active: true, ...base });
    push('costs', { id: 'cost-' + id, itemId: id, cost, from: day(30), ...base });
  }
  for (const [id, name, phone, address, creditLimit, balance] of CUSTS) {
    push('customers', { id, name, phone, address, creditLimit, balance, notes: '', ...base });
  }
  for (const [id, name, phone, address, balance] of SUPPS) {
    push('suppliers', { id, name, phone, address, balance, notes: '', ...base });
  }

  // ورديتين مقفولتين للتاريخ + وردية مفتوحة باسم الديمو، عشان الكاشير يبيع من أول لحظة.
  push('shifts', { id: 'sh-2', no: 2, status: 'closed', openedAt: at(1, 9), openedBy: 'demo-cashier', openedByName: by, openingCash: 1000, closedAt: at(1, 22), countedCash: 1000, expectedCash: 1000, diff: 0, notes: '', ...base });
  push('shifts', { id: 'sh-1', no: 1, status: 'closed', openedAt: at(2, 9), openedBy: 'demo-cashier', openedByName: by, openingCash: 800, closedAt: at(2, 22), countedCash: 800, expectedCash: 800, diff: 0, notes: '', ...base });
  push('shifts', { id: 'sh-3', no: 3, status: 'open', openedAt: at(0, 9), openedBy: 'demo-admin', openedByName: by, openingCash: 500, ...base });

  type Line = { id: string; qty: number };
  const sales: { id: string; no: number; shift: string; days: number; h: number; cust: string; method: 'cash' | 'card' | 'credit'; lines: Line[] }[] = [
    { id: 'sale-1', no: 1, shift: 'sh-1', days: 2, h: 11, cust: 'c-1', method: 'cash', lines: [{ id: 'p-rice', qty: 2 }, { id: 'p-oil', qty: 1 }, { id: 'p-water', qty: 6 }] },
    { id: 'sale-2', no: 2, shift: 'sh-1', days: 2, h: 13, cust: '', method: 'card', lines: [{ id: 'p-milk', qty: 2 }, { id: 'p-cheese', qty: 1 }, { id: 'p-bread', qty: 2 }] },
    { id: 'sale-3', no: 3, shift: 'sh-1', days: 2, h: 16, cust: 'c-3', method: 'credit', lines: [{ id: 'p-soap', qty: 1 }, { id: 'p-sugar', qty: 3 }] },
    { id: 'sale-4', no: 4, shift: 'sh-2', days: 1, h: 10, cust: '', method: 'cash', lines: [{ id: 'p-juice', qty: 3 }, { id: 'p-yogurt', qty: 10 }] },
    { id: 'sale-5', no: 5, shift: 'sh-2', days: 1, h: 14, cust: 'c-2', method: 'cash', lines: [{ id: 'p-pasta', qty: 4 }, { id: 'p-rice', qty: 1 }, { id: 'p-water', qty: 12 }] },
    { id: 'sale-6', no: 6, shift: 'sh-2', days: 1, h: 18, cust: '', method: 'card', lines: [{ id: 'p-milk', qty: 1 }, { id: 'p-bread', qty: 3 }] },
    // بيعة النهاردة على الوردية المفتوحة: لوحة التحكم تبان شغالة من أول لحظة
    { id: 'sale-7', no: 7, shift: 'sh-3', days: 0, h: 11, cust: '', method: 'cash', lines: [{ id: 'p-water', qty: 4 }, { id: 'p-cheese', qty: 1 }, { id: 'p-bread', qty: 2 }] },
  ];

  for (const s of sales) {
    const items = s.lines.map((l) => {
      const p = PRODS.find((x) => x[0] === l.id)!;
      return { productId: p[0], name: p[1], qty: l.qty, price: p[7] };
    });
    const subtotal = round2(items.reduce((n, i) => n + i.qty * i.price, 0));
    const total = subtotal;
    const cust = CUSTS.find((c) => c[0] === s.cust);
    push('sales', {
      id: s.id, no: s.no, date: day(s.days), at: at(s.days, s.h), shiftId: s.shift,
      cashierId: 'demo-cashier', cashierName: by,
      customerId: s.cust, customerName: cust ? cust[1] : '',
      items, subtotal, grossTotal: subtotal, discountTotal: 0, discount: 0, tax: 0, total,
      discountKind: 'amount', discountInput: 0,
      cash: s.method === 'cash' ? total : 0, card: s.method === 'card' ? total : 0, wallet: 0,
      credit: s.method === 'credit' ? total : 0, change: 0, returned: {}, returnedTotal: 0, ...base,
    });
    for (const i of items) {
      push('stock_moves', {
        id: 'mv-' + s.id + '-' + i.productId, productId: i.productId, productName: i.name, type: 'sale', qty: -i.qty,
        ref: '#' + s.no, note: '', date: day(s.days), at: at(s.days, s.h), by: by, ...base,
      });
    }
  }

  // مرتجع واحد على أول فاتورة
  push('returns', {
    id: 'ret-1', no: 1, date: day(2), at: at(2, 17), saleId: 'sale-1', saleNo: 1, shiftId: 'sh-1', cashierName: by,
    customerId: 'c-1', items: [{ productId: 'p-oil', name: 'زيت عافية ١ لتر', qty: 1, price: 72 }], total: 72, method: 'cash', ...base,
  });

  const purchases = [
    { id: 'pur-1', no: 1, days: 3, supp: 's-1', paid: 500, lines: [{ id: 'p-rice', qty: 20, cost: 22 }, { id: 'p-sugar', qty: 15, cost: 24 }] },
    { id: 'pur-2', no: 2, days: 1, supp: 's-2', paid: 0, lines: [{ id: 'p-milk', qty: 24, cost: 30 }, { id: 'p-yogurt', qty: 40, cost: 4 }] },
  ];
  for (const p of purchases) {
    const items = p.lines.map((l) => ({ productId: l.id, name: PRODS.find((x) => x[0] === l.id)![1], qty: l.qty, cost: l.cost }));
    const total = round2(items.reduce((n, i) => n + i.qty * i.cost, 0));
    const sup = SUPPS.find((s) => s[0] === p.supp)!;
    push('purchases', { id: p.id, no: p.no, date: day(p.days), supplierId: sup[0], supplierName: sup[1], items, total, paid: p.paid, due: round2(total - p.paid), note: '', ...base });
    for (const i of items) {
      push('stock_moves', {
        id: 'mv-' + p.id + '-' + i.productId, productId: i.productId, productName: i.name, type: 'purchase', qty: i.qty,
        ref: 'شراء #' + p.no, note: sup[1], date: day(p.days), at: at(p.days, 10), by: by, ...base,
      });
    }
  }

  push('cust_payments', { id: 'cp-1', customerId: 'c-3', customerName: 'محمود السيد', amount: 100, method: 'cash', shiftId: 'sh-2', date: day(1), at: at(1, 12), note: 'دفعة من الحساب', ...base });
  push('supp_payments', { id: 'sp-1', supplierId: 's-1', supplierName: 'شركة النيل للتوزيع', amount: 500, date: day(2), at: at(2, 12), note: 'سداد جزء من المستحق', ...base });
  push('cash_moves', { id: 'cm-1', shiftId: 'sh-2', type: 'out', amount: 60, reason: 'مصاريف نقل', at: at(1, 15), date: day(1), byName: by, ...base });
  push('expenses', { id: 'ex-1', date: day(1), category: 'نقل', amount: 60, note: 'مصاريف نقل بضاعة', method: 'cash', paidBy: by, ...base });
  push('expenses', { id: 'ex-2', date: day(4), category: 'كهرباء', amount: 320, note: 'فاتورة الشهر', method: 'bank', paidBy: by, ...base });

  for (const [id, r] of Object.entries(DEFAULT_ROLES)) {
    push('roles', { id, name: r.name, perms: r.perms, system: true, ...base });
  }
  push('users', { id: 'demo-admin', uid: 'demo-admin', name: 'مدير (ديمو)', email: 'admin@demo.local', username: null, role: 'admin', active: true, phone: '', ...base });
  push('users', { id: 'demo-cashier', uid: 'demo-cashier', name: 'كاشير (ديمو)', email: 'cashier@demo.local', username: 'cashier', role: 'cashier', active: true, phone: '', ...base });

  return {
    rows,
    settings: {
      storeName: 'سوبر ماركت النور',
      phone: '01001234567',
      address: 'شارع الجمهورية، المنصورة',
      receiptFooter: 'شكراً لتعاملكم معنا',
      allowNegativeStock: false,
    },
    counters: { sale: 7, return: 1, purchase: 2, shift: 3 },
  };
}
