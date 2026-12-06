import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BarChart } from '../core/charts';
import { Auth } from '../core/auth';
import { addDays, dayKey, money, num, sumBy } from '../core/fmt';
import { Data } from '../data';

@Component({
  selector: 'app-home',
  imports: [RouterLink, BarChart],
  template: `
    <div class="card">
      <h3><i class="ic ic-user-check"></i> أهلاً {{ auth.profile()?.name }}</h3>
      @if (auth.can('sales.create')) {
        @if (d.myShift(); as s) { <div class="hint-box">وردية #{{ num(s.no) }} مفتوحة. <a routerLink="/cashier" class="link">اذهب للكاشير</a></div> }
        @else { <div class="warn-box">لا توجد وردية مفتوحة. <a routerLink="/shifts" class="link">افتح وردية</a> للبدء في البيع.</div> }
      }
    </div>
    @if (auth.can('sales.view')) {
      <div class="grid g-4">
        <div class="card stat"><div class="icon"><i class="ic ic-money"></i></div><div><div class="label">مبيعات اليوم</div><div class="value">{{ money(todayTotal()) }}</div></div></div>
        <div class="card stat"><div class="icon"><i class="ic ic-receipt"></i></div><div><div class="label">فواتير اليوم</div><div class="value">{{ num(today().length) }}</div></div></div>
        <div class="card stat"><div class="icon"><i class="ic ic-alert"></i></div><div><div class="label">نقص مخزون</div><div class="value" [class.down]="d.lowStock().length">{{ num(d.lowStock().length) }}</div></div></div>
        <div class="card stat"><div class="icon"><i class="ic ic-users"></i></div><div><div class="label">عملاء مدينون</div><div class="value">{{ num(debtors()) }}</div></div></div>
      </div>
      <div class="grid g-21">
        <div class="card"><h3>مبيعات آخر 7 أيام</h3><app-bar-chart [labels]="week().labels" [values]="week().values" /></div>
        <div class="card"><h3>تنبيهات المخزون</h3>
          @for (p of d.lowStock().slice(0, 8); track p.id) { <div class="row" style="padding:6px 0;border-bottom:1px solid var(--border)"><span class="sp">{{ p.name }}</span><span class="badge" [class]="p.stock <= 0 ? 'b-danger' : 'b-warn'">{{ num(p.stock) }}</span></div> }
          @empty { <div class="empty">كل الأصناف بمستوى جيد <i class="ic ic-check"></i></div> }
        </div>
      </div>
    }
  `,
})
export class Home {
  protected d = inject(Data);
  protected auth = inject(Auth);
  protected num = num; protected money = money;
  protected today = computed(() => this.d.sales.items().filter((s) => s.date === dayKey()));
  protected todayTotal = computed(() => sumBy(this.today(), (s) => s.total));
  protected debtors = computed(() => this.d.customers.items().filter((c) => c.balance > 0).length);
  protected week = computed(() => {
    const ds = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6));
    return { labels: ds.map((x) => x.getDate() + '/' + (x.getMonth() + 1)), values: ds.map((x) => sumBy(this.d.sales.items().filter((s) => s.date === dayKey(x)), (s) => s.total)) };
  });
}
