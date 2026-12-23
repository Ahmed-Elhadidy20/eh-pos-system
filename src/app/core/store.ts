import { signal } from '@angular/core';
import {
  addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, query, setDoc, updateDoc, where, type Unsubscribe,
} from 'firebase/firestore';
import { db, fbAuth } from './firebase';
import { demo, demoRows, persistDemo } from './demo';

export interface Base { id: string; createdAt?: string; createdBy?: string; updatedAt?: string }

/** مين اللي بيكتب: بيتظبط من Auth بعد تحميل الملف الشخصي، عشان سجل التغييرات يكتب الاسم مش الـ uid بس. */
export const whoami = { id: '', name: '' };
/** معرّف المتجر الحالي — بيتحدد بعد الدخول، وكل مستند جديد بيتختم بيه (عزل بيانات كل متجر). */
export const currentStore = { id: '' };
/** الفلترة بالمتجر بتتفعّل بعد ما كل السجلات القديمة تتختم (مرحلة الترحيل). */
export const ISOLATION_ON = true;


/** حقول إدارية مش جزء من التغيير الحقيقي — مش بتتحفظ في السجل. */
const AUDIT_NOISE = new Set(['id', 'storeId', 'updatedAt', 'createdAt', 'createdBy']);

/** صورة المستند من غير الحقول الإدارية، للحفظ في سجل التغييرات. */
export function auditSnapshot(doc: Record<string, any> | undefined) {
  if (!doc) return {};
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc)) if (!AUDIT_NOISE.has(k) && v !== undefined) out[k] = v;
  return out;
}

/** الحقول اللي اتغيرت بس: القيمة القديمة والجديدة — عشان السجل يقول إيه اللي اتغير فعلاً. */
export function changeSet(before: Record<string, any> | undefined, patch: Record<string, any>) {
  const b: Record<string, any> = {}, a: Record<string, any> = {};
  for (const k of Object.keys(patch)) {
    if (AUDIT_NOISE.has(k)) continue;
    const prev = before ? before[k] : undefined;
    const next = patch[k];
    if (JSON.stringify(prev) === JSON.stringify(next)) continue;
    b[k] = prev === undefined ? null : prev;
    a[k] = next === undefined ? null : next;
  }
  return Object.keys(a).length ? { before: b, after: a } : {};
}

/**
 * سجل التغييرات: بند واحد لكل عملية مهمة (بيع، مرتجع، خصم، فتح/قفل وردية، تعديل سعر، دخول…).
 * بيُكتب في possys_audit (إضافة فقط) وفشله ما يفشّلش العملية نفسها.
 */
/** عدد الكتابات اللي لسه بتتحفظ — بيستخدمه مؤشر المزامنة في الشريط العلوي. */
export const pendingWrites = signal(0);
/** أخطاء قراءة المجموعات — الواجهة بتعرض منها تحذير «مش قادر أجيب البيانات» بدل ما تسكت. */
export const dataErrors = signal<Record<string, string>>({});

export function audit(action: string, entity: string, entityId: string, details: Record<string, unknown> = {}) {
  if (demo.on || !whoami.id) return;
  const store = currentStore.id ? { storeId: currentStore.id } : {};
  void addDoc(collection(db, 'possys_audit'), {
    at: new Date().toISOString(), byId: whoami.id, byName: whoami.name,
    action, entity, entityId, details, ...store,
  }).catch(() => undefined);
}

/** Wait for a write but never swallow a failure: a rejection or a timeout becomes a visible error. */
export function settle<T>(p: Promise<T>, ms = 8000): Promise<T | void> {
  return Promise.race([
    p,
    new Promise<void>((_, rej) => setTimeout(() => rej(new Error('تعذر الحفظ — تحقق من الاتصال وحاول مرة أخرى. لو المشكلة فضلت كلم المدير')), ms)),
  ]);
}

/**
 * Realtime Firestore collection exposed as a signal. Starts only after sign-in and only when the
 * user holds the `perm` view permission (the security rules enforce the same check on the server).
 */
export class Coll<T extends Base> {
  static registry = new Set<Coll<any>>();
  static ready = false;
  static can: (p: string) => boolean = () => false;
  static setReady(v: boolean) {
    Coll.ready = v;
    for (const c of Coll.registry) (v ? c.start() : c.stop());
  }

  readonly items = signal<T[]>([]);
  readonly loaded = signal(false);
  readonly error = signal('');
  private unsub?: Unsubscribe;

  constructor(
    readonly name: string,
    private perm: string,
    private since?: { field: string; days: number },
  ) {
    Coll.registry.add(this);
    if (Coll.ready) this.start();
  }

  start() {
    if (this.unsub) return;
    // وضع الديمو: مفيش أي قائمة على السيرفر — السجلات بتيجي من الذاكرة بس.
    if (demo.on) {
      this.items.set(demoRows(this.name).map((x) => ({ ...x })));
      this.loaded.set(true); this.error.set('');
      dataErrors.update((m) => { if (!(this.name in m)) return m; const n = { ...m }; delete n[this.name]; return n; });
      return;
    }
    if (this.perm && !Coll.can(this.perm)) { this.loaded.set(true); return; }
    // عزل المتجر: الفلترة بتتفعّل بعد ما كل السجلات تتختم بالمتجر (بعد الترحيل ونشر القواعد).
    // سجل التغييرات مستقل: مستنداته القديمة مالهاش متجر (إضافة فقط) فما ينفعش تتفلتر.
    const scoped = ISOLATION_ON && currentStore.id && !this.name.endsWith('_audit') ? [where('storeId', '==', currentStore.id)] : [];
    // فلترة التاريخ على العميل: أي where تانية مع storeId محتاجة فهرس مركّب، ومن غيرها الاستعلام
    // بيرمي «index required» على جهاز العميل. بيانات المتجر الواحد صغيرة، فالفلترة هنا أرخص وأأمن.
    const q = query(collection(db, this.name), ...scoped);
    const from = this.since ? (() => { const d = new Date(); d.setDate(d.getDate() - this.since!.days); return d.toISOString().slice(0, 10); })() : '';
    this.unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T);
        const kept = from ? rows.filter((r) => String((r as Record<string, unknown>)[this.since!.field] ?? '') >= from) : rows;
        this.items.set(kept);
        this.loaded.set(true);
        this.error.set('');
        dataErrors.update((m) => { if (!(this.name in m)) return m; const n = { ...m }; delete n[this.name]; return n; });
      },
      (e) => {
        // أي فشل في القراءة لازم يبان: في الكونسول بالكود، وفي الواجهة برسالة
        console.error('[pos] query failed', this.name, e);
        this.error.set(e.message);
        dataErrors.update((m) => ({ ...m, [this.name]: e.message }));
        this.loaded.set(true);
      },
    );
  }
  stop() {
    this.unsub?.(); this.unsub = undefined;
    this.items.set([]); this.loaded.set(false);
  }

  get(id: string | null | undefined) { return id ? this.items().find((x) => x.id === id) : undefined; }
  newId() { return doc(collection(db, this.name)).id; }
  ref(id: string) { return doc(db, this.name, id); }

  async add(data: Omit<T, 'id'> | Record<string, unknown>, id = this.newId(), details: Record<string, unknown> = {}) {
    if (demo.on) {
      demoRows(this.name).push({ ...(data as object), id, createdAt: new Date().toISOString(), createdBy: 'demo' });
      this.items.set(demoRows(this.name).map((x) => ({ ...x })));
      persistDemo();
      return id;
    }
    pendingWrites.update((n) => n + 1);
    const store = currentStore.id ? { storeId: currentStore.id } : {};
    try { await settle(setDoc(this.ref(id), { ...data, ...store, createdAt: new Date().toISOString(), createdBy: fbAuth.currentUser?.uid ?? '' })); }
    finally { pendingWrites.update((n) => Math.max(0, n - 1)); }
    this.log('create', id, { ...details, after: auditSnapshot(data as Record<string, unknown>) });
    return id;
  }
  async set(id: string, data: Record<string, unknown>) {
    if (demo.on) { this.demoWrite(id, data, true); return; }
    // ختم المتجر على أي كتابة كاملة (الديمو/الاسترجاع) عشان المستند ما يختفيش بعد تشغيل العزل
    const store = currentStore.id && !this.name.endsWith('_audit') ? { storeId: currentStore.id } : {};
    const before = this.get(id) as Record<string, unknown> | undefined;
    await settle(setDoc(this.ref(id), { ...data, ...store }, { merge: true }));    this.log('update', id, changeSet(before, data));
  }
  async update(id: string, patch: Record<string, unknown>, details: Record<string, unknown> = {}) {
    if (demo.on) { this.demoWrite(id, patch, true); return; }
    pendingWrites.update((n) => n + 1);
    const before = this.get(id) as Record<string, unknown> | undefined;
    try { await settle(updateDoc(this.ref(id), { ...patch, updatedAt: new Date().toISOString() })); }
    finally { pendingWrites.update((n) => Math.max(0, n - 1)); }
    this.log('update', id, { ...details, ...changeSet(before, patch) });
  }
  async remove(id: string, details: Record<string, unknown> = {}) {
    if (demo.on) {
      const rows = demoRows(this.name);
      const i = rows.findIndex((x) => x.id === id);
      if (i >= 0) rows.splice(i, 1);
      this.items.set(rows.map((x) => ({ ...x })));
      persistDemo();
      return;
    }
    pendingWrites.update((n) => n + 1);
    const before = this.get(id) as Record<string, unknown> | undefined;
    try { await settle(deleteDoc(this.ref(id))); } finally { pendingWrites.update((n) => Math.max(0, n - 1)); }
    this.log('delete', id, { ...details, before: auditSnapshot(before) });
  }
  /** كتابة في الديمو: بتعدّل السجل في الذاكرة وبس. */
  private demoWrite(id: string, data: Record<string, unknown>, merge: boolean) {
    const rows = demoRows(this.name);
    const row = rows.find((x) => x.id === id);
    if (row) Object.assign(row, merge ? data : { ...data, id });
    else rows.push({ ...data, id } as any);
    this.items.set(rows.map((x) => ({ ...x })));
    persistDemo();
  }
  /** سجل التغييرات: بيتكتب بعد نجاح العملية، وفشله ما يفشّلش العملية نفسها. */
  private log(action: string, id: string, details: Record<string, unknown> = {}) {
    if (demo.on || !whoami.id) return;
    const audit = this.name.split('_')[0] + '_audit';
    const store = currentStore.id ? { storeId: currentStore.id } : {};
    void addDoc(collection(db, audit), { at: new Date().toISOString(), byId: whoami.id, byName: whoami.name, action, entity: this.name, entityId: id, details, ...store }).catch(() => undefined);
  }
  /** كل مستندات المجموعة مع بياناتها، بغض النظر عن نافذة التاريخ المحمّلة في الشاشة. */
  async allDocs(): Promise<{ id: string; data: any }[]> {
    if (demo.on) return demoRows(this.name).map((x) => ({ id: x.id, data: { ...x } }));
    const scoped = ISOLATION_ON && currentStore.id && !this.name.endsWith('_audit') ? [where('storeId', '==', currentStore.id)] : [];
    const snap = await getDocs(query(collection(db, this.name), ...scoped));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  }
}
