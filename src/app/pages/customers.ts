import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { dateAr, money, num, sumBy } from '../core/fmt';
import { AppForm, AppTable, Modal, Ui, type Col, type Field, type RowAction } from '../core/ui';
import { Data, type Customer } from '../data';

@Component({
  selector: 'app-customers',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="grid g-3">
      <div class="card stat"><div class="icon"><i class="ic ic-users"></i></div><div><div class="label">العملاء</div><div class="value">{{ num(d.customers.items().length) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-card"></i></div><div><div class="label">إجمالي مديونيات العملاء</div><div class="value">{{ money(debt()) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-alert"></i></div><div><div class="label">عملاء متجاوزون للحد</div><div class="value">{{ num(over()) }}</div></div></div>
    </div>
    <div class="card">
      <div class="page-head"><h2>العملاء والآجل</h2>
        @if (auth.can('customers.edit')) { <button class="btn primary" (click)="form.set({ creditLimit: 0, balance: 0 })"><i class="ic ic-plus"></i> عميل جديد</button> }
      </div>
      <app-table [rows]="d.customers.items()" [cols]="cols" [actions]="acts()" csv="customers" [title]="'العملاء'" [clickable]="true" (rowClick)="stmt.set($event)" />
    </div>

    @if (form(); as f) {
      <app-modal [title]="f['id'] ? 'تعديل عميل' : 'عميل جديد'" (closed)="form.set(null)">
        <app-form [fields]="fields" [value]="f" (save)="save($event)" (cancel)="form.set(null)" />
      </app-modal>
    }
    @if (pay(); as c) {
      <app-modal [title]="'تحصيل من ' + c.name" width="440px" (closed)="pay.set(null)">
        <p class="muted small" style="margin-bottom:10px">المديونية الحالية: <b>{{ money(c.balance) }}</b></p>
        <app-form [fields]="payFields(c)" [value]="{ amount: c.balance > 0 ? c.balance : 0, method: 'cash' }" submitLabel="تأكيد التحصيل" (save)="collect(c, $event)" (cancel)="pay.set(null)" />
      </app-modal>
    }
    @if (stmt(); as c) {
      <app-modal [title]="'كشف حساب: ' + c.name" width="720px" (closed)="stmt.set(null)">
        <div class="hint-box" style="margin-bottom:10px">الرصيد المستحق على العميل: {{ money(live(c).balance) }} · الحد الائتماني: {{ money(c.creditLimit) }}</div>
        <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th></tr></thead><tbody>
          @for (m of statement(c); track m.k) { <tr><td>{{ dateAr(m.date) }}</td><td>{{ m.t }}</td><td>{{ m.dr ? money(m.dr) : '' }}</td><td>{{ m.cr ? money(m.cr) : '' }}</td></tr> }
          @empty { <tr><td colspan="4" class="empty">لا توجد حركات في الفترة المحمّلة</td></tr> }
        </tbody></table></div>
      </app-modal>
    }
  `,
})
export class Customers {
  async del(c: Customer) {
    if (c.balance > 0) return this.ui.error('لا يمكن حذف عميل عليه رصيد آجل. حصّل الرصيد أولاً.');
    const used = this.d.sales.items().some((s) => s.customerId === c.id);
    if (used) return this.ui.error('لا يمكن حذف عميل له فواتير مسجلة. الفواتير تبقى في السجل.');
    if (!(await this.ui.confirm('حذف العميل ' + c.name + '؟', 'حذف', true))) return;
    try { await this.d.customers.remove(c.id, { customer: c.name, phone: c.phone, balance: c.balance }); this.ui.toast('تم حذف العميل'); } catch (e) { this.ui.error(e); }
  }
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateAr = dateAr;
  protected form = signal<Record<string, any> | null>(null);
  protected pay = signal<Customer | null>(null);
  protected stmt = signal<Customer | null>(null);
  protected debt = computed(() => sumBy(this.d.customers.items(), (c) => Math.max(0, c.balance)));
  protected over = computed(() => this.d.customers.items().filter((c) => c.creditLimit > 0 && c.balance > c.creditLimit).length);
  protected fields: Field[] = [
    { key: 'name', label: 'اسم العميل', required: true, minLen: 2 },
    { key: 'phone', label: 'الهاتف', type: 'tel' },
    { key: 'address', label: 'العنوان', full: true },
    { key: 'creditLimit', label: 'الحد الائتماني (0 = لا آجل)', type: 'number', required: true, min: 0 },
    { key: 'notes', label: 'ملاحظات', type: 'textarea' },
  ];
  protected cols: Col<Customer>[] = [
    { label: 'العميل', val: (c) => c.name },
    { label: 'الهاتف', val: (c) => c.phone, cls: 'ltr' },
    { label: 'الحد الائتماني', val: (c) => money(c.creditLimit), raw: (c) => c.creditLimit },
    { label: 'المديونية', val: (c) => money(c.balance), raw: (c) => c.balance },
    { label: 'الحالة', badge: (c) => (c.balance <= 0 ? { t: 'لا مديونية', k: 'success' } : c.creditLimit > 0 && c.balance > c.creditLimit ? { t: 'تجاوز الحد', k: 'danger' } : { t: 'عليه رصيد', k: 'warn' }) },
  ];
  protected acts = computed<RowAction<Customer>[]>(() => [
    ...(this.auth.can('customers.pay') ? [{ label: 'تحصيل', icon: '💵', kind: 'success' as const, show: (c: Customer) => c.balance > 0, run: (c: Customer) => this.pay.set(c) }] : []),
    ...(this.auth.can('customers.edit') ? [{ label: 'تعديل', icon: '✏', run: (c: Customer) => this.form.set({ ...c }) }] : []),
    ...(this.auth.can('customers.edit') ? [{ label: 'حذف', icon: '🗑', kind: 'danger' as const, run: (c: Customer) => this.del(c) }] : []),
    { label: 'تذكير واتساب', icon: '💬', show: (c: Customer) => c.balance > 0 && !!c.phone, run: (c: Customer) => this.remind(c) },
  ]);
  /** رسالة تذكير بالآجل على واتساب العميل — بتفتح المحادثة برسالة جاهزة. */
  remind(c: Customer) {
    const store = String(this.d.meta.get('storeName') ?? 'المتجر');
    const msg = `مساء الخير ${c.name}،\nتذكير ودّي من ${store}: المتبقي عليك ${money(c.balance)}.\nلو حصل سداد مؤخراً تجاهل الرسالة، وتقدر تعدي في أي وقت نسدد مع بعض.\nشكراً لتعاملك معانا.`;
    const phone = String(c.phone).replace(/\D/g, '').replace(/^0/, '');
    if (!phone) return this.ui.toast('العميل ملوش رقم هاتف مسجل', 'err');
    window.open(`https://wa.me/2${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  }
  live(c: Customer) { return this.d.customers.get(c.id) ?? c; }
  payFields(c: Customer): Field[] {
    return [
      { key: 'amount', label: 'المبلغ المحصّل', type: 'number', required: true, min: 0.01, max: c.balance, full: true },
      { key: 'method', label: 'طريقة التحصيل', type: 'select', required: true, full: true, options: [{ v: 'cash', l: 'نقداً (يدخل الدرج)' }, { v: 'card', l: 'بطاقة / تحويل' }] },
      { key: 'note', label: 'ملاحظة', full: true },
    ];
  }
  async save(v: Record<string, any>) {
    const cur = this.form()!;
    try { if (cur['id']) await this.d.customers.update(cur['id'], v); else await this.d.customers.add({ ...v, balance: 0 }); this.form.set(null); this.ui.toast('تم الحفظ'); } catch (e) { this.ui.error(e); }
  }
  async collect(c: Customer, v: Record<string, any>) {
    try { await this.d.collectFromCustomer(c, v['amount'], v['method'], v['note']); this.pay.set(null); this.ui.toast('تم التحصيل'); } catch (e) { this.ui.error(e); }
  }
  statement(c: Customer) {
    const m: { k: string; date: string; t: string; dr: number; cr: number }[] = [];
    for (const s of this.d.sales.items()) if (s.customerId === c.id && s.credit > 0) m.push({ k: 's' + s.id, date: s.date, t: `فاتورة #${num(s.no)} (آجل)`, dr: s.credit, cr: 0 });
    for (const p of this.d.custPays.items()) if (p.customerId === c.id) m.push({ k: 'p' + p.id, date: p.date, t: 'تحصيل ' + (p.note || ''), dr: 0, cr: p.amount });
    for (const r of this.d.returns.items()) if (r.customerId === c.id && r.method === 'credit') m.push({ k: 'r' + r.id, date: r.date, t: `مرتجع #${num(r.no)}`, dr: 0, cr: r.total });
    return m.sort((a, b) => b.date.localeCompare(a.date));
  }
}
