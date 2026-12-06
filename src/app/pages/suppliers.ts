import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { dateAr, money, num, sumBy } from '../core/fmt';
import { AppForm, AppTable, Modal, Ui, type Col, type Field, type RowAction } from '../core/ui';
import { Data, type Supplier } from '../data';

@Component({
  selector: 'app-suppliers',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="grid g-2">
      <div class="card stat"><div class="icon"><i class="ic ic-building"></i></div><div><div class="label">الموردون</div><div class="value">{{ num(d.suppliers.items().length) }}</div></div></div>
      <div class="card stat"><div class="icon"><i class="ic ic-receipt"></i></div><div><div class="label">مستحقات الموردين علينا</div><div class="value">{{ money(due()) }}</div></div></div>
    </div>
    <div class="card">
      <div class="page-head"><h2>الموردون</h2>
        @if (auth.can('purchases.edit')) { <button class="btn primary" (click)="form.set({ balance: 0 })"><i class="ic ic-plus"></i> مورد جديد</button> }
      </div>
      <app-table [rows]="d.suppliers.items()" [cols]="cols" [actions]="acts()" csv="suppliers" [title]="'الموردون'" [clickable]="true" (rowClick)="stmt.set($event)" />
    </div>
    @if (form(); as f) {
      <app-modal [title]="f['id'] ? 'تعديل مورد' : 'مورد جديد'" (closed)="form.set(null)">
        <app-form [fields]="fields" [value]="f" (save)="save($event)" (cancel)="form.set(null)" />
      </app-modal>
    }
    @if (pay(); as s) {
      <app-modal [title]="'سداد للمورد ' + s.name" width="440px" (closed)="pay.set(null)">
        <p class="muted small" style="margin-bottom:10px">المستحق: <b>{{ money(s.balance) }}</b></p>
        <app-form [fields]="[{ key: 'amount', label: 'المبلغ المسدد', type: 'number', required: true, min: 0.01, max: s.balance, full: true }, { key: 'note', label: 'ملاحظة', full: true }]" [value]="{ amount: s.balance }" submitLabel="تأكيد السداد" (save)="doPay(s, $event)" (cancel)="pay.set(null)" />
      </app-modal>
    }
    @if (stmt(); as s) {
      <app-modal [title]="'كشف حساب: ' + s.name" width="720px" (closed)="stmt.set(null)">
        <div class="hint-box" style="margin-bottom:10px">المستحق للمورد: {{ money(live(s).balance) }}</div>
        <div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>مشتريات</th><th>مدفوع</th></tr></thead><tbody>
          @for (m of statement(s); track m.k) { <tr><td>{{ dateAr(m.date) }}</td><td>{{ m.t }}</td><td>{{ m.dr ? money(m.dr) : '' }}</td><td>{{ m.cr ? money(m.cr) : '' }}</td></tr> }
          @empty { <tr><td colspan="4" class="empty">لا حركات</td></tr> }
        </tbody></table></div>
      </app-modal>
    }
  `,
})
export class Suppliers {
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateAr = dateAr;
  protected form = signal<Record<string, any> | null>(null);
  protected pay = signal<Supplier | null>(null);
  protected stmt = signal<Supplier | null>(null);
  protected due = computed(() => sumBy(this.d.suppliers.items(), (s) => Math.max(0, s.balance)));
  protected fields: Field[] = [
    { key: 'name', label: 'اسم المورد / الشركة', required: true, minLen: 2, full: true },
    { key: 'phone', label: 'الهاتف', type: 'tel' },
    { key: 'address', label: 'العنوان' },
    { key: 'notes', label: 'ملاحظات', type: 'textarea' },
  ];
  protected cols: Col<Supplier>[] = [
    { label: 'المورد', val: (s) => s.name },
    { label: 'الهاتف', val: (s) => s.phone, cls: 'ltr' },
    { label: 'المستحق له', val: (s) => money(s.balance), raw: (s) => s.balance },
    { label: 'الحالة', badge: (s) => (s.balance > 0 ? { t: 'مستحق سداد', k: 'warn' } : { t: 'خالص', k: 'success' }) },
  ];
  protected acts = computed<RowAction<Supplier>[]>(() => this.auth.can('purchases.edit') ? [
    { label: 'سداد', icon: '💸', kind: 'success', show: (s) => s.balance > 0, run: (s) => this.pay.set(s) },
    { label: 'تعديل', icon: '✏', run: (s) => this.form.set({ ...s }) },
  ] : []);
  live(s: Supplier) { return this.d.suppliers.get(s.id) ?? s; }
  async save(v: Record<string, any>) {
    const cur = this.form()!;
    try { if (cur['id']) await this.d.suppliers.update(cur['id'], v); else await this.d.suppliers.add({ ...v, balance: 0 }); this.form.set(null); this.ui.toast('تم الحفظ'); } catch (e) { this.ui.error(e); }
  }
  async doPay(s: Supplier, v: Record<string, any>) {
    try { await this.d.payToSupplier(s, v['amount'], v['note']); this.pay.set(null); this.ui.toast('تم السداد'); } catch (e) { this.ui.error(e); }
  }
  statement(s: Supplier) {
    const m: { k: string; date: string; t: string; dr: number; cr: number }[] = [];
    for (const p of this.d.purchases.items()) if (p.supplierId === s.id) { m.push({ k: 'p' + p.id, date: p.date, t: `فاتورة شراء #${num(p.no)}`, dr: p.total, cr: p.paid }); }
    for (const p of this.d.suppPays.items()) if (p.supplierId === s.id) m.push({ k: 'x' + p.id, date: p.date, t: 'سداد ' + (p.note || ''), dr: 0, cr: p.amount });
    return m.sort((a, b) => b.date.localeCompare(a.date));
  }
}
