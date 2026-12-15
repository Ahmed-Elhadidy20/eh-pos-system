import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { addDays, dateAr, dateTimeAr, dayKey, money, num, sumBy } from '../core/fmt';
import { AppForm, AppTable, Modal, Ui, type Col, type Field, type RowAction } from '../core/ui';
import { Data, type Sale } from '../data';
import { printReceipt, printReturn, printThermal, thermalPayload } from '../receipt';

@Component({
  selector: 'app-sales',
  imports: [AppTable, Modal, AppForm],
  template: `
    <div class="card">
      <div class="page-head"><h2>سجل المبيعات</h2></div>
      <div class="toolbar" style="margin:10px 0">
        <label class="small muted">من</label><input class="input" style="width:150px" type="date" [value]="from()" (change)="from.set($any($event.target).value)" /><span class="chip">{{ dateAr(from()) }}</span>
        <label class="small muted">إلى</label><input class="input" style="width:150px" type="date" [value]="to()" (change)="to.set($any($event.target).value)" /><span class="chip">{{ dateAr(to()) }}</span>
        <input class="input" style="max-width:260px" type="search" placeholder="بحث برقم الفاتورة أو الكاشير أو العميل…" [value]="q()" (input)="q.set($any($event.target).value)" />
        <span class="chip">{{ num(shown().length) }} فاتورة · {{ money(total()) }}</span>
      </div>
      <app-table [rows]="shown()" [cols]="cols" [actions]="acts()" csv="sales" [title]="'المبيعات'" [searchable]="false" [clickable]="true" (rowClick)="view.set($event)" />
    </div>

    @if (view(); as s) {
      <app-modal [title]="'فاتورة رقم ' + num(s.no)" (closed)="view.set(null)">
        <dl class="kv" style="margin-bottom:12px">
          <dt>التاريخ</dt><dd>{{ dateTimeAr(s.at) }}</dd><dt>الكاشير</dt><dd>{{ s.cashierName }}</dd>
          <dt>العميل</dt><dd>{{ s.customerName || '—' }}</dd>
        </dl>
        <div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th>مرتجع</th></tr></thead><tbody>
          @for (i of s.items; track i.productId) { <tr><td>{{ i.name }}</td><td>{{ num(i.qty) }}</td><td>{{ money(i.price) }}</td><td>{{ money(i.qty * i.price) }}</td><td>{{ num(s.returned?.[i.productId] ?? 0) }}</td></tr> }
        </tbody></table></div>
        <dl class="kv" style="margin-top:12px">
          <dt>المجموع</dt><dd>{{ money(s.subtotal) }}</dd>
          <dt>الخصم</dt><dd>{{ money(s.discount) }}</dd><dt>الضريبة</dt><dd>{{ money(s.tax) }}</dd>
          <dt class="bold">الإجمالي</dt><dd class="bold">{{ money(s.total) }}</dd>
          <dt>نقدي / بطاقة / محفظة / آجل</dt><dd>{{ money(s.cash) }} / {{ money(s.card) }} / {{ money(s.wallet ?? 0) }} / {{ money(s.credit) }}</dd>
          @if (s.returnedTotal) { <dt>إجمالي المرتجع</dt><dd class="down">{{ money(s.returnedTotal) }}</dd> }
        </dl>
        <div class="actions" style="display:flex;gap:10px;margin-top:14px">
          <button class="btn primary" (click)="print(s)"><i class="ic ic-printer"></i> طباعة الإيصال</button>
          @if (auth.can('returns.create')) { <button class="btn" (click)="startReturn(s)"><i class="ic ic-arrow-left"></i> مرتجع</button> }
        </div>
      </app-modal>
    }

    @if (ret(); as r) {
      <app-modal [title]="'مرتجع من فاتورة ' + num(r.sale.no)" (closed)="ret.set(null)">
        <div class="table-wrap"><table><thead><tr><th>الصنف</th><th>سعر الفاتورة</th><th>المتاح للإرجاع</th><th>كمية المرتجع</th><th>القيمة</th></tr></thead><tbody>
          @for (l of r.lines; track l.item.productId) {
            <tr><td>{{ l.item.name }}</td><td>{{ money(l.item.price) }}</td><td>{{ num(l.max) }}</td>
              <td><input class="input" style="width:90px" type="number" min="0" [max]="l.max" step="any" [value]="l.qty" (input)="setRetQty(l.item.productId, $any($event.target).value)" /></td>
              <td>{{ money(l.qty * l.item.price) }}</td></tr>
          }
        </tbody></table></div>
        <div class="muted small" style="margin-top:8px">المرتجع بيتحسب بسعر الفاتورة الأصلي وقت البيع — مش بسعر الصنف الحالي في المخزن.</div>
        <div class="field" style="margin-top:12px"><label>طريقة رد المبلغ</label>
          <div class="seg">
            <button type="button" class="seg-btn" [class.on]="r.method === 'cash'" (click)="setMethod('cash')">نقداً من الدرج</button>
            @if (r.sale.customerId) { <button type="button" class="seg-btn" [class.on]="r.method === 'credit'" (click)="setMethod('credit')">خصم من حساب العميل</button> }
          </div></div>
        <div class="hint-box" style="margin-top:12px">المبلغ المردود: {{ money(retAmount()) }}</div>
        <div class="actions" style="display:flex;gap:10px;margin-top:14px">
          <button class="btn success" [disabled]="!retAmount() || busy()" (click)="confirmReturn()">تأكيد المرتجع</button>
          <button class="btn" (click)="ret.set(null)">إلغاء</button>
        </div>
      </app-modal>
    }

    @if (approveOpen()) {
      <app-modal title="موافقة المدير على المرتجع" width="440px" (closed)="approveOpen.set(false)">
        <div class="warn-box small" style="margin-bottom:10px">مرتجع بقيمة {{ money(retAmount()) }} محتاج موافقة مدير قبل التنفيذ.</div>
        <app-form [fields]="approveFields" submitLabel="موافقة وتنفيذ المرتجع" [busy]="busy()" (save)="approve($event)" (cancel)="approveOpen.set(false)" />
      </app-modal>
    }
  `,
})
export class Sales {
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateTimeAr = dateTimeAr; protected dateAr = dateAr;
  protected from = signal(dayKey(addDays(new Date(), -7)));
  protected to = signal(dayKey());
  protected view = signal<Sale | null>(null);
  protected ret = signal<{ sale: Sale; lines: { item: Sale['items'][number]; max: number; qty: number }[]; method: 'cash' | 'credit' } | null>(null);
  protected busy = signal(false);
  protected q = signal('');
  protected rows = computed(() => this.d.sales.items().filter((s) => s.date >= this.from() && s.date <= this.to()).sort((a, b) => b.no - a.no));
  /** نفس الفلتر اللي بيظهر في الجدول — عشان الإجمالي فوق يتغير مع البحث */
  protected shown = computed(() => {
    const q = this.q().trim().toLowerCase();
    if (!q) return this.rows();
    return this.rows().filter((s) => this.key(s).toLowerCase().includes(q));
  });
  protected total = computed(() => sumBy(this.shown(), (s) => s.total - (s.returnedTotal ?? 0)));
  protected key = (s: Sale) => `${s.no} ${s.cashierName} ${s.customerName}`;
  protected cols: Col<Sale>[] = [
    { label: 'رقم', val: (s) => num(s.no), raw: (s) => s.no },
    { label: 'الوقت', val: (s) => dateTimeAr(s.at), raw: (s) => s.at },
    { label: 'الكاشير', val: (s) => s.cashierName },
    { label: 'العميل', val: (s) => s.customerName || '—' },
    { label: 'الأصناف', val: (s) => num(s.items.length), raw: (s) => s.items.length },
    { label: 'الإجمالي', val: (s) => money(s.total), raw: (s) => s.total },
    { label: 'الدفع', val: (s) => [s.cash > 0 ? 'نقدي' : '', s.card > 0 ? 'بطاقة' : '', (s.wallet ?? 0) > 0 ? 'محفظة' : '', s.credit > 0 ? 'آجل' : ''].filter(Boolean).join(' + ') },
    { label: 'مرتجع', badge: (s) => (s.returnedTotal ? { t: money(s.returnedTotal), k: 'warn' } : null) },
  ];
  protected acts = computed<RowAction<Sale>[]>(() => [
    { label: 'طباعة', icon: '🖨', run: (s) => this.print(s) },
    { label: 'طباعة حرارية', icon: '🧾', run: (s) => this.printThermalRow(s) },
  ]);
  async printThermalRow(s: Sale) {
    try { await printThermal(thermalPayload(s, this.d.meta.settings()), String(this.d.meta.settings()['printAgentUrl'] ?? '')); this.ui.toast('تم إرسال الإيصال للطابعة الحرارية'); }
    catch (e) { this.ui.error(e); }
  }
  print(s: Sale) { printReceipt(s, this.d.meta.settings()); }

  startReturn(s: Sale) {
    this.view.set(null);
    const lines = s.items.map((item) => ({ item, max: Math.max(0, item.qty - (s.returned?.[item.productId] ?? 0)), qty: 0 })).filter((l) => l.max > 0);
    if (!lines.length) return this.ui.toast('تم إرجاع كل أصناف الفاتورة', 'err');
    this.ret.set({ sale: s, lines, method: 'cash' });
  }
  setRetQty(pid: string, v: string) {
    this.ret.update((r) => r && { ...r, lines: r.lines.map((l) => (l.item.productId === pid ? { ...l, qty: Math.min(l.max, Math.max(0, Number(v) || 0)) } : l)) });
  }
  setMethod(m: string) { this.ret.update((r) => r && { ...r, method: m as 'cash' | 'credit' }); }
  protected retAmount = computed(() => {
    const r = this.ret(); if (!r) return 0;
    const ratio = r.sale.subtotal ? (r.sale.subtotal - r.sale.discount) / r.sale.subtotal : 1;
    return Math.round(sumBy(r.lines, (l) => l.qty * l.item.price) * ratio * 100) / 100;
  });
  protected approveOpen = signal(false);
  protected approvedBy = signal('');
  protected approveFields: Field[] = [
    { key: 'user', label: 'اسم مستخدم المدير', required: true, full: true },
    { key: 'pass', label: 'كلمة المرور', type: 'password', required: true, full: true },
  ];
  /** المرتجع بيخرّج فلوس وبضاعة — لازم موافقة مدير إلا لو المستخدم عنده صلاحية returns.override. */
  protected needsApproval = computed(() => !!this.ret() && !this.auth.can('returns.override') && this.d.meta.get('returnApproval') !== false);

  async confirmReturn() {
    if (this.needsApproval()) { this.approveOpen.set(true); return; }
    await this.doReturn();
  }
  async approve(v: Record<string, any>) {
    this.busy.set(true);
    try {
      const who = await this.auth.approveManager(String(v['user'] ?? ''), String(v['pass'] ?? ''));
      this.approvedBy.set(who.name);
      this.approveOpen.set(false);
      this.ui.toast('تمت الموافقة بواسطة ' + who.name);
      await this.doReturn();
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
  private async doReturn() {
    const r = this.ret(); if (!r) return;
    this.busy.set(true);
    try {
      const res = await this.d.returnItems(r.sale, r.lines.map((l) => ({ item: l.item, qty: l.qty })), r.method);
      this.ret.set(null); this.ui.toast(`تم المرتجع بقيمة ${money(res.total)}`);
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
}
void printReturn;
