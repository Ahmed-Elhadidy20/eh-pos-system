import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BarChart } from '../core/charts';
import { Auth } from '../core/auth';
import { addDays, dayKey, money, num, sumBy } from '../core/fmt';
import { Data } from '../data';
import { clearDemo, demoTotal } from '../seed';
import { Ui } from '../core/ui';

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
    @if (auth.isAdmin && total() > 0) {
      <div class="card" style="border:1px solid var(--warn)">
        <div class="row" style="gap:12px;flex-wrap:wrap;align-items:center">
          <i class="ic ic-flask" style="color:var(--warn);font-size:20px"></i>
          <div class="sp"><b>النظام فيه بيانات تجريبية ({{ total() }} سجل)</b>
            <div class="muted small">امسحها بضغطة واحدة قبل ما تسلّم النظام لعميل حقيقي. البيانات اللي أدخلتها بنفسك مش هتتأثر.</div>
          </div>
          <button class="btn danger" [disabled]="busy()" (click)="wipe()">{{ busy() ? 'جارٍ المسح…' : 'مسح البيانات التجريبية' }}</button>
        </div>
        @if (prog(); as p) { <div class="hint-box" style="margin-top:10px">جارٍ المسح… {{ p.done }} من {{ p.total }}</div> }
      </div>
    }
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

  protected total = computed(() => demoTotal(this.d));
  protected busy = signal(false);
  protected prog = signal<{ done: number; total: number } | null>(null);
  private ui = inject(Ui);
  async wipe() {
    const t = this.total();
    if (!(await this.ui.confirm(`مسح ${t} سجل تجريبي مرة واحدة؟ (أصناف، أقسام، عملاء، موردون، فواتير، مشتريات، ورديات وحركة خزينة). لن تُمس أي بيانات أدخلتها بنفسك.`, 'مسح', true))) return;
    this.busy.set(true);
    try {
      const r = await clearDemo(this.d, (done, total) => this.prog.set({ done, total }));
      if (r.failed) this.ui.error(`تم مسح ${r.deleted} سجل، وتعذر مسح ${r.failed} سجل بسبب صلاحيات القواعد`);
      else this.ui.toast('تم مسح ' + r.deleted + ' سجل تجريبي. النظام فاضي وجاهز للتسليم');
    } catch (e) { this.ui.error(e); }
    this.prog.set(null);
    this.busy.set(false);
  }
}
