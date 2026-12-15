import { Component, computed, inject, signal } from '@angular/core';
import { BarChart, Donut } from '../core/charts';
import { addDays, dayKey, dateAr, groupBy, money, num, round2, sumBy, whatsappShare } from '../core/fmt';
import { Auth } from '../core/auth';
import { AppTable, Ui, type Col } from '../core/ui';
import { Data } from '../data';

interface Agg { name: string; qty: number; revenue: number; profit: number; count: number }

@Component({
  selector: 'app-reports',
  imports: [AppTable, BarChart, Donut],
  template: `
    <div class="card no-print">
      <div class="toolbar">
        <label class="small muted">من</label><input class="input" style="width:160px" type="date" [value]="from()" (change)="from.set($any($event.target).value)" />
        <label class="small muted">إلى</label><input class="input" style="width:160px" type="date" [value]="to()" (change)="to.set($any($event.target).value)" />
        <button class="btn sm" (click)="range(0)">اليوم</button>
        <button class="btn sm" (click)="range(6)">7 أيام</button>
        <button class="btn sm" (click)="range(29)">30 يوماً</button>
        <span class="sp"></span>
        <button class="btn" (click)="whatsapp()">تقرير واتساب</button>
        <button class="btn" (click)="print()"><i class="ic ic-printer"></i> طباعة التقرير</button>
      </div>
    </div>
    <div class="grid g-4">
      <div class="card stat"><div class="icon"><i class="ic ic-money"></i></div><div><div class="label">صافي المبيعات</div><div class="value">{{ money(net()) }}</div></div></div>
      @if (auth.can('costs.view')) {
        <div class="card stat"><div class="icon"><i class="ic ic-chart"></i></div><div><div class="label">مجمل الربح</div><div class="value up">{{ money(profit()) }}</div></div></div>
      }
      <div class="card stat"><div class="icon"><i class="ic ic-receipt"></i></div><div><div class="label">عدد الفواتير</div><div class="value">{{ num(sales().length) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-arrow-left"></i></div><div><div class="label">المرتجعات</div><div class="value down">{{ money(retTotal()) }}</div></div></div>
    </div>
    <div class="tabs no-print">
      @for (t of tabs; track t.k) { <button [class.on]="tab() === t.k" (click)="tab.set(t.k)">{{ t.l }}</button> }
    </div>
    @switch (tab()) {
      @case ('over') {
        <div class="grid g-21">
          <div class="card"><h3>المبيعات اليومية</h3>
            @if (days().labels.length) { <app-bar-chart [labels]="days().labels" [values]="days().values" /> } @else { <div class="empty">لا مبيعات في الفترة</div> }
          </div>
          <div class="card"><h3>طرق الدفع</h3>
            <app-donut [labels]="['نقدي', 'بطاقة', 'محفظة', 'آجل']" [values]="pay()" />
          </div>
        </div>
        <div class="card"><h3>المبيعات حسب القسم</h3><app-table [rows]="byCat()" [cols]="aggCols" [searchable]="false" csv="by-category" [title]="'المبيعات حسب القسم'" /></div>
      }
      @case ('prod') { <div class="card"><h3>أفضل المنتجات مبيعاً</h3><app-table [rows]="byProduct()" [cols]="aggCols" csv="top-products" [title]="'الأكثر مبيعاً'" /></div> }
      @case ('cash') { <div class="card"><h3>أداء الكاشير</h3><app-table [rows]="byCashier()" [cols]="aggCols" [searchable]="false" csv="cashiers" [title]="'الورديات حسب الكاشير'" /></div> }
      @case ('stock') {
        <div class="grid g-2">
          @if (auth.can('costs.view')) {
            <div class="card stat"><div class="icon"><i class="ic ic-box"></i></div><div><div class="label">قيمة المخزون بالتكلفة</div><div class="value">{{ money(stockCost()) }}</div></div></div>
          }
          <div class="card stat"><div class="icon"><i class="ic ic-tag"></i></div><div><div class="label">قيمة المخزون بسعر البيع</div><div class="value">{{ money(stockSale()) }}</div></div></div>
        </div>
        <div class="card"><h3>أصناف تحت حد التنبيه</h3><app-table [rows]="d.lowStock()" [cols]="lowCols" [searchable]="false" csv="low-stock" [title]="'نواقص المخزون'" /></div>
      }
      @case ('debt') {
        <div class="grid g-2">
          <div class="card"><h3>مديونيات العملاء ({{ money(custDebt()) }})</h3><app-table [rows]="debtors()" [cols]="debtCols" [searchable]="false" csv="customer-debts" [title]="'مديونية العملاء'" /></div>
          <div class="card"><h3>مستحقات الموردين ({{ money(suppDue()) }})</h3><app-table [rows]="creditors()" [cols]="debtCols" [searchable]="false" csv="supplier-dues" [title]="'مستحقات الموردين'" /></div>
        </div>
      }
      @case ('ins') {
        <div class="card no-print">
          <div class="toolbar">
            <label class="small muted">فترة الركود</label>
            @for (d of deadWindows; track d) { <button class="btn sm" [class.primary]="deadDays() === d" (click)="deadDays.set(d)">{{ num(d) }} يوم</button> }
            <span class="sp"></span>
            <span class="chip">بضاعة راكدة بقيمة {{ money(deadValue()) }}</span>
          </div>
        </div>
        <div class="card">
          <h3>أصناف راكدة (مفيش عليها بيع من {{ num(deadDays()) }} يوم)</h3>
          <app-table [rows]="dead()" [cols]="deadCols" csv="dead-stock" [title]="'البضاعة الراكدة'" />
        </div>
        <div class="grid g-2">
          @if (auth.can('costs.view')) {
            <div class="card"><h3>أعلى ١٠ أصناف ربحاً</h3><app-table [rows]="topProfit()" [cols]="aggCols" [searchable]="false" csv="top-profit" [title]="'أعلى ربح'" /></div>
          }
          <div class="card"><h3>ساعات الذروة (عدد الفواتير)</h3>
            @if (peak().some((v) => v > 0)) { <app-bar-chart [labels]="peakLabels" [values]="peak()" /> } @else { <div class="empty">لا فواتير في الفترة</div> }
          </div>
        </div>
      }
      @case ('close') {
        <div class="card no-print">
          <div class="toolbar">
            <label class="small muted">يوم الإغلاق</label>
            <input class="input" style="width:170px" type="date" [value]="zDay()" (change)="zDay.set($any($event.target).value)" />
            <button class="btn sm" (click)="zToday()">اليوم</button>
            <button class="btn sm" (click)="zYesterday()">أمس</button>
            <span class="sp"></span>
            <button class="btn" (click)="print()"><i class="ic ic-printer"></i> طباعة</button>
            <button class="btn" (click)="copyReport()"><i class="ic ic-file"></i> نسخ للتقرير (واتساب)</button>
          </div>
        </div>
        <div class="card z-head">
          <div>
            <div class="z-title">تقرير إغلاق اليوم</div>
            <div class="muted small">{{ dateAr(zDay()) }} · {{ d.meta.get('storeName') || 'المتجر' }}</div>
          </div>
          <div class="z-stamp">{{ num(zSales().length) }} فاتورة</div>
        </div>
        <div class="grid g-4">
          <div class="card stat"><div class="icon"><i class="ic ic-money"></i></div><div><div class="label">إجمالي المبيعات</div><div class="value">{{ money(zGross()) }}</div></div></div>
          <div class="card stat"><div class="icon"><i class="ic ic-arrow-left"></i></div><div><div class="label">المرتجعات</div><div class="value down">{{ money(zRet()) }}</div></div></div>
          <div class="card stat"><div class="icon"><i class="ic ic-tag"></i></div><div><div class="label">الخصومات</div><div class="value">{{ money(zDisc()) }}</div></div></div>
          <div class="card stat"><div class="icon"><i class="ic ic-chart"></i></div><div><div class="label">صافي المبيعات</div><div class="value up">{{ money(zNet()) }}</div></div></div>
        </div>
        <div class="grid g-2">
          <div class="card">
            <h3>تحصيل اليوم حسب طريقة الدفع</h3>
            <div class="z-rows">
              <div class="z-row"><span>نقدي</span><b>{{ money(zCashIn()) }}</b></div>
              <div class="z-row"><span>بطاقة</span><b>{{ money(zCardIn()) }}</b></div>
              <div class="z-row"><span>محفظة إلكترونية</span><b>{{ money(zWalletIn()) }}</b></div>
              <div class="z-row"><span>آجل (على العملاء)</span><b>{{ money(zCreditIn()) }}</b></div>
              <div class="z-row"><span>تحصيل آجل اليوم (نقدي)</span><b>{{ money(zDebtCash()) }}</b></div>
              <div class="z-row total"><span>النقدية المتوقعة في الدرج من مبيعات اليوم</span><b>{{ money(zExpectedCash()) }}</b></div>
            </div>
          </div>
          <div class="card">
            <h3>مصروفات اليوم</h3>
            <div class="z-rows">
              @for (e of zExp(); track e.id) { <div class="z-row"><span>{{ e.category }}{{ e.note ? ' · ' + e.note : '' }}</span><b>{{ money(e.amount) }}</b></div> }
              @empty { <div class="empty">لا مصروفات مسجلة اليوم</div> }
              @if (zExp().length) { <div class="z-row total"><span>إجمالي المصروفات</span><b>{{ money(zExpTotal()) }}</b></div> }
            </div>
            @if (zExpCash() > 0) { <div class="hint-box small" style="margin-top:8px">منها {{ money(zExpCash()) }} نقدي — المصروفات المسجلة هنا «من خارج الدرج»، مش بتخصم من نقدية الوردية.</div> }
          </div>
        </div>
        <div class="card">
          <h3>أكثر الأصناف مبيعاً اليوم</h3>
          <div class="z-rows">
            @for (t of zTop(); track t.name) { <div class="z-row"><span>{{ t.name }}</span><b>{{ num(t.qty) }} × · {{ money(t.revenue) }}</b></div> }
            @empty { <div class="empty">لا مبيعات في هذا اليوم</div> }
          </div>
        </div>
      }
    }
  `,
  styles: [`
    .z-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .z-title { font-size: 20px; font-weight: 800; color: var(--brand); }
    .z-stamp { background: var(--brand-soft); color: var(--brand); font-weight: 800; border-radius: 10px; padding: 6px 12px; }
    .z-rows { display: flex; flex-direction: column; gap: 6px; }
    .z-row { display: flex; justify-content: space-between; gap: 12px; padding: 7px 10px; border: 1px solid var(--border); border-radius: 9px; font-size: 13px; }
    .z-row.total { background: var(--brand-soft); border-color: var(--brand); font-weight: 800; }
    @media print { .z-row { break-inside: avoid; } }
  `],
})
export class Reports {
  protected d = inject(Data);
  private ui = inject(Ui);
  private auth = inject(Auth);
  protected num = num; protected money = money; protected dateAr = dateAr; protected dayKey = dayKey; protected addDays = addDays;
  protected from = signal(dayKey(addDays(new Date(), -29)));
  protected to = signal(dayKey());
  protected tab = signal<'over' | 'prod' | 'cash' | 'stock' | 'debt' | 'close' | 'ins'>('over');
  protected tabs = [{ k: 'over', l: 'نظرة عامة' }, { k: 'prod', l: 'المنتجات' }, { k: 'cash', l: 'الكاشير' }, { k: 'stock', l: 'المخزون' }, { k: 'debt', l: 'الذمم' }, { k: 'ins', l: 'تحليلات' }, { k: 'close', l: 'إغلاق اليوم' }] as const;
  range(n: number) { this.from.set(dayKey(addDays(new Date(), -n))); this.to.set(dayKey()); }
  print() { window.print(); }
  /** ملخص الفترة جاهز للإرسال على واتساب بضغطة واحدة. الربح بيظهر بس لصاحب صلاحية التكلفة. */
  whatsapp() {
    const s = this.sales(), p = this.pay();
    const lines = [
      `تقرير المبيعات · ${dateAr(this.to())}`,
      `الفترة: ${dateAr(this.from())} — ${dateAr(this.to())}`,
      `المبيعات: ${money(sumBy(s, (x) => x.total))} · عدد الفواتير: ${num(s.length)}`,
      `نقدي ${money(p[0])} · بطاقة ${money(p[1])} · محفظة ${money(p[2])} · آجل ${money(p[3])}`,
      `المرتجعات: ${money(this.retTotal())}`,
      `الصافي: ${money(this.net())}`,
    ];
    if (this.auth.can('costs.view')) lines.push(`مجمل الربح: ${money(this.profit())}`);
    const low = this.d.products.items().filter((x) => x.active && x.stock <= (x.minStock ?? 0)).length;
    if (low) lines.push(`أصناف محتاجة طلب: ${num(low)}`);
    whatsappShare(lines.join('\n'));
  }

  protected sales = computed(() => this.d.sales.items().filter((s) => s.date >= this.from() && s.date <= this.to()));
  protected rets = computed(() => this.d.returns.items().filter((r) => r.date >= this.from() && r.date <= this.to()));
  protected retTotal = computed(() => sumBy(this.rets(), (r) => r.total));
  protected net = computed(() => round2(sumBy(this.sales(), (s) => s.total) - this.retTotal()));
  /** تكلفة سطر بيع بتكلفة الصنف السارية في تاريخ الفاتورة (مش تكلفته النهاردة). */
  private costOfLine(date: string, i: { productId: string; cost?: number }) {
    const h = this.d.costOf(i.productId, date);
    return h ?? (i.cost ?? 0);
  }
  protected profit = computed(() => {
    // من غير صلاحية التكلفة مفيش تاريخ تكلفة محمّل، فمفيش رقم ربح نعرضه
    if (!this.auth.can('costs.view')) return 0;
    const cogs = sumBy(this.sales(), (s) => sumBy(s.items, (i) => i.qty * this.costOfLine(s.date, i)));
    const rc = sumBy(this.rets(), (r) => sumBy(r.items, (i) => i.qty * this.costOfLine(r.date, i)));
    return round2(sumBy(this.sales(), (s) => s.total - s.tax) - this.retTotal() - cogs + rc);
  });
  protected days = computed(() => {
    const m = groupBy(this.sales(), (s) => s.date);
    const keys = [...m.keys()].sort().slice(-31);
    return { labels: keys.map((k) => k.slice(8) + '/' + k.slice(5, 7)), values: keys.map((k) => sumBy(m.get(k)!, (s) => s.total)) };
  });
  protected pay = computed(() => [sumBy(this.sales(), (s) => s.cash), sumBy(this.sales(), (s) => s.card), sumBy(this.sales(), (s) => s.wallet ?? 0), sumBy(this.sales(), (s) => s.credit)]);

  private agg(keyOf: (s: any, i: any) => string): Agg[] {
    const m = new Map<string, Agg>();
    for (const s of this.sales()) {
      const ratio = s.subtotal ? (s.subtotal - s.discount) / s.subtotal : 1;
      for (const i of s.items) {
        const k = keyOf(s, i);
        const a = m.get(k) ?? { name: k, qty: 0, revenue: 0, profit: 0, count: 0 };
        a.qty += i.qty; a.revenue += i.qty * i.price * ratio; a.profit += (i.price * ratio - this.costOfLine(s.date, i)) * i.qty; a.count++;
        m.set(k, a);
      }
    }
    return [...m.values()].map((a) => ({ ...a, revenue: round2(a.revenue), profit: round2(a.profit) })).sort((a, b) => b.revenue - a.revenue);
  }
  protected byProduct = computed(() => this.agg((_, i) => i.name));
  protected byCat = computed(() => this.agg((_, i) => this.d.catName(this.d.products.get(i.productId)?.categoryId ?? '')));
  protected byCashier = computed(() => this.agg((s) => s.cashierName));
  protected aggCols: Col<Agg>[] = [
    { label: 'البند', val: (a) => a.name },
    { label: 'الكمية', val: (a) => num(a.qty), raw: (a) => a.qty },
    { label: 'المبيعات', val: (a) => money(a.revenue), raw: (a) => a.revenue },
    ...(this.auth.can('costs.view') ? [{ label: 'الربح', val: (a: any) => money(a.profit), raw: (a: any) => a.profit }] : []),
  ];
  protected stockCost = computed(() => sumBy(this.d.products.items().filter((p) => p.active), (p) => Math.max(0, p.stock) * (this.d.costOf(p.id) ?? 0)));
  protected stockSale = computed(() => sumBy(this.d.products.items().filter((p) => p.active), (p) => Math.max(0, p.stock) * p.price));
  protected lowCols: Col<any>[] = [
    { label: 'الصنف', val: (p) => p.name }, { label: 'الرصيد', val: (p) => num(p.stock), raw: (p) => p.stock }, { label: 'حد التنبيه', val: (p) => num(p.minStock) },
    { label: 'القسم', val: (p) => this.d.catName(p.categoryId) },
  ];
  protected debtors = computed(() => this.d.customers.items().filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance));
  protected creditors = computed(() => this.d.suppliers.items().filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance));
  protected custDebt = computed(() => sumBy(this.debtors(), (c) => c.balance));
  protected suppDue = computed(() => sumBy(this.creditors(), (c) => c.balance));
  protected debtCols: Col<any>[] = [{ label: 'الاسم', val: (c) => c.name }, { label: 'الهاتف', val: (c) => c.phone, cls: 'ltr' }, { label: 'المبلغ', val: (c) => money(c.balance), raw: (c) => c.balance }];

  /* ---------- تحليلات: راكد / ربح / ذروة ---------- */
  protected deadDays = signal(30);
  protected deadWindows = [30, 60, 90];
  /** آخر تاريخ بيع لكل صنف في آخر سنة */
  private lastSold = computed(() => {
    const m = new Map<string, string>();
    for (const s of this.d.sales.items()) {
      for (const i of s.items) {
        const prev = m.get(i.productId);
        if (!prev || s.date > prev) m.set(i.productId, s.date);
      }
    }
    return m;
  });
  protected dead = computed(() => {
    const cut = dayKey(addDays(new Date(), -this.deadDays()));
    return this.d.products.items()
      .filter((p) => p.active && p.stock > 0 && (this.lastSold().get(p.id) ?? '') < cut)
      .map((p) => ({ ...p, lastSold: this.lastSold().get(p.id) ?? '—', tied: round2(Math.max(0, p.stock) * (this.d.costOf(p.id) ?? 0)) }))
      .sort((a, b) => b.tied - a.tied);
  });
  protected deadValue = computed(() => round2(sumBy(this.dead(), (p) => p.tied)));
  protected deadCols: Col<any>[] = [
    { label: 'الصنف', val: (p) => p.name },
    { label: 'القسم', val: (p) => this.d.catName(p.categoryId) },
    { label: 'الرصيد', val: (p) => num(p.stock), raw: (p) => p.stock },
    { label: 'قيمة راكدة (تكلفة)', val: (p) => money(p.tied), raw: (p) => p.tied },
    { label: 'آخر بيع', val: (p) => (p.lastSold === '—' ? 'مفيش بيع' : dateAr(p.lastSold)), raw: (p) => p.lastSold },
  ];
  protected topProfit = computed(() => [...this.byProduct()].sort((a, b) => b.profit - a.profit).slice(0, 10));
  protected peakLabels = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
  protected peak = computed(() => {
    const arr = new Array(24).fill(0) as number[];
    for (const s of this.sales()) {
      const h = Number(String(s.at).slice(11, 13));
      if (h >= 0 && h < 24) arr[h]++;
    }
    return arr;
  });

  /* ---------- تقرير إغلاق اليوم (Z) ---------- */
  protected zDay = signal(dayKey());
  zToday() { this.zDay.set(dayKey()); }
  zYesterday() { this.zDay.set(dayKey(addDays(new Date(), -1))); }
  protected zSales = computed(() => this.d.sales.items().filter((s) => s.date === this.zDay()));
  protected zRets = computed(() => this.d.returns.items().filter((r) => r.date === this.zDay()));
  protected zExp = computed(() => this.d.expenses.items().filter((e) => e.date === this.zDay()));
  protected zPays = computed(() => this.d.custPays.items().filter((p) => p.date === this.zDay()));
  protected zGross = computed(() => round2(sumBy(this.zSales(), (s) => s.total)));
  protected zDisc = computed(() => round2(sumBy(this.zSales(), (s) => s.discount)));
  protected zRet = computed(() => round2(sumBy(this.zRets(), (r) => r.total)));
  protected zNet = computed(() => round2(this.zGross() - this.zRet()));
  protected zCashIn = computed(() => round2(sumBy(this.zSales(), (s) => s.cash)));
  protected zCardIn = computed(() => round2(sumBy(this.zSales(), (s) => s.card)));
  protected zWalletIn = computed(() => round2(sumBy(this.zSales(), (s) => s.wallet ?? 0)));
  protected zCreditIn = computed(() => round2(sumBy(this.zSales(), (s) => s.credit)));
  protected zDebtCash = computed(() => round2(sumBy(this.zPays(), (p) => (p.method === 'cash' ? p.amount : 0))));
  protected zRetCash = computed(() => round2(sumBy(this.zRets().filter((r) => r.method === 'cash'), (r) => r.total)));
  protected zExpectedCash = computed(() => round2(this.zCashIn() - this.zRetCash() + this.zDebtCash()));
  protected zExpTotal = computed(() => round2(sumBy(this.zExp(), (e) => e.amount)));
  protected zExpCash = computed(() => round2(sumBy(this.zExp().filter((e) => e.method === 'cash'), (e) => e.amount)));
  protected zTop = computed(() => {
    const m = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const s of this.zSales()) {
      const ratio = s.subtotal ? (s.subtotal - s.discount) / s.subtotal : 1;
      for (const i of s.items) {
        const a = m.get(i.name) ?? { name: i.name, qty: 0, revenue: 0 };
        a.qty += i.qty; a.revenue += i.qty * i.price * ratio;
        m.set(i.name, a);
      }
    }
    return [...m.values()].map((a) => ({ ...a, revenue: round2(a.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, 6);
  });

  /** نص جاهز للصق في واتساب أو أي رسالة — أرقام الإغلاق بس، من غير تفاصيل داخلية. */
  async copyReport() {
    const L: string[] = [];
    L.push(`تقرير إغلاق يوم ${dateAr(this.zDay())} — ${this.d.meta.get('storeName') || 'المتجر'}`);
    L.push(`عدد الفواتير: ${num(this.zSales().length)}`);
    L.push(`إجمالي المبيعات: ${money(this.zGross())}`);
    L.push(`الخصومات: ${money(this.zDisc())}`);
    L.push(`المرتجعات: ${money(this.zRet())}`);
    L.push(`صافي المبيعات: ${money(this.zNet())}`);
    L.push(`نقدي: ${money(this.zCashIn())} · بطاقة: ${money(this.zCardIn())} · محفظة: ${money(this.zWalletIn())} · آجل: ${money(this.zCreditIn())}`);
    if (this.zDebtCash() > 0) L.push(`تحصيل آجل نقدي: ${money(this.zDebtCash())}`);
    L.push(`النقدية المتوقعة في الدرج: ${money(this.zExpectedCash())}`);
    if (this.zExp().length) L.push(`مصروفات اليوم: ${money(this.zExpTotal())}`);
    if (this.zTop().length) L.push('أكثر الأصناف: ' + this.zTop().slice(0, 3).map((t) => `${t.name} (${num(t.qty)})`).join('، '));
    const txt = L.join('\n');
    try { await navigator.clipboard.writeText(txt); this.ui.toast('تم نسخ تقرير اليوم — الصقه في واتساب'); }
    catch { this.ui.toast('المتصفح منع النسخ التلقائي — استخدم زر الطباعة', 'err'); }
  }
}
