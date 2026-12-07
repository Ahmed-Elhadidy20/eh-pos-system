// Rules tests for the money locks (V2) of both systems in this ruleset.
// Run with:
//   cd tests && npm install   (first time only: pulls firebase-tools + the rules testing library)
//   npm test                  (starts the Firestore emulator and runs this file)
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, writeBatch, increment } from 'firebase/firestore';

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-eh',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8899 },
});

const POS_PERMS = ['customers.view', 'customers.pay', 'customers.edit', 'sales.view', 'sales.create', 'products.view',
  'purchases.view', 'purchases.edit', 'shifts.manage', 'returns.create', 'stock.view', 'users.view'];
const CLINIC_PERMS = ['patients.view', 'billing.view', 'billing.edit', 'payments.take'];

async function seed() {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'possys_roles', 'cashier'), { perms: POS_PERMS });
    await setDoc(doc(db, 'possys_users', 'u1'), { uid: 'u1', name: 'كاشير', role: 'cashier', active: true });
    await setDoc(doc(db, 'possys_users', 'u3'), { uid: 'u3', name: 'مدير', role: 'admin', active: true });
    await setDoc(doc(db, 'possys_customers', 'c1'), { name: 'عميل', phone: '', balance: 100, creditLimit: 500 });
    await setDoc(doc(db, 'possys_customers', 'c2'), { name: 'عميل 2', phone: '', balance: 0, creditLimit: 500 });
    await setDoc(doc(db, 'possys_suppliers', 's1'), { name: 'مورد', balance: 0 });
    await setDoc(doc(db, 'possys_products', 'p1'), { name: 'منتج', price: 10, stock: 100, cost: 5 });
    await setDoc(doc(db, 'clinicsys_roles', 'reception'), { perms: CLINIC_PERMS });
    await setDoc(doc(db, 'clinicsys_users', 'u2'), { uid: 'u2', name: 'استقبال', role: 'reception', active: true });
    await setDoc(doc(db, 'clinicsys_invoices', 'i1'), { no: 1, patientId: 'pt1', total: 100, paid: 0, items: [], discount: 0 });
  });
}

const pos = () => testEnv.authenticatedContext('u1', { email: 'u1@example.com' }).firestore();
const clinic = () => testEnv.authenticatedContext('u2', { email: 'u2@example.com' }).firestore();
const admin = () => testEnv.authenticatedContext('u3', { email: 'u3@example.com' }).firestore();

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('PASS  ' + name); }
  catch (e) { fail++; console.log('FAIL  ' + name + '  ->  ' + (e && e.message ? e.message.split('\n')[0] : e)); }
}

// ---- POS: customer balance -------------------------------------------------
await t('deny: balance written directly, no movement', async () => {
  await seed(); const db = pos();
  await assertFails(updateDoc(doc(db, 'possys_customers', 'c1'), { balance: 9999, updatedAt: 'x' }));
});

await t('allow: collection of 40 paired with a payment in the same batch', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c1', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-40), updatedAt: 'x', lastMovementId: 'p1', lastMovementKind: 'payment' });
  await assertSucceeds(b.commit());
});

await t('deny: balance moved by a different amount than the payment', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c1', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-39), updatedAt: 'x', lastMovementId: 'p1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('deny: balance up instead of down for a collection', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c1', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(40), updatedAt: 'x', lastMovementId: 'p1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('deny: payment belongs to another customer', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c2', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-40), updatedAt: 'x', lastMovementId: 'p1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('deny: reusing an old payment document to move the balance again', async () => {
  await seed();
  const db = pos();
  await assertSucceeds(setDoc(doc(db, 'possys_cust_payments', 'old1'), { customerId: 'c1', amount: 40, createdBy: 'u1' }));
  const b = writeBatch(db);
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-40), updatedAt: 'x', lastMovementId: 'old1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('deny: balance change with no lastMovementId at all', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c1', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-40), updatedAt: 'x' });
  await assertFails(b.commit());
});

await t('deny: movement kind does not match the document it points at', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_cust_payments', 'p1'), { customerId: 'c1', amount: 40, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-40), updatedAt: 'x', lastMovementId: 'p1', lastMovementKind: 'sale' });
  await assertFails(b.commit());
});

await t('allow: editing a customer name without touching the balance', async () => {
  await seed(); const db = pos();
  await assertSucceeds(updateDoc(doc(db, 'possys_customers', 'c1'), { name: 'اسم جديد', updatedAt: 'x' }));
});

await t('deny: editing a name and slipping a balance change into the same update', async () => {
  await seed(); const db = pos();
  await assertFails(updateDoc(doc(db, 'possys_customers', 'c1'), { name: 'اسم جديد', balance: 0, updatedAt: 'x' }));
});

await t('deny: creating a customer with a non-zero opening balance', async () => {
  await seed(); const db = pos();
  await assertFails(setDoc(doc(db, 'possys_customers', 'c3'), { name: 'جديد', balance: 700 }));
});

await t('allow: admin adjustment raises a balance in one batch', async () => {
  await seed(); const db = admin(); const b = writeBatch(db);
  b.set(doc(db, 'possys_balance_moves', 'bm1'), { customerId: 'c1', amount: 250, reason: 'رصيد افتتاحي' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(250), updatedAt: 'x', lastMovementId: 'bm1', lastMovementKind: 'adjust' });
  await assertSucceeds(b.commit());
});

await t('allow: admin adjustment lowers a balance (negative amount)', async () => {
  await seed(); const db = admin(); const b = writeBatch(db);
  b.set(doc(db, 'possys_balance_moves', 'bm1'), { customerId: 'c1', amount: -60, reason: 'تصحيح' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-60), updatedAt: 'x', lastMovementId: 'bm1', lastMovementKind: 'adjust' });
  await assertSucceeds(b.commit());
});

await t('deny: non-admin cannot write an adjustment movement', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_balance_moves', 'bm1'), { customerId: 'c1', amount: 250, reason: 'x' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(250), updatedAt: 'x', lastMovementId: 'bm1', lastMovementKind: 'adjust' });
  await assertFails(b.commit());
});

// ---- POS: credit sale ------------------------------------------------------
await t('allow: credit sale raises the balance by the sale credit', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_sales', 'sale1'), { no: 1, customerId: 'c1', total: 150, credit: 150, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(150), updatedAt: 'x', lastMovementId: 'sale1', lastMovementKind: 'sale' });
  await assertSucceeds(b.commit());
});

await t('deny: sale with a smaller credit than the balance increase', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_sales', 'sale1'), { no: 1, customerId: 'c1', total: 150, credit: 50, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(150), updatedAt: 'x', lastMovementId: 'sale1', lastMovementKind: 'sale' });
  await assertFails(b.commit());
});

await t('deny: zero-credit sale used to move a balance', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_sales', 'sale1'), { no: 1, customerId: 'c1', total: 150, credit: 0, createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(150), updatedAt: 'x', lastMovementId: 'sale1', lastMovementKind: 'sale' });
  await assertFails(b.commit());
});

// ---- POS: return on credit -------------------------------------------------
await t('allow: return on credit lowers the balance by the return total', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_returns', 'r1'), { no: 1, customerId: 'c1', total: 30, method: 'credit', createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-30), updatedAt: 'x', lastMovementId: 'r1', lastMovementKind: 'return' });
  await assertSucceeds(b.commit());
});

await t('deny: return lowers the balance by more than the return total', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_returns', 'r1'), { no: 1, customerId: 'c1', total: 30, method: 'credit', createdBy: 'u1' });
  b.update(doc(db, 'possys_customers', 'c1'), { balance: increment(-300), updatedAt: 'x', lastMovementId: 'r1', lastMovementKind: 'return' });
  await assertFails(b.commit());
});

// ---- POS: supplier balance -------------------------------------------------
await t('allow: purchase raises the supplier balance by its due', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_purchases', 'pur1'), { no: 1, supplierId: 's1', total: 200, paid: 50, due: 150, createdBy: 'u1' });
  b.update(doc(db, 'possys_suppliers', 's1'), { balance: increment(150), updatedAt: 'x', lastMovementId: 'pur1', lastMovementKind: 'purchase' });
  await assertSucceeds(b.commit());
});

await t('deny: purchase whose due does not match the balance change', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_purchases', 'pur1'), { no: 1, supplierId: 's1', total: 200, paid: 50, due: 150, createdBy: 'u1' });
  b.update(doc(db, 'possys_suppliers', 's1'), { balance: increment(1500), updatedAt: 'x', lastMovementId: 'pur1', lastMovementKind: 'purchase' });
  await assertFails(b.commit());
});

await t('allow: supplier payment lowers the balance by the amount paid', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_supp_payments', 'sp1'), { supplierId: 's1', amount: 75, createdBy: 'u1' });
  b.update(doc(db, 'possys_suppliers', 's1'), { balance: increment(-75), updatedAt: 'x', lastMovementId: 'sp1', lastMovementKind: 'supp_payment' });
  await assertSucceeds(b.commit());
});

// ---- Clinic: invoices.paid -------------------------------------------------
await t('allow: taking a payment raises paid by the payment amount', async () => {
  await seed(); const db = clinic(); const b = writeBatch(db);
  b.set(doc(db, 'clinicsys_payments', 'pay1'), { invoiceId: 'i1', amount: 60, createdBy: 'u2' });
  b.update(doc(db, 'clinicsys_invoices', 'i1'), { paid: increment(60), updatedAt: 'x', lastMovementId: 'pay1', lastMovementKind: 'payment' });
  await assertSucceeds(b.commit());
});

await t('deny: raising paid with no payment document', async () => {
  await seed(); const db = clinic();
  await assertFails(updateDoc(doc(db, 'clinicsys_invoices', 'i1'), { paid: 100, updatedAt: 'x' }));
});

await t('deny: lowering paid', async () => {
  await seed();
  const db = clinic();
  const b0 = writeBatch(db);
  b0.set(doc(db, 'clinicsys_payments', 'pay0'), { invoiceId: 'i1', amount: 100, createdBy: 'u2' });
  b0.update(doc(db, 'clinicsys_invoices', 'i1'), { paid: increment(100), updatedAt: 'x', lastMovementId: 'pay0', lastMovementKind: 'payment' });
  await assertSucceeds(b0.commit());
  const b = writeBatch(db);
  b.set(doc(db, 'clinicsys_payments', 'pay1'), { invoiceId: 'i1', amount: 40, createdBy: 'u2' });
  b.update(doc(db, 'clinicsys_invoices', 'i1'), { paid: increment(-40), updatedAt: 'x', lastMovementId: 'pay1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('deny: payment for another invoice', async () => {
  await seed(); const db = clinic(); const b = writeBatch(db);
  b.set(doc(db, 'clinicsys_payments', 'pay1'), { invoiceId: 'other', amount: 60, createdBy: 'u2' });
  b.update(doc(db, 'clinicsys_invoices', 'i1'), { paid: increment(60), updatedAt: 'x', lastMovementId: 'pay1', lastMovementKind: 'payment' });
  await assertFails(b.commit());
});

await t('allow: invoice created with paid = 0', async () => {
  await seed(); const db = clinic();
  await assertSucceeds(setDoc(doc(db, 'clinicsys_invoices', 'i2'), { no: 2, patientId: 'pt1', total: 80, paid: 0, items: [], discount: 0, lastMovementId: '' }));
});

await t('allow: invoice created with a payment written in the same batch', async () => {
  await seed(); const db = clinic(); const b = writeBatch(db);
  b.set(doc(db, 'clinicsys_payments', 'pay2'), { invoiceId: 'i2', amount: 80, createdBy: 'u2' });
  b.set(doc(db, 'clinicsys_invoices', 'i2'), { no: 2, patientId: 'pt1', total: 80, paid: 80, items: [], discount: 0, lastMovementId: 'pay2' });
  await assertSucceeds(b.commit());
});

await t('deny: invoice created as fully paid with no payment', async () => {
  await seed(); const db = clinic();
  await assertFails(setDoc(doc(db, 'clinicsys_invoices', 'i3'), { no: 3, patientId: 'pt1', total: 80, paid: 80, items: [], discount: 0 }));
});

// ---- unchanged behaviour ---------------------------------------------------
await t('deny: signed-out write to a system collection', async () => {
  await seed();
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(setDoc(doc(db, 'possys_customers', 'cx'), { name: 'x', balance: 0 }));
});

await t('allow: anonymous read on the demo collections', async () => {
  await seed();
  const db = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'clinic_patients', 'anything')));
});

// Documents the known gap: rules cannot price a sale line. This must be allowed
// today; it becomes impossible only when sale creation moves to a cloud function.
await t('LIMIT (expected to pass today): sale line priced above the product record', async () => {
  await seed(); const db = pos(); const b = writeBatch(db);
  b.set(doc(db, 'possys_sales', 'sale2'), { no: 2, customerId: '', total: 900, credit: 0, items: [{ productId: 'p1', qty: 1, price: 900 }], createdBy: 'u1' });
  await assertSucceeds(b.commit());
});

await testEnv.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
