import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { dateTimeAr, num, money, sumBy } from '../core/fmt';
import { AppForm, AppTable, Modal, Ui, type Col, type RowAction } from '../core/ui';
import { Data, type Product, type StockMove } from '../data';

const TYPES: Record<string, string> = { sale: 'بيع', return: 'مرتجع', purchase: 'شراء', adjust: 'جرد' };

@Component({
  selector: 'app-stock',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="grid g-3">
      <div class="card stat"><div class="icon"><i class="ic ic-box"></i></div><div><div class="label">أصناف نشطة</div><div class="value">{{ num(active().length) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-alert"></i></div><div><div class="label">تحت حد التنبيه</div><div class="value" [class.down]="d.lowStock().length">{{ num(d.lowStock().length) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-money"></i></div><div><div class="label">قيمة المخزون (بالتكلفة)</div><div class="value">{{ money(value()) }}</div></div></div>
    </div>
    @if (d.lowStock().length) {
      <div class="warn-box">تنبيه: {{ d.lowStock().length }} صنف وصل لحد إعادة الطلب أو أقل: {{ lowNames() }}</div>
    }
    <div class="tabs no-print">
      <button [class.on]="tab() === 's'" (click)="tab.set('s')">الأرصدة</button>
      <button [class.on]="tab() === 'l'" (click)="tab.set('l')">تنبيهات النقص</button>
      <button [class.on]="tab() === 'm'" (click)="tab.set('m')">حركة المخزون</button>
      <button [class.on]="tab() === 'o'" (click)="tab.set('o')">اقتراح طلب بضاعة</button>
    </div>
    @if (tab() === 'o') {
      <div class="card">
        <div class="toolbar">
          <span class="chip">تغطية {{ num(coverDays()) }} يوم</span>
          <button class="btn sm" (click)="coverDays.set(7)">أسبوع</button>
          <button class="btn sm" (click)="coverDays.set(14)">أسبوعين</button>
          <button class="btn sm" (click)="coverDays.set(30)">شهر</button>
          <span class="sp"></span>
          <button class="btn" (click)="copyOrder()"><i class="ic ic-file"></i> نسخ قائمة الطلب</button>
        </div>
        <p class="muted small" style="margin-bottom:10px">الكمية المقترحة = (متوسط البيع اليومي في آخر ٣٠ يوم × تغطية {{ num(coverDays()) }} يوم) + حد التنبيه − الرصيد الحالي. الأصناف اللي ملهاش بيع خلال الفترة مش داخلة.</p>
        <app-table [rows]="suggested()" [cols]="orderCols" csv="order-suggestion" [title]="'اقتراح طلب بضاعة'" [searchable]="false" />
      </div>
    } @else {
    <div class="card">
      @if (tab() === 'm') {
        <app-table [rows]="moves()" [cols]="mCols" csv="stock-moves" [title]="'حركة المخزون'" [pageSize]="20" placeholder="بحث باسم الصنف…" />
      } @else {
        <app-table [rows]="tab() === 'l' ? d.lowStock() : active()" [cols]="cols" [actions]="acts()" csv="stock" [title]="'المخزون'" placeholder="بحث بالاسم أو الباركود…" [searchKeys]="key" />
      }
    </div>
    }
    @if (adj(); as p) {
      <app-modal [title]="'جرد: ' + p.name" width="440px" (closed)="adj.set(null)">
        <p class="muted small" style="margin-bottom:10px">الرصيد المسجل: {{ num(p.stock) }} {{ p.unit }}</p>
        <app-form [fields]="[{ key: 'counted', label: 'الكمية الفعلية بعد الجرد', type: 'number', required: true, min: 0, full: true }, { key: 'note', label: 'السبب', type: 'select', required: true, full: true, options: reasons }]"
          [value]="{ counted: p.stock }" (save)="save(p, $event)" (cancel)="adj.set(null)" />
      </app-modal>
    }
  `,
})
export class Stock {
  protected d = inject(Data);
  private auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money;
  protected tab = signal<'s' | 'l' | 'm' | 'o'>('s');
  protected coverDays = signal(14);
  /** متوسط البيع اليومي لكل صنف في آخر ٣٠ يوم — أساس اقتراح الطلب. */
  private sold30 = computed(() => {
    const from = new Date(); from.setDate(from.getDate() - 30);
    const fromKey = from.toISOString().slice(0, 10);
    const m = new Map<string, number>();
    for (const s of this.d.sales.items()) {
      if (s.date < fromKey) continue;
      for (const i of s.items) m.set(i.productId, (m.get(i.productId) ?? 0) + i.qty);
    }
    return m;
  });
  protected suggested = computed(() => {
    const cover = this.coverDays();
    return this.active()
      .map((p) => {
        const sold = this.sold30().get(p.id) ?? 0;
        const perDay = sold / 30;
        const need = Math.ceil(perDay * cover + (p.minStock ?? 0) - p.stock);
        return { ...p, sold, perDay: Math.round(perDay * 100) / 100, suggest: sold > 0 ? Math.max(0, need) : 0, cost: Math.max(0, need) * (this.d.costOf(p.id) ?? 0) };
      })
      .filter((p) => p.suggest > 0)
      .sort((a, b) => b.cost - a.cost);
  });
  protected canCost() { return this.auth.can('costs.view'); }
  protected orderCols: Col<any>[] = [
    { label: 'الصنف', val: (p) => p.name },
    { label: 'الرصيد', val: (p) => num(p.stock), raw: (p) => p.stock },
    { label: 'مبيع ٣٠ يوم', val: (p) => num(p.sold), raw: (p) => p.sold },
    { label: 'متوسط يومي', val: (p) => num(p.perDay), raw: (p) => p.perDay },
    { label: 'الكمية المقترحة', val: (p) => num(p.suggest), raw: (p) => p.suggest },
    ...(this.canCost() ? [{ label: 'تكلفة تقديرية', val: (p: any) => money(p.cost), raw: (p: any) => p.cost }] : []),
  ];
  async copyOrder() {
    const rows = this.suggested();
    if (!rows.length) return this.ui.toast('مفيش أصناف محتاجة طلب دلوقتي');
    const lines = rows.map((p) => `${p.name}: ${num(p.suggest)} ${p.unit ?? ''}`.trim());
    const total = rows.reduce((n, p) => n + p.cost, 0);
    const txt = 'قائمة طلب بضاعة — ' + new Date().toLocaleDateString('ar-EG') + '\n' + lines.join('\n') + (this.canCost() ? `\n\nتكلفة تقديرية: ${money(total)}` : '');
    try { await navigator.clipboard.writeText(txt); this.ui.toast('تم نسخ قائمة الطلب'); }
    catch { this.ui.toast('المتصفح منع النسخ', 'err'); }
  }
  protected adj = signal<Product | null>(null);
  protected reasons = ['جرد دوري', 'تالف', 'فاقد / عجز', 'زيادة', 'تصحيح خطأ'].map((r) => ({ v: r, l: r }));
  protected active = computed(() => this.d.products.items().filter((p) => p.active));
  protected value = computed(() => this.canCost() ? sumBy(this.active(), (p) => Math.max(0, p.stock) * (this.d.costOf(p.id) ?? 0)) : 0);
  protected lowNames = computed(() => this.d.lowStock().slice(0, 5).map((p) => p.name).join('، ') + (this.d.lowStock().length > 5 ? '…' : ''));
  protected moves = computed(() => [...this.d.moves.items()].sort((a, b) => b.at.localeCompare(a.at)));
  protected key = (p: Product) => `${p.name} ${p.barcode}`;
  protected cols: Col<Product>[] = [
    { label: 'الصنف', val: (p) => p.name },
    { label: 'القسم', val: (p) => this.d.catName(p.categoryId) },
    { label: 'الرصيد', val: (p) => num(p.stock) + ' ' + p.unit, raw: (p) => p.stock },
    { label: 'حد التنبيه', val: (p) => num(p.minStock), raw: (p) => p.minStock },
    ...(this.canCost() ? [{ label: 'قيمة الرصيد', val: (p: Product) => money(Math.max(0, p.stock) * (this.d.costOf(p.id) ?? 0)), raw: (p: Product) => p.stock * (this.d.costOf(p.id) ?? 0) }] : []),
    { label: 'الحالة', badge: (p) => p.stock <= 0 ? { t: 'نفد', k: 'danger' } : p.stock <= p.minStock ? { t: 'منخفض', k: 'warn' } : { t: 'جيد', k: 'success' } },
  ];
  protected mCols: Col<StockMove>[] = [
    { label: 'التاريخ', val: (m) => dateTimeAr(m.at), raw: (m) => m.at },
    { label: 'الصنف', val: (m) => m.productName },
    { label: 'النوع', badge: (m) => ({ t: TYPES[m.type] ?? m.type, k: m.qty < 0 ? 'danger' : 'success' }) },
    { label: 'الكمية', val: (m) => (m.qty > 0 ? '+' : '') + num(m.qty), raw: (m) => m.qty },
    { label: 'المرجع', val: (m) => m.ref + (m.note ? ' · ' + m.note : '') },
    { label: 'بواسطة', val: (m) => m.by },
  ];
  protected acts = computed<RowAction<Product>[]>(() => this.auth.can('stock.adjust') ? [{ label: 'جرد / تسوية', icon: '🧮', run: (p) => this.adj.set(p) }] : []);
  async save(p: Product, v: Record<string, any>) {
    if (v['counted'] === p.stock) { this.adj.set(null); return; }
    try { await this.d.adjustStock(p, v['counted'], v['note']); this.adj.set(null); this.ui.toast('تمت التسوية'); } catch (e) { this.ui.error(e); }
  }
}
