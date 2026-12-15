import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { code128Svg } from '../core/barcode';
import { money, num, esc } from '../core/fmt';
import { printDoc } from '../core/print';
import { AppForm, AppTable, Modal, Ui, type Col, type Field, type RowAction } from '../core/ui';
import { Data, type Product, type Category } from '../data';
import { audit } from '../core/store';
import { shrinkImage } from '../core/img';

/** حالة الصلاحية: منتهي / قرب ينتهي / سليم */
export function expiryState(p: Product, warnDays = 7): 'none' | 'ok' | 'soon' | 'expired' {
  if (!p.expiry) return 'none';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const d = new Date(p.expiry + 'T00:00:00');
  const days = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (days < 0) return 'expired';
  if (days <= warnDays) return 'soon';
  return 'ok';
}
function expiryBadge(p: Product): { t: string; k: 'danger' | 'warn' | 'success' } | null {
  const st = expiryState(p);
  if (st === 'none') return null;
  if (st === 'expired') return { t: 'منتهي', k: 'danger' as const };
  if (st === 'soon') return { t: 'قرب ينتهي', k: 'warn' as const };
  return { t: 'سليم', k: 'success' as const };
}
const BASE_UNITS = ['قطعة', 'كيس', 'كيلو', 'جرام', 'لتر', 'علبة', 'عبوة', 'زجاجة', 'كرتونة', 'دستة', 'متر', 'شيكارة'];
const UNITS = BASE_UNITS.map((u) => ({ v: u, l: u }));

/** شاشة المنتجات: إضافة/تعديل/استيراد من CSV، وملصقات باركود. */
@Component({
  selector: 'app-products',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="tabs no-print">
      <button [class.on]="tab() === 'p'" (click)="tab.set('p')">المنتجات ({{ d.products.items().length }})</button>
      <button [class.on]="tab() === 'c'" (click)="tab.set('c')">الأقسام ({{ d.categories.items().length }})</button>
    </div>
    @if (tab() === 'p') {
      <div class="card">
        <div class="page-head"><h2>المنتجات</h2>
          <div class="row" style="gap:8px">
            @if (auth.can('products.edit')) { <button class="btn" (click)="importOpen.set(true)"><i class="ic ic-download"></i> استيراد من Excel/CSV</button> }
            @if (auth.can('products.edit')) { <button class="btn primary" (click)="newProduct()"><i class="ic ic-plus"></i> منتج جديد</button> }
          </div>
        </div>
        <app-table [rows]="d.products.items()" [cols]="cols" [actions]="acts()" csv="products" [title]="'المنتجات'" placeholder="بحث بالاسم أو الباركود…" [searchKeys]="key" />
      </div>
    } @else {
      <div class="card">
        <div class="page-head"><h2>الأقسام</h2>
          @if (auth.can('products.edit')) { <button class="btn primary" (click)="cat.set({})"><i class="ic ic-plus"></i> قسم جديد</button> }
        </div>
        <app-table [rows]="d.categories.items()" [cols]="catCols" [actions]="catActs()" />
      </div>
    }
    @if (importOpen()) {
      <app-modal title="استيراد من Excel/CSV" width="760px" (closed)="closeImport()">
        <div class="field">
          <label>ملف CSV (أو ملف Excel محوّل إلى CSV)</label>
          <div class="row" style="gap:8px;align-items:center">
            <label class="btn sm" style="cursor:pointer">اختيار ملف<input type="file" accept=".csv,.txt,text/csv" style="display:none" (change)="onImportFile($event)" /></label>
            <span class="muted" style="font-size:12px">الترتيب: الاسم، الباركود، القسم، سعر البيع، التكلفة، المخزون، حد التنبيه، الوحدة، سعر الجملة، الصلاحية</span>
          </div>
        </div>
        <div class="field">
          <label>أو الصق البيانات هنا</label>
          <textarea class="input" rows="6" style="width:100%" placeholder="اسم المنتج,الباركود,القسم,سعر البيع,التكلفة,المخزون" [value]="importText()" (input)="setImportText($any($event.target).value)"></textarea>
        </div>
        @if (importErrors().length) {
          <div style="margin-bottom:8px;color:var(--danger);font-size:13px">
            {{ importErrors().length }} سطر فيه مشكلة: {{ importErrors().join(' · ') }}
          </div>
        }
        @if (importPreview().length) {
          <div style="max-height:200px;overflow:auto;margin-bottom:10px">
            <table>
              <thead><tr><th>الاسم</th><th>الباركود</th><th>القسم</th><th>سعر البيع</th><th>سعر الجملة</th><th>المخزون</th></tr></thead>
              <tbody>
                @for (r of importPreview(); track $index) {
                  <tr>
                    <td>{{ r.name }}</td>
                    <td class="ltr">{{ r.barcode || '—' }}</td>
                    <td>{{ r.category || '—' }}</td>
                    <td>{{ money(r.price) }}</td>
                    <td>{{ r.priceWholesale ? money(r.priceWholesale) : '—' }}</td>
                    <td>{{ num(r.stock) }} {{ r.unit }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button class="btn" type="button" (click)="closeImport()">إلغاء</button>
          <button class="btn primary" type="button" [disabled]="busy() || !importPreview().length" (click)="runImport()">استيراد {{ importPreview().length }} صنف</button>
        </div>
      </app-modal>
    }
    @if (form(); as f) {
      <app-modal [title]="f['id'] ? 'تعديل منتج' : 'منتج جديد'" (closed)="form.set(null)">
        <app-form [fields]="fields()" [value]="fv()!" [busy]="busy()" (save)="saveProduct($event)" (cancel)="form.set(null)">
          <button class="btn" type="button" (click)="genCode()"><i class="ic ic-hash"></i> توليد باركود</button>
        </app-form>
        <div class="field" style="margin-top:10px">
          <label>صورة المنتج (اختياري)</label>
          <div class="row" style="gap:8px;align-items:center">
            @if (f['image']) { <img [src]="f['image']" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid var(--border)" /> }
            <label class="btn sm" style="cursor:pointer">اختيار صورة<input type="file" accept="image/*" style="display:none" (change)="pickImage($event)" /></label>
            @if (f['image']) { <button class="btn sm danger" type="button" (click)="clearImage()">إزالة</button> }
          </div>
        </div>
      </app-modal>
    }
    @if (cat(); as c) {
      <app-modal [title]="c['id'] ? 'تعديل قسم' : 'قسم جديد'" width="420px" (closed)="cat.set(null)">
        <app-form [fields]="[{ key: 'name', label: 'اسم القسم', required: true, full: true }]" [value]="c" (save)="saveCat($event)" (cancel)="cat.set(null)" />
      </app-modal>
    }
  `,
})
export class Products {
  async del(p: Product) {
    const used = this.d.sales.items().some((s) => s.items.some((i) => i.productId === p.id));
    if (used) return this.ui.error('لا يمكن حذف صنف له حركة بيع مسجلة. أوقفه بدل حذفه.');
    if (!(await this.ui.confirm('حذف الصنف ' + p.name + ' نهائياً؟', 'حذف', true))) return;
    try { await this.d.products.remove(p.id, { product: p.name, price: p.price, stock: p.stock }); this.ui.toast('تم حذف الصنف'); } catch (e) { this.ui.error(e); }
  }
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected money = money;
  protected num = num;
  protected tab = signal<'p' | 'c'>('p');
  protected form = signal<Record<string, any> | null>(null);
  protected cat = signal<Record<string, any> | null>(null);
  protected busy = signal(false);
  protected key = (p: Product) => `${p.name} ${p.barcode} ${p.sku} ${this.d.catName(p.categoryId)}`;
  protected get cols(): Col<Product>[] {
    const c: Col<Product>[] = [
      { label: 'المنتج', val: (p) => (p.image ? '🖼 ' : '') + p.name },
      { label: 'الباركود', val: (p) => p.barcode, cls: 'ltr' },
      { label: 'القسم', val: (p) => this.d.catName(p.categoryId) },
      ...(this.auth.can('costs.view') ? [{ label: 'التكلفة', val: (p: Product) => money(this.costNow(p.id)), raw: (p: Product) => this.costNow(p.id) }] : []),
      { label: 'سعر البيع', val: (p) => money(p.price), raw: (p) => p.price },
      { label: 'سعر الجملة', val: (p) => (p.priceWholesale ? money(p.priceWholesale) : '—'), raw: (p) => p.priceWholesale ?? 0 },
      { label: 'الصلاحية', badge: (p) => expiryBadge(p) },
      { label: 'المخزون', val: (p) => num(p.stock) + ' ' + p.unit, raw: (p) => p.stock },
      { label: 'الحالة', badge: (p) => !p.active ? { t: 'موقوف', k: 'muted' as const } : p.stock <= 0 ? { t: 'نفد', k: 'danger' as const } : p.stock <= p.minStock ? { t: 'منخفض', k: 'warn' as const } : { t: 'متوفر', k: 'success' as const } },
    ];
    return c;
  }
  protected acts = computed<RowAction<Product>[]>(() => [
    ...(this.auth.can('products.edit') ? [
      { label: 'تعديل', icon: '✏', run: (p: Product) => this.form.set({ ...p, price: Math.round(p.price * 100) / 100, cost: Math.round(this.costNow(p.id) * 100) / 100, priceWholesale: p.priceWholesale ? Math.round(p.priceWholesale * 100) / 100 : p.priceWholesale }) },
      { label: 'إيقاف', icon: '⛔', kind: 'danger' as const, show: (p: Product) => p.active, run: (p: Product) => this.setActive(p, false) },
      { label: 'تفعيل', icon: '✅', show: (p: Product) => !p.active, run: (p: Product) => this.setActive(p, true) },
    ] : []),
    { label: 'ملصق باركود', icon: '🏷', run: (p: Product) => this.label(p) },
    ...(this.auth.can('products.edit') ? [{ label: 'حذف', icon: '🗑', kind: 'danger' as const, run: (p: Product) => this.del(p) }] : []),
  ]);
  protected catCols: Col<Category>[] = [
    { label: 'القسم', val: (c) => c.name },
    { label: 'عدد المنتجات', val: (c) => num(this.d.products.items().filter((p) => p.categoryId === c.id).length) },
  ];
  protected catActs = computed<RowAction<Category>[]>(() => this.auth.can('products.edit') ? [
    { label: 'تعديل', icon: '✏', run: (c) => this.cat.set({ ...c }) },
    { label: 'حذف', icon: '🗑', kind: 'danger', run: (c) => this.delCat(c) },
  ] : []);
  protected fields = computed<Field[]>(() => {
    const isNew = !this.form()?.['id'];
    const dup = (v: Record<string, any>) => {
      const b = String(v['barcode'] ?? '').trim();
      return b && this.d.products.items().some((p) => p.barcode === b && p.id !== v['id']) ? 'هذا الباركود مستخدم لمنتج آخر' : null;
    };
    return [
      { key: 'name', label: 'اسم المنتج', required: true, full: true, minLen: 2 },
      { key: 'barcode', label: 'الباركود', ltr: true, validate: dup, hint: 'اتركه فارغاً أو اضغط توليد' },
      { key: 'sku', label: 'كود داخلي (SKU)', ltr: true },
      { key: 'categoryId', label: 'القسم', type: 'select', required: true, options: this.d.categories.items().map((c) => ({ v: c.id, l: c.name })) },
      { key: 'unit', label: 'الوحدة', type: 'select', required: true, options: this.unitOptions() },
      { key: 'cost', label: 'سعر التكلفة', type: 'number', required: this.auth.can('costs.view'), min: 0, hide: () => !this.auth.can('costs.view') },
      { key: 'price', label: 'سعر البيع', type: 'number', required: true, min: 0, validate: (v) => (v['price'] < v['cost'] ? null : null) },
      { key: 'stock', label: isNew ? 'الرصيد الافتتاحي' : 'الرصيد الحالي', type: 'number', min: 0, readonly: !isNew, hint: isNew ? '' : 'للتعديل استخدم صفحة المخزون (جرد)' },
      { key: 'minStock', label: 'حد التنبيه (أقل كمية)', type: 'number', min: 0, required: true },
      { key: 'priceWholesale', label: 'سعر الجملة (اختياري)', type: 'number', min: 0, hint: 'لو فاضي، الكاشير بيبيع بسعر القطاعي' },
      { key: 'trackExpiry', label: 'الصنف له تاريخ صلاحية ودفعات (ألبان ومخبوزات)', type: 'checkbox', full: true },
      { key: 'expiry', label: 'تاريخ انتهاء الصلاحية', type: 'date', hide: (v) => !v['trackExpiry'] },
      { key: 'batch', label: 'رقم الدفعة', hide: (v) => !v['trackExpiry'] },
    ];
  });
  /** الوحدات = القائمة الأساسية + أي وحدة مستخدمة فعلاً في المنتجات (عشان ما تبقاش فاضية في التعديل) */
  protected unitOptions = computed(() => {
    const used = new Set(this.d.products.items().map((p) => (p.unit || '').trim()).filter(Boolean));
    const extra = [...used].filter((u) => !BASE_UNITS.includes(u)).map((u) => ({ v: u, l: u }));
    const current = String(this.form()?.['unit'] ?? '').trim();
    const cur = current && !BASE_UNITS.includes(current) && !used.has(current) ? [{ v: current, l: current }] : [];
    return [...UNITS, ...extra, ...cur];
  });
  /** قيم النموذج بمنزلتين عشريتين دايماً (سعر الجملة والتكلفة كانوا بيطلعوا أرقام طويلة) */
  protected fv = computed(() => {
    const f = this.form();
    if (!f) return null;
    const o: Record<string, any> = { ...f };
    for (const k of ['price', 'cost', 'priceWholesale', 'stock', 'minStock']) {
      if (typeof o[k] === 'number') o[k] = Math.round(o[k] * 100) / 100;
    }
    return o;
  });
  /** التكلفة الحالية للصنف من تاريخ التكلفة (مش من مستند الصنف). */
  protected costNow(id: string) { return this.d.costOf(id) ?? 0; }
  newProduct() { this.form.set({ unit: 'قطعة', stock: 0, cost: 0, price: 0, minStock: this.d.meta.get('defaultMinStock') ?? 5, active: true }); }
  async pickImage(e: Event) {
    const inp = e.target as HTMLInputElement;
    const file = inp.files?.[0];
    inp.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return this.ui.error('الصورة كبيرة — اختر صورة أصغر من 4 ميجابايت');
    try {
      const data = await shrinkImage(file, 480, 480, 0.82);
      this.form.update((f) => (f ? { ...f, image: data } : f));
    } catch (err) { this.ui.error(err); }
  }
  clearImage() { this.form.update((f) => (f ? { ...f, image: '' } : f)); }
  genCode() { const c = '2' + String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 900) + 100); this.form.update((f) => ({ ...f, barcode: c })); }
  /* ---------- استيراد من Excel/CSV ---------- */
  protected importOpen = signal(false);
  protected importText = signal('');
  /** الأخطاء بتتحسب من نفس دالة التحليل، مش بتتكتب جوه computed */
  /** تقسيم سطر CSV مع احترام علامات التنصيص */
  private splitCsv(line: string): string[] {
    const out: string[] = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if ((ch === ',' || ch === ';' || ch === '\t') && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }
  private parseImport() {
    const lines = this.importText().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return { rows: [], errs: [] };
    const head = this.splitCsv(lines[0]).map((h) => h.toLowerCase());
    const hasHeader = head.some((h) => /name|اسم|barcode|باركود|price|سعر/.test(h));
    const idx = (names: string[], fallback: number) => { const i = head.findIndex((h) => names.some((n) => h.includes(n))); return i >= 0 ? i : fallback; };
    const iName = hasHeader ? idx(['name', 'اسم'], 0) : 0;
    const iBar = hasHeader ? idx(['barcode', 'باركود'], 1) : 1;
    const iCat = hasHeader ? idx(['category', 'قسم'], 2) : 2;
    const iPrice = hasHeader ? idx(['price', 'بيع'], 3) : 3;
    const iCost = hasHeader ? idx(['cost', 'تكلفة'], 4) : 4;
    const iStock = hasHeader ? idx(['stock', 'رصيد'], 5) : 5;
    const iMin = hasHeader ? idx(['min', 'تنبيه'], 6) : 6;
    const iUnit = hasHeader ? idx(['unit', 'وحدة'], 7) : 7;
    const iWhole = hasHeader ? idx(['wholesale', 'جملة'], 8) : 8;
    const iExp = hasHeader ? idx(['expiry', 'صلاحية'], 9) : 9;
    const rows: { name: string; barcode: string; category: string; price: number; cost: number; stock: number; minStock: number; unit: string; priceWholesale: number; expiry: string }[] = [];
    const errs: string[] = [];
    const body = hasHeader ? lines.slice(1) : lines;
    body.forEach((line, n) => {
      const c = this.splitCsv(line);
      const name = (c[iName] ?? '').trim();
      if (!name) { errs.push(`سطر ${n + (hasHeader ? 2 : 1)}: اسم فاضي`); return; }
      const price = Number((c[iPrice] ?? '').replace(/[^0-9.]/g, '')) || 0;
      const cost = Number((c[iCost] ?? '').replace(/[^0-9.]/g, '')) || 0;
      if (!(price > 0)) { errs.push(`سطر ${n + (hasHeader ? 2 : 1)}: سعر البيع صفر أو غير صالح`); return; }
      rows.push({
        name, barcode: (c[iBar] ?? '').trim(), category: (c[iCat] ?? '').trim(),
        price, cost, stock: Number((c[iStock] ?? '').replace(/[^0-9.-]/g, '')) || 0,
        minStock: Number((c[iMin] ?? '').replace(/[^0-9.-]/g, '')) || 0,
        unit: (c[iUnit] ?? '').trim() || 'قطعة',
        priceWholesale: Number((c[iWhole] ?? '').replace(/[^0-9.]/g, '')) || 0,
        expiry: (c[iExp] ?? '').trim(),
      });
    });
    return { rows, errs };
  }
  protected importPreview = computed(() => this.parseImport().rows);
  protected importErrors = computed(() => this.parseImport().errs);
  setImportText(v: string) { this.importText.set(v); }
  closeImport() { this.importOpen.set(false); this.importText.set(''); }
  onImportFile(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => this.importText.set(String(reader.result ?? ''));
    reader.readAsText(file);
  }
  async runImport() {
    const rows = this.importPreview();
    if (!rows.length) return;
    this.busy.set(true);
    let added = 0, updated = 0;
    try {
      const cats = new Map(this.d.categories.items().map((c) => [c.name.trim(), c.id]));
      for (const r of rows) {
        let categoryId = '';
        if (r.category) {
          if (!cats.has(r.category)) {
            const id = await this.d.categories.add({ name: r.category });
            cats.set(r.category, id);
          }
          categoryId = cats.get(r.category)!;
        }
        const payload: Record<string, unknown> = {
          name: r.name, barcode: r.barcode, categoryId, unit: r.unit,
          price: Math.round(r.price * 100) / 100,
          stock: r.stock, minStock: r.minStock, active: true,
          priceWholesale: r.priceWholesale ? Math.round(r.priceWholesale * 100) / 100 : 0,
          expiry: r.expiry || '', trackExpiry: !!r.expiry,
        };
        const existing = r.barcode ? this.d.products.items().find((p) => p.barcode === r.barcode) : undefined;
        let pid = existing?.id ?? '';
        if (existing) { delete payload['stock']; await this.d.products.update(existing.id, payload, { product: r.name, source: 'استيراد' }); updated++; }
        else { pid = await this.d.products.add(payload); added++; }
        // التكلفة بتتحفظ في تاريخ التكلفة مش على الصنف
        if (pid && r.cost > 0) await this.d.setCost(pid, r.cost);
      }
      this.ui.toast(`تم الاستيراد: ${num(added)} جديد · ${num(updated)} محدّث`);
      this.closeImport();
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }

  async saveProduct(v: Record<string, any>) {
    this.busy.set(true);
    try {
      const cur = this.form()!;
      const data: Record<string, any> = { ...v, active: cur['active'] ?? true };
      // التكلفة مش بتتخزن على مستند الصنف — بتتسجل في تاريخ التكلفة بتاريخ النهاردة
      const newCost = this.auth.can('costs.view') && data['cost'] !== undefined ? Number(data['cost']) : null;
      delete data['cost'];
      // الأسعار بتتخزن بمنزلتين عشان ما تظهرش أرقام زي 8.100000381
      for (const k of ['price', 'cost', 'priceWholesale', 'stock', 'minStock']) {
        if (data[k] !== undefined && data[k] !== '' && data[k] !== null) data[k] = Math.round(Number(data[k]) * 100) / 100;
      }
      if (cur['id']) {
        delete data['stock'];
        const before = this.d.products.get(cur['id']);
        const changes: Record<string, unknown> = {};
        if (before && Number(before.price) !== Number(data['price'])) changes['سعر البيع'] = `${before.price} → ${data['price']}`;
        const prevCost = before ? this.costNow(cur['id']) : 0;
        // قيمة التكلفة مش بتتكتب في السجل: السجل مقروء لمن عنده users.view، والتكلفة لصاحب costs.view بس
        if (before && newCost !== null && Number(prevCost) !== Number(newCost)) changes['التكلفة'] = 'اتغيرت';
        if (before && (before.priceWholesale ?? 0) !== (data['priceWholesale'] ?? 0)) changes['سعر الجملة'] = `${before.priceWholesale ?? 0} → ${data['priceWholesale'] ?? 0}`;
        if (before && (before.expiry ?? '') !== (data['expiry'] ?? '')) changes['الصلاحية'] = `${before.expiry ?? '—'} → ${data['expiry'] ?? '—'}`;
        await this.d.products.update(cur['id'], data, Object.keys(changes).length ? { product: before?.name, ...changes } : {});
        if (newCost !== null) await this.d.setCost(cur['id'], newCost);
      }
      else {
        if (!data['barcode']) data['barcode'] = '2' + String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 900) + 100);
        const id = await this.d.products.add(data);
        if (newCost !== null) await this.d.setCost(id, newCost);
      }
      this.form.set(null); this.ui.toast('تم حفظ المنتج');
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
  async setActive(p: Product, a: boolean) { await this.d.products.update(p.id, { active: a }); this.ui.toast(a ? 'تم التفعيل' : 'تم الإيقاف'); }
  async saveCat(v: Record<string, any>) {
    const cur = this.cat()!;
    if (this.d.categories.items().some((c) => c.name === v['name'] && c.id !== cur['id'])) return this.ui.toast('القسم موجود بالفعل', 'err');
    if (cur['id']) await this.d.categories.update(cur['id'], v); else await this.d.categories.add(v);
    this.cat.set(null); this.ui.toast('تم الحفظ');
  }
  async delCat(c: Category) {
    if (this.d.products.items().some((p) => p.categoryId === c.id)) return this.ui.toast('القسم يحتوي منتجات. انقلها أولاً', 'err');
    if (await this.ui.confirm(`حذف قسم ${c.name}؟`, 'حذف', true)) { await this.d.categories.remove(c.id, { category: c.name }); this.ui.toast('تم الحذف'); }
  }
  label(p: Product) {
    if (!p.barcode) return this.ui.toast('المنتج بلا باركود', 'err');
    const body = `<div style="width:56mm;height:36mm;padding:2mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;overflow:hidden;border:1px dashed #bbb;border-radius:2mm">
      <div style="width:100%;font-size:10px;font-weight:700;line-height:1.25;text-align:center;max-height:26px;overflow:hidden">${esc(p.name)}</div>
      <div style="width:50mm;text-align:center">${code128Svg(p.barcode, 40)}</div>
      <div style="font-size:9px;letter-spacing:1px;direction:ltr">${esc(p.barcode)}</div>
      <div style="font-size:13px;font-weight:800">${money(p.price)}</div>
    </div>`;
    printDoc('ملصق ' + p.name, body, '80mm');
  }
}
