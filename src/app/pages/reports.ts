import { Component, computed, inject, signal } from '@angular/core';
import { BarChart, Donut } from '../core/charts';
import { addDays, dayKey, groupBy, money, num, round2, sumBy } from '../core/fmt';
import { AppTable, type Col } from '../core/ui';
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
        <button class="btn" (click)="print()"><i class="ic ic-printer"></i> طباعة التقرير</button>
      </div>
    </div>
    <div class="grid g-4">
      <div class="card stat"><div class="icon"><i class="ic ic-money"></i></div><div><div class="label">صافي المبيعات</div><div class="value">{{ money(net()) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-chart"></i></div><div><div class="label">مجمل الربح</div><div class="value up">{{ money(profit()) }}</div></div></div>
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
          <div class="card stat"><div class="icon"><i class="ic ic-box"></i></div><div><div class="label">قيمة المخزون بالتكلفة</div><div class="value">{{ money(stockCost()) }}</div></div></div>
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
    }
  `,
})
export class Reports {
  protected d = inject(Data);
  protected num = num; protected money = money;
  protected from = signal(dayKey(addDays(new Date(), -29)));
  protected to = signal(dayKey());
  protected tab = signal<'over' | 'prod' | 'cash' | 'stock' | 'debt'>('over');
  protected tabs = [{ k: 'over', l: 'نظرة عامة' }, { k: 'prod', l: 'المنتجات' }, { k: 'cash', l: 'الكاشير' }, { k: 'stock', l: 'المخزون' }, { k: 'debt', l: 'الذمم' }] as const;
  range(n: number) { this.from.set(dayKey(addDays(new Date(), -n))); this.to.set(dayKey()); }
  print() { window.print(); }

  protected sales = computed(() => this.d.sales.items().filter((s) => s.date >= this.from() && s.date <= this.to()));
  protected rets = computed(() => this.d.returns.items().filter((r) => r.date >= this.from() && r.date <= this.to()));
  protected retTotal = computed(() => sumBy(this.rets(), (r) => r.total));
  protected net = computed(() => round2(sumBy(this.sales(), (s) => s.total) - this.retTotal()));
  protected profit = computed(() => {
    const cogs = sumBy(this.sales(), (s) => sumBy(s.items, (i) => i.qty * i.cost));
    const rc = sumBy(this.rets(), (r) => sumBy(r.items, (i) => i.qty * i.cost));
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
        a.qty += i.qty; a.revenue += i.qty * i.price * ratio; a.profit += (i.price * ratio - i.cost) * i.qty; a.count++;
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
    { label: 'الربح', val: (a) => money(a.profit), raw: (a) => a.profit },
  ];
  protected stockCost = computed(() => sumBy(this.d.products.items().filter((p) => p.active), (p) => Math.max(0, p.stock) * p.cost));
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
}
