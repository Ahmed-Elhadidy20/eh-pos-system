import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, collection, addDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'demo-eh',
  firestore: { rules: readFileSync('/tmp/emu/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
});

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'possys_users/admin1'), { role: 'admin', active: true, storeId: 'main', name: 'Admin' });
  await setDoc(doc(db, 'possys_users/cash1'), { role: 'cashier', active: true, storeId: 'main', name: 'Cashier' });
  await setDoc(doc(db, 'possys_users/other1'), { role: 'admin', active: true, storeId: 'other', name: 'Other' });
  await setDoc(doc(db, 'possys_roles/cashier'), { perms: ['products.view', 'products.edit', 'sales.create', 'sales.view'] });
  await setDoc(doc(db, 'possys_stores/main'), { name: 'Main', members: { admin1: 'admin', cash1: 'cashier' } });
  await setDoc(doc(db, 'possys_stores/other'), { name: 'Other', members: { other1: 'admin' } });
  await setDoc(doc(db, 'possys_products/p1'), { name: 'خبز', storeId: 'main', price: 10, stock: 5, active: true });
  await setDoc(doc(db, 'possys_products/legacy'), { name: 'قديم', price: 1, stock: 1, active: true });
  await setDoc(doc(db, 'possys_sales/s0'), { storeId: 'main', total: 5, date: '2026-12-12' });
  await setDoc(doc(db, 'possys_meta/settings'), { storeName: 'Main', maxDiscountPercent: 10, storeId: 'main' });
});

const admin = env.authenticatedContext('admin1', { email: 'elhaddidiahmed@gmail.com' }).firestore();
const cash = env.authenticatedContext('cash1', { email: 'cash1@ehpos.app' }).firestore();
const outsider = env.authenticatedContext('outsider', { email: 'x@y.com' }).firestore();
const other = env.authenticatedContext('other1', { email: 'other@ehpos.app' }).firestore();

const rows = [];
async function t(name, expectOk, fn) {
  let ok = true, err = '';
  try { await (expectOk ? assertSucceeds(fn()) : assertFails(fn())); } catch (e) { ok = false; err = String(e.message || e).slice(0, 90); }
  rows.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + err}`);
}

await t('أدمن يقرا منتج متجره', true, () => getDoc(doc(admin, 'possys_products/p1')));
await t('كاشير عضو يقرا منتج متجره', true, () => getDoc(doc(cash, 'possys_products/p1')));
await t('حساب من برّه يقرا منتج', false, () => getDoc(doc(outsider, 'possys_products/p1')));
await t('أدمن متجر تاني يقرا منتج مش متجره', false, () => getDoc(doc(other, 'possys_products/p1')));
await t('كاشير يعمل بيعة في متجره', true, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', total: 7, date: '2026-12-12', cashierId: 'cash1' }));
await t('خصم 30% من غير اعتماد مدير', false, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', subtotal: 100, discount: 30, total: 70, date: '2026-12-13', cashierId: 'cash1' }));
await t('خصم 30% باعتماد مدير نشط', true, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', subtotal: 100, discount: 30, total: 70, date: '2026-12-13', cashierId: 'cash1', approvedByUid: 'admin1', approvedAt: new Date().toISOString() }));
await t('خصم 30% باعتماد كاشير (مش مدير)', false, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', subtotal: 100, discount: 30, total: 70, date: '2026-12-13', cashierId: 'cash1', approvedByUid: 'cash1', approvedAt: new Date().toISOString() }));
await t('خصم 30% باعتماد مدير متجر تاني', false, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', subtotal: 100, discount: 30, total: 70, date: '2026-12-13', cashierId: 'cash1', approvedByUid: 'other1', approvedAt: new Date().toISOString() }));
await t('خصم سطر مخفي (discountTotal 30 على gross 100)', false, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', grossTotal: 100, subtotal: 100, discount: 0, discountTotal: 30, total: 70, date: '2026-12-13', cashierId: 'cash1' }));
await t('خصم سطر مخفي باعتماد مدير', true, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', grossTotal: 100, subtotal: 100, discount: 0, discountTotal: 30, total: 70, date: '2026-12-13', cashierId: 'cash1', approvedByUid: 'admin1', approvedAt: new Date().toISOString() }));
await t('خصم 5% بدون اعتماد', true, () => addDoc(collection(cash, 'possys_sales'), { storeId: 'main', subtotal: 100, discount: 5, total: 95, date: '2026-12-13', cashierId: 'cash1' }));
await t('كاشير يعمل بيعة من غير متجر', false, () => addDoc(collection(cash, 'possys_sales'), { total: 7, date: '2026-12-12' }));
await t('حساب برّه يكتب منتج', false, () => setDoc(doc(outsider, 'possys_products/hack'), { name: 'hack', storeId: 'main', price: 1 }));
await t('أدمن يختم سجل قديم بالمتجر (ترحيل)', true, () => updateDoc(doc(admin, 'possys_products/legacy'), { storeId: 'main' }));
await t('الترحيل يتكرر على نفس السجل', true, () => updateDoc(doc(admin, 'possys_products/legacy'), { storeId: 'main' }));
await t('تعديل مبلغ مبيعة مقفولة بدون نافذة', false, () => updateDoc(doc(admin, 'possys_sales/s0'), { total: 99 }));
const until = new Date(Date.now() + 15 * 60000);
await t('أدمن يفتح نافذة استعادة', true, () => setDoc(doc(admin, 'possys_meta/restore_window'), { at: new Date().toISOString(), until, byId: 'admin1', byName: 'Admin' }));
await t('تعديل مبيعة داخل النافذة', true, () => updateDoc(doc(admin, 'possys_sales/s0'), { returned: 1 }));
await t('كاشير يفتح نافذة استعادة', false, () => setDoc(doc(cash, 'possys_meta/restore_window'), { at: new Date().toISOString(), until, byId: 'cash1', byName: 'C' }));
await t('نافذة أطول من 16 دقيقة', false, () => setDoc(doc(admin, 'possys_meta/restore_window'), { at: new Date().toISOString(), until: new Date(Date.now() + 120 * 60000), byId: 'admin1', byName: 'Admin' }));
await t('سجل التغييرات: إضافة مسموحة', true, () => setDoc(doc(admin, 'possys_audit/a1'), { at: 'x', action: 'y', storeId: 'main' }));
await t('سجل التغييرات: تعديل ممنوع', false, () => updateDoc(doc(admin, 'possys_audit/a1'), { action: 'z' }));

console.log(rows.join('\n'));
console.log(`\nالملخص: ${rows.filter((r) => r.startsWith('PASS')).length} ناجح / ${rows.filter((r) => r.startsWith('FAIL')).length} فاشل`);
await env.cleanup();
