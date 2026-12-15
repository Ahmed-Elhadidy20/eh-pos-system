import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { dateTimeAr, money, num, round2, sumBy } from '../core/fmt';
import { AppForm, AppTable, Modal, Ui, type Col, type Field } from '../core/ui';
import { Data, type Shift } from '../data';
import { printDoc } from '../core/print';
import { esc } from '../core/fmt';

@Component({
  selector: 'app-shifts',
  imports: [AppTable, AppForm, Modal],
  template: `
    @if (d.myShift(); as s) {
      <div class="card">
        <div class="page-head"><h2><i class="ic ic-dot"></i> وردية #{{ num(s.no) }} مفتوحة</h2>
          <span class="muted small">منذ {{ dateTimeAr(s.openedAt) }} · {{ s.openedByName }}</span></div>
        <div class="grid g-4" style="margin:12px 0">
          <div class="card stat"><div><div class="label">افتتاحي</div><div class="value">{{ money(s.openingCash) }}</div></div></div>
          <div class="card stat"><div><div class="label">مبيعات الوردية</div><div class="value">{{ money(sales(s)) }}</div></div></div>
          <div class="card stat"><div><div class="label">حركات الدرج</div><div class="value">{{ money(moves(s)) }}</div></div></div>
          <div class="card stat"><div><div class="label">المتوقع في الدرج</div><div class="value up">{{ money(d.expectedCash(s)) }}</div></div></div>
        </div>
        <div class="hint-box" style="margin:0 0 12px">
          <div class="bold" style="margin-bottom:6px">إزاي اتكوّن «المتوقع في الدرج»؟</div>
          <div class="small">
            افتتاحي {{ money(s.openingCash) }} + مبيعات نقدية {{ money(cashSales(s)) }} − مرتجعات نقدية {{ money(cashReturns(s)) }}
            + إيداعات {{ money(inMoves(s)) }} − مسحوبات {{ money(outMoves(s)) }} + تحصيل عملاء نقدي {{ money(cashCollect(s)) }}
            = <b>{{ money(d.expectedCash(s)) }}</b>
          </div>
          @if (nonCash(s) > 0) {
            <div class="small muted" style="margin-top:6px">
              مبيعات الوردية كلها {{ money(sales(s)) }} — منها {{ money(nonCash(s)) }} بطاقة / محفظة / آجل، ودي مش بتدخل الدرج، عشان كده المتوقع أقل من إجمالي المبيعات.
            </div>
          }
        </div>
        <div class="row" style="flex-wrap:wrap;gap:8px">
          @if (auth.can('cash.move')) {
            <button class="btn" (click)="mv.set('in')"><i class="ic ic-download"></i> إيداع في الدرج</button>
            <button class="btn" (click)="mv.set('out')"><i class="ic ic-upload"></i> سحب / مصروف</button>
          }
          <button class="btn danger" (click)="close.set(s)"><i class="ic ic-lock"></i> إغلاق الوردية</button>
        </div>
        <h3 style="margin:16px 0 8px">حركات الدرج في هذه الوردية</h3>
        <app-table [rows]="myMoves()" [cols]="mvCols" [searchable]="false" empty="لا حركات" />
      </div>
    } @else {
      <div class="card" style="max-width:480px">
        <h3>لا توجد لديك وردية مفتوحة</h3>
        <app-form [fields]="openFields" [value]="{ cash: 0, name: '' }" submitLabel="فتح وردية" [cancelable]="false" (save)="open($event)" />
      </div>
    }

    @if (auth.can('shifts.view')) {
      <div class="card">
        <div class="page-head"><h2>سجل الورديات</h2></div>
        <app-table [rows]="history()" [cols]="cols" csv="shifts" [title]="'الورديات'" [clickable]="true" (rowClick)="report($event)" [searchable]="false" />
      </div>
    }

    @if (mv(); as t) {
      <app-modal [title]="t === 'in' ? 'إيداع في الدرج' : 'سحب / مصروف من الدرج'" width="440px" (closed)="mv.set(null)">
        <app-form [fields]="mvFields" (save)="saveMove(t, $event)" (cancel)="mv.set(null)" />
      </app-modal>
    }
    @if (close(); as s) {
      <app-modal title="إغلاق الوردية" width="460px" (closed)="close.set(null)">
        <div class="hint-box" style="margin-bottom:12px">المتوقع في الدرج: {{ money(d.expectedCash(s)) }}. عُدّ النقدية الفعلية وأدخلها.</div>
        <app-form [fields]="closeFields" submitLabel="إغلاق الوردية" (save)="doClose(s, $event)" (cancel)="close.set(null)" />
      </app-modal>
    }
  `,
})
export class Shifts {
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateTimeAr = dateTimeAr;
  protected mv = signal<'in' | 'out' | null>(null);
  protected close = signal<Shift | null>(null);
  protected mvFields: Field[] = [
    { key: 'amount', label: 'المبلغ', type: 'number', required: true, min: 0.01, full: true },
    { key: 'reason', label: 'السبب / البيان', required: true, minLen: 2, full: true },
  ];
  protected closeFields: Field[] = [
    { key: 'counted', label: 'النقدية الفعلية في الدرج', type: 'number', required: true, min: 0, full: true },
    { key: 'notes', label: 'ملاحظات', type: 'textarea' },
  ];
  protected history = computed(() => [...this.d.shifts.items()].filter((s) => s.status === 'closed' && (this.auth.can('shifts.view') || s.openedBy === this.auth.profile()?.uid)).sort((a, b) => b.no - a.no));
  protected myMoves = computed(() => { const s = this.d.myShift(); return s ? this.d.cashMoves.items().filter((m) => m.shiftId === s.id).sort((a, b) => b.at.localeCompare(a.at)) : []; });
  protected mvCols: Col<any>[] = [
    { label: 'الوقت', val: (m) => dateTimeAr(m.at) },
    { label: 'النوع', badge: (m) => (m.type === 'in' ? { t: 'إيداع', k: 'success' } : { t: 'سحب', k: 'danger' }) },
    { label: 'المبلغ', val: (m) => money(m.amount) },
    { label: 'البيان', val: (m) => m.reason },
    { label: 'بواسطة', val: (m) => m.byName },
  ];
  protected cols: Col<Shift>[] = [
    { label: '#', val: (s) => num(s.no), raw: (s) => s.no },
    { label: 'الكاشير', val: (s) => s.openedByName },
    { label: 'فتح', val: (s) => dateTimeAr(s.openedAt), raw: (s) => s.openedAt },
    { label: 'أُغلقت', val: (s) => dateTimeAr(s.closedAt) },
    { label: 'المتوقع', val: (s) => money(s.expectedCash), raw: (s) => s.expectedCash ?? 0 },
    { label: 'الفعلي', val: (s) => money(s.countedCash), raw: (s) => s.countedCash ?? 0 },
    { label: 'الفرق', badge: (s) => ((s.diff ?? 0) === 0 ? { t: 'مطابق', k: 'success' } : { t: (s.diff! > 0 ? 'زيادة ' : 'عجز ') + money(Math.abs(s.diff!)), k: s.diff! > 0 ? 'info' : 'danger' }) },
  ];
  sales(s: Shift) { return sumBy(this.d.sales.items().filter((x) => x.shiftId === s.id), (x) => x.total); }
  cashSales(s: Shift) { return sumBy(this.d.sales.items().filter((x) => x.shiftId === s.id), (x) => x.cash); }
  cashReturns(s: Shift) { return sumBy(this.d.returns.items().filter((x) => x.shiftId === s.id && x.method === 'cash'), (x) => x.total); }
  inMoves(s: Shift) { return sumBy(this.d.cashMoves.items().filter((x) => x.shiftId === s.id && x.type === 'in'), (x) => x.amount); }
  outMoves(s: Shift) { return sumBy(this.d.cashMoves.items().filter((x) => x.shiftId === s.id && x.type === 'out'), (x) => x.amount); }
  cashCollect(s: Shift) { return sumBy(this.d.custPays.items().filter((x) => x.shiftId === s.id && x.method === 'cash'), (x) => x.amount); }
  /** الفرق بين إجمالي المبيعات والنقدي اللي المفروض يكون في الدرج */
  nonCash(s: Shift) { return round2(this.sales(s) - this.cashSales(s)); }
  moves(s: Shift) { return sumBy(this.d.cashMoves.items().filter((x) => x.shiftId === s.id), (x) => (x.type === 'in' ? x.amount : -x.amount)); }
  /** اسم اللي بيفتح الوردية بيتكتب بالإيد (مش بيتاخد من الحساب) — مسؤولية الدرج باسم صاحبه. */
  protected readonly openFields: Field[] = [
    { key: 'name', label: 'اسم اللي بيفتح الوردية', type: 'text', required: true, full: true, placeholder: 'اكتب اسمك' },
    { key: 'cash', label: 'النقدية في الدرج الآن', type: 'number', required: true, min: 0, full: true },
  ];
  async open(v: Record<string, any>) {
    const name = String(v['name'] ?? '').trim();
    if (name.length < 3) return this.ui.toast('اكتب اسمك بالكامل (٣ حروف على الأقل)', 'err');
    try { await this.d.openShift(v['cash'], name); this.ui.toast('تم فتح الوردية'); } catch (e) { this.ui.error(e); }
  }
  async saveMove(t: 'in' | 'out', v: Record<string, any>) {
    try { await this.d.cashMove(this.d.myShift()!.id, t, v['amount'], v['reason']); this.mv.set(null); this.ui.toast('تم التسجيل'); } catch (e) { this.ui.error(e); }
  }
  async doClose(s: Shift, v: Record<string, any>) {
    try { await this.d.closeShift(s, v['counted'], v['notes']); this.close.set(null); this.ui.toast('تم إغلاق الوردية'); } catch (e) { this.ui.error(e); }
  }
  report(s: Shift) {
    const sl = this.d.sales.items().filter((x) => x.shiftId === s.id);
    const rt = this.d.returns.items().filter((x) => x.shiftId === s.id);
    printDoc('تقرير وردية ' + s.no, `
      <h1>تقرير وردية #${num(s.no)}</h1><div class="c muted">${esc(s.openedByName)} · ${dateTimeAr(s.openedAt)} <i class="ic ic-arrow-left"></i> ${dateTimeAr(s.closedAt)}</div>
      <table><tbody>
        <tr><td>عدد الفواتير</td><td>${num(sl.length)}</td></tr>
        <tr><td>إجمالي المبيعات</td><td>${money(sumBy(sl, (x) => x.total))}</td></tr>
        <tr><td>نقدي / بطاقة / آجل</td><td>${money(sumBy(sl, (x) => x.cash))} / ${money(sumBy(sl, (x) => x.card))} / ${money(sumBy(sl, (x) => x.credit))}</td></tr>
        <tr><td>المرتجعات</td><td>${money(sumBy(rt, (x) => x.total))}</td></tr>
        <tr><td>الافتتاحي</td><td>${money(s.openingCash)}</td></tr>
        <tr><td>المتوقع في الدرج</td><td>${money(s.expectedCash)}</td></tr>
        <tr><td>الفعلي</td><td>${money(s.countedCash)}</td></tr>
        <tr class="b"><td>الفرق</td><td>${money(s.diff)}</td></tr>
      </tbody></table><p>${esc(s.notes ?? '')}</p><div class="sig"><div>الكاشير</div><div>المراجع</div></div>`);
  }
}
