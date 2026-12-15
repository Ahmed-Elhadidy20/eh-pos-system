import { Component, HostListener, computed, signal } from '@angular/core';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../core/firebase';
import { AppTable, type Col } from '../core/ui';

interface Entry { id: string; at: string; atAr: string; byName: string; action: string; entity: string; entityId: string; details: Record<string, unknown>; summary: string }

const ACTIONS: Record<string, string> = {
  create: 'إضافة', update: 'تعديل', delete: 'حذف', login: 'دخول', logout: 'خروج', adjust: 'تسوية مخزون',
  open: 'فتح وردية', close: 'إغلاق وردية', return: 'مرتجع', collect: 'تحصيل', pay: 'سداد',
};
const ENTITIES: Record<string, string> = {
  products: 'المنتجات', categories: 'الأقسام', customers: 'العملاء', suppliers: 'الموردون',
  sales: 'المبيعات', returns: 'المرتجعات', purchases: 'المشتريات', shifts: 'الورديات',
  cash_moves: 'حركة الدرج', cust_payments: 'تحصيل عملاء', supp_payments: 'سداد موردين',
  expenses: 'المصروفات', users: 'المستخدمون', roles: 'الأدوار', settings: 'الإعدادات',
  stock_moves: 'حركة المخزون', audit: 'السجل', store: 'المتجر', backup: 'النسخ الاحتياطي',
};

/** أسماء الحقول اللي بتظهر في التفاصيل — عربية بدل المفاتيح الإنجليزية. */
const KEY_AR: Record<string, string> = {
  user: 'المستخدم', role: 'الدور', no: 'رقم', openingCash: 'نقدية البداية', expected: 'المتوقع', counted: 'المعدود',
  diff: 'الفرق', total: 'الإجمالي', amount: 'المبلغ', method: 'طريقة الدفع', customer: 'العميل', supplier: 'المورد',
  product: 'المنتج', productName: 'المنتج', qty: 'الكمية', stock: 'الرصيد', price: 'السعر', cost: 'التكلفة',
  saleNo: 'رقم الفاتورة', items: 'الأصناف', stamped: 'سجلات مختمة', failed: 'مجموعات فشلت', window: 'نافذة الاستعادة',
  rows: 'السجلات', collections: 'المجموعات', note: 'ملاحظة', name: 'الاسم', reason: 'السبب', by: 'بواسطة',
  shift: 'الوردية', change: 'الباقي', paid: 'المدفوع', due: 'المتبقي', status: 'الحالة', type: 'النوع',
  discount: 'الخصم', discountKind: 'نوع الخصم', discountInput: 'قيمة الخصم', cash: 'نقدي', card: 'بطاقة',
  wallet: 'محفظة', credit: 'آجل', tax: 'ضريبة', returned: 'المرتجع', returnedTotal: 'إجمالي المرتجع',
  priceWholesale: 'سعر الجملة', minStock: 'حد التنبيه', unit: 'الوحدة', barcode: 'الباركود', expiry: 'الصلاحية',
};
/** قيم إنجليزية بتتترجم لعربي مفهوم. */
const VAL_AR: Record<string, string> = {
  cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', credit: 'آجل', bank: 'بنكي', adjust: 'تسوية', purchase: 'شراء',
  sale: 'بيع', return: 'مرتجع', in: 'إدخال', out: 'إخراج', admin: 'مدير', cashier: 'كاشير', stockkeeper: 'أمين مخزن',
  demo: 'زائر', open: 'مفتوحة', closed: 'مقفولة', true: 'نعم', false: 'لا',
  amount: 'مبلغ', percent: 'نسبة', main: 'المتجر الرئيسي', blockExpired: 'منع المنتهي',
};

/** توقيت القاهرة — السجل بيتخزن بتوقيت UTC، ولازم يتعرض بتوقيت المتجر. */
const cairo = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(d);
  } catch { return d.toISOString().slice(0, 16).replace('T', ' '); }
};

/** سجل التغييرات: كل كتابة في النظام بتتسجل هنا (إضافة فقط، مفيش تعديل ولا حذف). */
@Component({
  selector: 'app-audit',
  imports: [AppTable],
  template: `
    <div class="card">
      <div class="page-head"><h2>سجل التغييرات</h2></div>
      <div class="toolbar" style="margin:10px 0;flex-wrap:wrap">
        <input class="input" style="max-width:230px" placeholder="بحث بالمستخدم أو السجل" [value]="q()" (input)="q.set($any($event.target).value)" />
        <div class="picker" style="max-width:190px">
          <input class="input" autocomplete="off" [value]="actOpen() ? actQ() : actLabel()"
            [placeholder]="actOpen() ? (actLabel() || 'اكتب اسم العملية…') : 'كل العمليات'"
            (focus)="actOpen.set(true); actQ.set('')" (input)="actQ.set($any($event.target).value)" />
          @if (actOpen()) {
            <div class="pick-list">
              <button type="button" class="pick-item" [class.on]="!action()" (click)="pickAct('')">كل العمليات</button>
              @for (a of actHits(); track a.v) { <button type="button" class="pick-item" [class.on]="action() === a.v" (click)="pickAct(a.v)">{{ a.l }}</button> }
              @if (!actHits().length) { <div class="pick-empty">مفيش عملية بالاسم ده</div> }
            </div>
          }
        </div>
        <div class="picker" style="max-width:190px">
          <input class="input" autocomplete="off" [value]="entOpen() ? entQ() : entLabel()"
            [placeholder]="entOpen() ? (entLabel() || 'اكتب اسم السجل…') : 'كل السجلات'"
            (focus)="entOpen.set(true); entQ.set('')" (input)="entQ.set($any($event.target).value)" />
          @if (entOpen()) {
            <div class="pick-list">
              <button type="button" class="pick-item" [class.on]="!entity()" (click)="pickEnt('')">كل السجلات</button>
              @for (e of entHits(); track e.v) { <button type="button" class="pick-item" [class.on]="entity() === e.v" (click)="pickEnt(e.v)">{{ e.l }}</button> }
              @if (!entHits().length) { <div class="pick-empty">مفيش سجل بالاسم ده</div> }
            </div>
          }
        </div>
        <label class="small muted">من</label><input class="input" style="width:150px" type="date" [value]="from()" (change)="from.set($any($event.target).value)" />
        <label class="small muted">إلى</label><input class="input" style="width:150px" type="date" [value]="to()" (change)="to.set($any($event.target).value)" />
        <button class="btn sm" (click)="clearFilters()">مسح الفلاتر</button>
      </div>
      <p class="muted small" style="margin-bottom:10px">آخر ٥٠٠ عملية · التوقيت بتوقيت القاهرة · السجل للإضافة فقط: مفيش تعديل ولا حذف من التطبيق.</p>
      @if (err()) { <div class="warn-box" style="margin-bottom:10px">تعذر تحميل السجل: {{ err() }}</div> }
      @if (loading()) {
        <div class="loading-row"><span class="spinner sm"></span> جارٍ تحميل السجل…</div>
      } @else {
        <app-table [rows]="rows()" [cols]="cols" [searchable]="false" csv="audit-log" [title]="'سجل التغييرات'" [pageSize]="25" />
      }
    </div>
  `,
  styles: [`
    .loading-row { display: flex; align-items: center; gap: 10px; padding: 26px 6px; color: var(--muted); font-size: 14px; }
    .spinner.sm { width: 16px; height: 16px; border-width: 2px; }
  `],
})
export class Audit {
  protected all = signal<Entry[]>([]);
  protected loading = signal(true);
  protected err = signal('');
  protected q = signal('');
  protected action = signal('');
  protected entity = signal('');
  protected from = signal('');
  protected to = signal('');
  protected actionOptions = Object.entries(ACTIONS).map(([v, l]) => ({ v, l }));
  protected entityOptions = Object.entries(ENTITIES).map(([v, l]) => ({ v, l }));
  protected actQ = signal(''); protected actOpen = signal(false);
  protected entQ = signal(''); protected entOpen = signal(false);
  protected actLabel = computed(() => this.actionOptions.find((x) => x.v === this.action())?.l ?? '');
  protected entLabel = computed(() => this.entityOptions.find((x) => x.v === this.entity())?.l ?? '');
  protected actHits = computed(() => {
    const q = this.actQ().trim().toLowerCase();
    return (q ? this.actionOptions.filter((x) => x.l.includes(q) || x.v.includes(q)) : this.actionOptions).slice(0, 20);
  });
  protected entHits = computed(() => {
    const q = this.entQ().trim().toLowerCase();
    return (q ? this.entityOptions.filter((x) => x.l.includes(q) || x.v.includes(q)) : this.entityOptions).slice(0, 20);
  });
  pickAct(v: string) { this.action.set(v); this.actQ.set(''); this.actOpen.set(false); }
  pickEnt(v: string) { this.entity.set(v); this.entQ.set(''); this.entOpen.set(false); }
  @HostListener('document:pointerdown', ['$event'])
  closeAuditPicks(e: PointerEvent) {
    const t = e.target as HTMLElement | null;
    if (!t || !t.closest('.picker')) { this.actOpen.set(false); this.entOpen.set(false); }
  }
  protected rows = computed(() => {
    const t = this.q().trim().toLowerCase();
    const a = this.action(), e = this.entity(), f = this.from(), to = this.to();
    return this.all().filter((x) => {
      if (a && x.action !== a) return false;
      if (e && x.entity !== e) return false;
      const day = x.at.slice(0, 10);
      if (f && day < f) return false;
      if (to && day > to) return false;
      if (!t) return true;
      return (x.byName + ' ' + x.entity + ' ' + x.entityId + ' ' + x.summary).toLowerCase().includes(t);
    });
  });
  protected cols: Col<any>[] = [
    { label: 'الوقت', val: (x) => x.atAr, raw: (x) => x.at },
    { label: 'المستخدم', val: (x) => x.byName || '—' },
    { label: 'العملية', val: (x) => this.act(x.action), raw: (x) => this.act(x.action) },
    { label: 'السجل', val: (x) => this.ent(x.entity), raw: (x) => this.ent(x.entity) },
    { label: 'التفاصيل', val: (x) => x.summary },
  ];
  constructor() { void this.load(); }
  clearFilters() { this.q.set(''); this.action.set(''); this.entity.set(''); this.from.set(''); this.to.set(''); }
  private async load() {
    this.loading.set(true);
    try {
      let docs;
      try {
        docs = (await getDocs(query(collection(db, 'possys_audit'), orderBy('at', 'desc'), limit(500)))).docs;
      } catch {
        // لو الترتيب على الخادم محتاج فهرس، بنجيب المجموعة وبنرتّبها هنا
        docs = (await getDocs(collection(db, 'possys_audit'))).docs;
      }
      const rows = docs.map((d) => {
        const v = d.data() as Record<string, unknown>;
        const at = String(v['at'] ?? '');
        const details = (v['details'] as Record<string, unknown>) ?? {};
        const entity = String(v['entity'] ?? '');
        const entry: Entry = {
          id: d.id, at, atAr: cairo(at), byName: String(v['byName'] ?? ''),
          action: String(v['action'] ?? ''), entity, entityId: String(v['entityId'] ?? ''), details, summary: '',
        };
        entry.summary = this.sum(entry);
        return entry;
      });
      rows.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
      // الحركة الواحدة ما تتكررش في العرض: نفس العملية ونفس السجل ونفس المستخدم خلال دقيقتين = سطر واحد
      const out: (Entry & { times?: number })[] = [];
      for (const r of rows) {
        const prev = out[out.length - 1];
        const same = prev && prev.action === r.action && prev.entity === r.entity && prev.entityId === r.entityId
          && prev.byName === r.byName && Math.abs(new Date(prev.at).getTime() - new Date(r.at).getTime()) < 120000;
        if (same) { prev.times = (prev.times ?? 1) + 1; continue; }
        out.push({ ...r, times: 1 });
      }
      for (const r of out) if ((r.times ?? 1) > 1) r.summary = `${r.summary} (تكررت ${r.times} مرات في نفس الدقيقة)`;
      this.all.set(out.slice(0, 500));
      this.err.set('');
    } catch (e) {
      this.err.set((e as Error)?.message ?? 'خطأ غير متوقع');
    }
    this.loading.set(false);
  }
  protected act(a: string) { return ACTIONS[a] ?? a; }
  protected ent(e: string) { return ENTITIES[(e || '').replace('possys_', '')] ?? (e || '').replace('possys_', ''); }
  /** تفاصيل مقروءة: أسماء حقول عربية وقيم مفهومة، ولو مفيش تفاصيل بنعرض رقم مرجعي. */
  protected sum(e: Entry) {
    const d = e.details || {};
    const fmt = (v: unknown): string => {
      if (v === null || v === undefined || v === '') return '—';
      if (Array.isArray(v)) return v.map((x) => fmt(x)).join('، ');
      if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([a, b]) => (KEY_AR[a] ?? a) + ' ' + fmt(b)).join('، ');
      const t = String(v);
      return VAL_AR[t] ?? t;
    };
    // قبل/بعد: الحقول اللي اتغيرت بس، والقيمة القديمة والجديدة جنب بعض
    const before = d['before'] as Record<string, unknown> | undefined;
    const after = d['after'] as Record<string, unknown> | undefined;
    if (before || after) {
      const b = before ?? {}, a = after ?? {};
      const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => k !== 'before' && k !== 'after');
      if (!keys.length) return e.entityId ? `رقم مرجعي: ${e.entityId}` : '—';
      const label = (k: string) => KEY_AR[k] ?? k;
      if (e.action === 'create' || !before) return keys.map((k) => `${label(k)}: ${fmt(a[k])}`).join(' · ');
      if (e.action === 'delete' || !after) return keys.map((k) => `${label(k)}: ${fmt(b[k])}`).join(' · ');
      return keys.map((k) => `${label(k)}: من ${fmt(b[k])} إلى ${fmt(a[k])}`).join(' · ');
    }
    // بنعرض القيم اللي فيها معلومة بس: الأصفار والحقول الفاضية بتتشال عشان التفاصيل تبقى مقروءة
    const isEmpty = (v: unknown) => v === 0 || v === '' || v === null || v === undefined || v === false;
    const keys = Object.keys(d).filter((k) => !isEmpty(d[k]));
    if (!keys.length) return e.entityId ? `رقم مرجعي: ${e.entityId}` : '—';
    // كل حقل في عزل اتجاهي خاص بيه (RLI…PDI) عشان الترتيب يفضل منطقي من اليمين للشمال
    const RLI = '\u2067', PDI = '\u2069';
    return keys.map((k) => `${RLI}${KEY_AR[k] ?? k}: ${fmt(d[k])}${PDI}`).join(' · ');
  }
}
