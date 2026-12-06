import { Component, computed, inject, signal } from '@angular/core';
import { Auth } from '../core/auth';
import { dateAr, dayKey, money, num, round2, sumBy } from '../core/fmt';
import { AppTable, Modal, Ui, type Col } from '../core/ui';
import { Data, type Purchase } from '../data';

interface PLine { productId: string; name: string; qty: number; cost: number }

@Component({
  selector: 'app-purchases',
  imports: [AppTable, Modal],
  template: `
    <div class="card">
      <div class="page-head"><h2>فواتير المشتريات</h2>
        @if (auth.can('purchases.edit')) { <button class="btn primary" (click)="start()"><i class="ic ic-plus"></i> فاتورة شراء</button> }
      </div>
      <app-table [rows]="rows()" [cols]="cols" csv="purchases" [title]="'المشتريات'" [clickable]="true" (rowClick)="view.set($event)" placeholder="بحث بالمورد أو الرقم…" [searchKeys]="key" />
    </div>

    @if (view(); as p) {
      <app-modal [title]="'فاتورة شراء #' + num(p.no)" (closed)="view.set(null)">
        <dl class="kv" style="margin-bottom:10px"><dt>المورد</dt><dd>{{ p.supplierName }}</dd><dt>التاريخ</dt><dd>{{ dateAr(p.date) }}</dd><dt>ملاحظة</dt><dd>{{ p.note || '—' }}</dd></dl>
        <div class="table-wrap"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>التكلفة</th><th>الإجمالي</th></tr></thead><tbody>
          @for (i of p.items; track i.productId) { <tr><td>{{ i.name }}</td><td>{{ num(i.qty) }}</td><td>{{ money(i.cost) }}</td><td>{{ money(i.qty * i.cost) }}</td></tr> }
        </tbody></table></div>
        <dl class="kv" style="margin-top:10px"><dt class="bold">الإجمالي</dt><dd class="bold">{{ money(p.total) }}</dd><dt>المدفوع</dt><dd>{{ money(p.paid) }}</dd><dt>المتبقي</dt><dd>{{ money(p.total - p.paid) }}</dd></dl>
      </app-modal>
    }

    @if (nw()) {
      <app-modal title="فاتورة شراء جديدة" width="820px" (closed)="nw.set(false)">
        <div class="form-grid">
          <div class="field"><label>المورد <b class="req">*</b></label>
            <select class="select" (change)="supId.set($any($event.target).value)">
              <option value="">اختر المورد…</option>
              @for (s of d.suppliers.items(); track s.id) { <option [value]="s.id" [selected]="supId() === s.id">{{ s.name }}</option> }
            </select></div>
          <div class="field"><label>تاريخ الفاتورة</label><input class="input" type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></div>
        </div>
        <h3 style="margin:14px 0 8px">الأصناف</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <select class="select" style="flex:1;min-width:200px" #sel>
            <option value="">اختر صنفاً لإضافته…</option>
            @for (p of d.products.items(); track p.id) { <option [value]="p.id">{{ p.name }} ({{ num(p.stock) }})</option> }
          </select>
          <button class="btn" (click)="addLine(sel.value); sel.value = ''"><i class="ic ic-plus"></i> إضافة</button>
        </div>
        <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>تكلفة الوحدة</th><th>الإجمالي</th><th></th></tr></thead><tbody>
          @for (l of lines(); track l.productId) {
            <tr><td>{{ l.name }}</td>
              <td><input class="input" style="width:90px" type="number" min="0" step="any" [value]="l.qty" (input)="upd(l, 'qty', $any($event.target).value)" /></td>
              <td><input class="input" style="width:110px" type="number" min="0" step="any" [value]="l.cost" (input)="upd(l, 'cost', $any($event.target).value)" /></td>
              <td>{{ money(l.qty * l.cost) }}</td><td><button class="btn sm danger" (click)="del(l)"><i class="ic ic-x"></i></button></td></tr>
          } @empty { <tr><td colspan="5" class="empty">أضف أصنافاً للفاتورة</td></tr> }
        </tbody></table></div>
        <div class="form-grid" style="margin-top:12px">
          <div class="field"><label>المبلغ المدفوع الآن</label><input class="input" type="number" min="0" [value]="paid()" (input)="paid.set(+$any($event.target).value || 0)" /></div>
          <div class="field"><label>ملاحظة</label><input class="input" [value]="note()" (input)="note.set($any($event.target).value)" /></div>
        </div>
        <div class="grid g-2" style="margin-top:12px"><div class="hint-box">الإجمالي: {{ money(total()) }}</div><div class="warn-box">يُسجَّل للمورد: {{ money(total() - paid()) }}</div></div>
        @if (err()) { <div class="warn-box" style="margin-top:10px;background:var(--danger-soft);color:var(--danger)">{{ err() }}</div> }
        <div class="actions" style="display:flex;gap:10px;margin-top:14px">
          <button class="btn primary" [disabled]="!!err() || busy()" (click)="save()">{{ busy() ? 'جارٍ الحفظ…' : 'حفظ واستلام المخزون' }}</button><button class="btn" (click)="nw.set(false)">إلغاء</button>
        </div>
      </app-modal>
    }
  `,
})
export class Purchases {
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateAr = dateAr;
  protected view = signal<Purchase | null>(null);
  protected nw = signal(false); protected busy = signal(false);
  protected supId = signal(''); protected date = signal(dayKey());
  protected lines = signal<PLine[]>([]);
  protected paid = signal(0); protected note = signal('');
  protected rows = computed(() => [...this.d.purchases.items()].sort((a, b) => b.no - a.no));
  protected key = (p: Purchase) => `${p.no} ${p.supplierName}`;
  protected total = computed(() => round2(sumBy(this.lines(), (l) => l.qty * l.cost)));
  protected err = computed(() => {
    if (!this.supId()) return 'اختر المورد';
    if (!this.lines().length) return 'أضف صنفاً واحداً على الأقل';
    if (this.lines().some((l) => !(l.qty > 0) || l.cost < 0)) return 'الكمية يجب أن تكون أكبر من صفر';
    if (this.paid() < 0 || this.paid() > this.total()) return 'المبلغ المدفوع يجب ألا يتجاوز الإجمالي';
    return '';
  });
  protected cols: Col<Purchase>[] = [
    { label: 'رقم', val: (p) => num(p.no), raw: (p) => p.no },
    { label: 'التاريخ', val: (p) => dateAr(p.date), raw: (p) => p.date },
    { label: 'المورد', val: (p) => p.supplierName },
    { label: 'الأصناف', val: (p) => num(p.items.length) },
    { label: 'الإجمالي', val: (p) => money(p.total), raw: (p) => p.total },
    { label: 'المدفوع', val: (p) => money(p.paid) },
    { label: 'الحالة', badge: (p) => (p.total - p.paid > 0 ? { t: 'متبقي ' + money(p.total - p.paid), k: 'warn' } : { t: 'مدفوعة', k: 'success' }) },
  ];
  start() { this.lines.set([]); this.supId.set(''); this.paid.set(0); this.note.set(''); this.date.set(dayKey()); this.nw.set(true); }
  addLine(pid: string) {
    const p = this.d.products.get(pid); if (!p) return;
    if (this.lines().some((l) => l.productId === pid)) return this.ui.toast('الصنف مضاف بالفعل', 'err');
    this.lines.update((ls) => [...ls, { productId: p.id, name: p.name, qty: 1, cost: p.cost }]);
  }
  upd(l: PLine, k: 'qty' | 'cost', v: string) { this.lines.update((ls) => ls.map((x) => (x === l ? { ...x, [k]: Number(v) || 0 } : x))); }
  del(l: PLine) { this.lines.update((ls) => ls.filter((x) => x !== l)); }
  async save() {
    const sup = this.d.suppliers.get(this.supId())!;
    this.busy.set(true);
    try {
      const r = await this.d.receivePurchase({ supplier: sup, items: this.lines(), paid: this.paid(), note: this.note(), date: this.date() });
      this.nw.set(false); this.ui.toast(`تم حفظ فاتورة الشراء #${num(r.no)} وإضافة الكميات للمخزون`);
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
}
