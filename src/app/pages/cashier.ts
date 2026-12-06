import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { AppForm, Modal, Ui } from '../core/ui';
import { money, num, round2, sumBy } from '../core/fmt';
import { Data, type Customer, type Product, type SaleItem } from '../data';
import { printReceipt } from '../receipt';
import { Auth } from '../core/auth';

interface Line { productId: string; name: string; price: number; cost: number; qty: number; stock: number; unit: string }
interface Held { id: number; at: string; lines: Line[]; discount: number; customerId: string }
const HELD_KEY = 'possys.held';

@Component({
  selector: 'app-cashier',
  imports: [Modal, AppForm],
  template: `
    @if (!d.myShift()) {
      <div class="card" style="max-width:480px;margin-inline:auto">
        <h3><i class="ic ic-lock"></i> لا توجد وردية مفتوحة</h3>
        <p class="muted small" style="margin-bottom:12px">يجب فتح وردية بمبلغ افتتاحي في الدرج قبل البيع.</p>
        <app-form [fields]="[{ key: 'cash', label: 'النقدية في الدرج الآن', type: 'number', required: true, min: 0, full: true }]" [value]="{ cash: 0 }" submitLabel="فتح الوردية" [cancelable]="false" (save)="open($event)" />
      </div>
    } @else {
      <div class="split pos-split">
        <div class="card pos-left">
          <div class="toolbar">
            <input #scan class="input grow ltr" style="direction:rtl" placeholder="امسح الباركود أو اكتب اسم المنتج ثم Enter  (مثال: 3*باركود لكمية 3)" [value]="q()"
              (input)="q.set($any($event.target).value)" (keydown.enter)="enter()" autofocus />
          </div>
          <div class="row cats">
            <button class="chip-btn" [class.on]="!cat()" (click)="cat.set('')">الكل</button>
            @for (c of d.categories.items(); track c.id) { <button class="chip-btn" [class.on]="cat() === c.id" (click)="cat.set(c.id)">{{ c.name }}</button> }
          </div>
          <div class="tiles">
            @for (p of shown(); track p.id) {
              <button class="tile" [disabled]="p.stock <= 0 && !allowNeg()" (click)="add(p, 1)">
                <span class="tn">{{ p.name }}</span>
                <span class="tp">{{ money(p.price) }}</span>
                <span class="ts" [class.low]="p.stock <= p.minStock">المخزون: {{ num(p.stock) }}</span>
              </button>
            } @empty { <div class="empty" style="grid-column:1/-1">لا توجد منتجات مطابقة</div> }
          </div>
        </div>
        <div class="card cart">
          <h3><i class="ic ic-receipt"></i> الفاتورة <span class="muted small">وردية #{{ num(d.myShift()!.no) }}</span></h3>
          <div class="cart-lines">
            @for (l of lines(); track l.productId) {
              <div class="cl">
                <div class="cl-n"><div class="bold">{{ l.name }}</div><div class="muted small">{{ money(l.price) }} × {{ num(l.qty) }}</div></div>
                <div class="qty">
                  <button (click)="chg(l, -1)">−</button>
                  <input type="number" [value]="l.qty" min="0" step="any" (change)="setQty(l, $any($event.target).value)" />
                  <button (click)="chg(l, 1)">+</button>
                </div>
                <div class="cl-t bold">{{ money(l.price * l.qty) }}</div>
                <button class="x" (click)="remove(l)" aria-label="حذف"><i class="ic ic-x"></i></button>
              </div>
            } @empty { <div class="empty">السلة فارغة. امسح باركود أو اختر منتجاً.</div> }
          </div>
          <div class="sum">
            <div class="row"><span class="sp">المجموع</span><b>{{ money(subtotal()) }}</b></div>
            <div class="row"><span class="sp">خصم (ج.م)</span><input class="input" style="width:110px" type="number" min="0" [value]="discount()" (input)="setDiscount($any($event.target).value)" /></div>
            @if (taxRate() > 0) { <div class="row"><span class="sp">ضريبة {{ taxRate() }}٪</span><b>{{ money(tax()) }}</b></div> }
            <div class="row total"><span class="sp">الإجمالي</span><b>{{ money(total()) }}</b></div>
          </div>
          <div class="row" style="gap:8px">
            <button class="btn success sp" style="padding:14px" [disabled]="!lines().length" (click)="pay()"><i class="ic ic-card"></i> دفع</button>
            <button class="btn" [disabled]="!lines().length" (click)="hold()"><i class="ic ic-clock"></i> تعليق</button>
            <button class="btn danger" [disabled]="!lines().length" (click)="clear()"><i class="ic ic-trash"></i></button>
          </div>
          @if (held().length) {
            <div class="muted small" style="margin-top:10px">فواتير معلّقة:</div>
            <div class="row" style="flex-wrap:wrap;gap:6px">
              @for (h of held(); track h.id) { <button class="btn sm" (click)="resume(h)"><i class="ic ic-arrow-right"></i> {{ num(h.lines.length) }} صنف · {{ h.at }}</button> }
            </div>
          }
          <label class="check" style="padding-top:10px"><input type="checkbox" [checked]="autoPrint()" (change)="setAuto($any($event.target).checked)" /> طباعة الإيصال تلقائياً</label>
        </div>
      </div>
    }

    @if (paying()) {
      <app-modal title="إتمام الدفع" width="520px" (closed)="paying.set(false)">
        <div class="pay-total">{{ money(total()) }}</div>
        <div class="form-grid">
          <div class="field"><label>نقدي (المستلم)</label><input class="input" type="number" min="0" [value]="p.cash" (input)="setP('cash', $any($event.target).value)" /></div>
          <div class="field"><label>بطاقة</label><input class="input" type="number" min="0" [value]="p.card" (input)="setP('card', $any($event.target).value)" /></div>
          <div class="field"><label>آجل (على حساب العميل)</label><input class="input" type="number" min="0" [value]="p.credit" (input)="setP('credit', $any($event.target).value)" /></div>
          <div class="field"><label>العميل</label>
            <select class="select" (change)="custId.set($any($event.target).value)">
              <option value="">بدون عميل</option>
              @for (c of d.customers.items(); track c.id) { <option [value]="c.id" [selected]="custId() === c.id">{{ c.name }}</option> }
            </select></div>
        </div>
        <div class="row" style="margin:10px 0;flex-wrap:wrap;gap:6px">
          <button class="btn sm" (click)="fill('cash')">الكل نقداً</button>
          <button class="btn sm" (click)="fill('card')">الكل بطاقة</button>
          <button class="btn sm" (click)="fill('credit')">الكل آجل</button>
        </div>
        <div class="grid g-2" style="margin-bottom:6px">
          <div class="hint-box">المدفوع: {{ money(paidSum()) }}</div>
          <div [class]="remaining() > 0 ? 'warn-box' : 'hint-box'">{{ remaining() > 0 ? 'المتبقي: ' + money(remaining()) : 'الباقي للعميل: ' + money(change()) }}</div>
        </div>
        @if (payError()) { <div class="warn-box" style="background:var(--danger-soft);color:var(--danger)">{{ payError() }}</div> }
        <div class="actions"><button class="btn success" [disabled]="!!payError() || busy()" (click)="finish()">{{ busy() ? 'جارٍ الحفظ…' : 'تأكيد وإصدار الفاتورة' }}</button><button class="btn" (click)="paying.set(false)">رجوع</button></div>
      </app-modal>
    }
  `,
  styles: [`
    .pos-split { grid-template-columns: 1fr 400px; }
    .pos-left { display: flex; flex-direction: column; gap: 12px; }
    .cats { flex-wrap: wrap; gap: 6px; }
    .chip-btn { border: 1px solid var(--border); background: var(--surface); border-radius: 99px; padding: 5px 14px; font-weight: 700; }
    .chip-btn.on { background: var(--brand); color: #fff; border-color: var(--brand); }
    .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(135px, 1fr)); gap: 10px; max-height: 62vh; overflow-y: auto; padding: 2px; }
    .tile { display: flex; flex-direction: column; gap: 4px; text-align: right; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 10px; }
    .tile:hover:not(:disabled) { border-color: var(--brand); box-shadow: var(--shadow); }
    .tile:disabled { opacity: .45; }
    .tn { font-weight: 700; min-height: 40px; } .tp { color: var(--brand); font-weight: 800; } .ts { font-size: 12px; color: var(--muted); } .ts.low { color: var(--warn); font-weight: 700; }
    .cart { position: sticky; top: 76px; display: flex; flex-direction: column; gap: 12px; }
    .cart-lines { max-height: 38vh; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .cl { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; padding: 8px; border: 1px solid var(--border); border-radius: 10px; }
    .qty { display: flex; align-items: center; gap: 2px; } .qty button { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); font-weight: 800; }
    .qty input { width: 52px; text-align: center; border: 1px solid var(--border); border-radius: 8px; height: 28px; background: var(--surface); }
    .x { background: none; border: none; color: var(--danger); font-weight: 800; }
    .sum { display: flex; flex-direction: column; gap: 8px; border-top: 1px dashed var(--border); padding-top: 10px; }
    .total { font-size: 20px; font-weight: 800; color: var(--brand); }
    .pay-total { text-align: center; font-size: 30px; font-weight: 800; color: var(--brand); margin-bottom: 12px; }
    @media (max-width: 980px) { .pos-split { grid-template-columns: 1fr; } .cart { position: static; } .tiles { max-height: 44vh; } }
  `],
})
export class Cashier {
  protected d = inject(Data);
  private ui = inject(Ui);
  private auth = inject(Auth);
  protected num = num; protected money = money;
  private scan = viewChild<ElementRef<HTMLInputElement>>('scan');
  protected q = signal('');
  protected cat = signal('');
  protected lines = signal<Line[]>([]);
  protected discount = signal(0);
  protected paying = signal(false);
  protected busy = signal(false);
  protected custId = signal('');
  protected p = { cash: 0, card: 0, credit: 0 };
  private pv = signal(0);
  protected held = signal<Held[]>(JSON.parse(localStorage.getItem(HELD_KEY) ?? '[]'));
  protected autoPrint = signal(localStorage.getItem('possys.autoprint') !== '0');
  protected allowNeg = computed(() => !!this.d.meta.get('allowNegativeStock'));
  protected taxRate = computed(() => Number(this.d.meta.get('taxRate') ?? 0));

  protected shown = computed(() => {
    const q = this.q().trim().toLowerCase();
    const c = this.cat();
    return this.d.products.items().filter((p) => p.active && (!c || p.categoryId === c) && (!q || `${p.name} ${p.barcode} ${p.sku}`.toLowerCase().includes(q.replace(/^\d+\*/, ''))));
  });
  protected subtotal = computed(() => round2(sumBy(this.lines(), (l) => l.price * l.qty)));
  protected tax = computed(() => round2(Math.max(0, this.subtotal() - this.discount()) * this.taxRate() / 100));
  protected total = computed(() => round2(Math.max(0, this.subtotal() - this.discount()) + this.tax()));
  protected paidSum = computed(() => (this.pv(), round2(this.p.cash + this.p.card + this.p.credit)));
  protected remaining = computed(() => (this.pv(), round2(Math.max(0, this.total() - this.paidSum()))));
  protected change = computed(() => (this.pv(), round2(Math.max(0, this.paidSum() - this.total()))));
  protected payError = computed(() => {
    this.pv();
    const cust = this.d.customers.get(this.custId());
    if (this.remaining() > 0) return 'المبلغ المدفوع أقل من الإجمالي';
    if (this.change() > this.p.cash + 0.001) return 'الباقي أكبر من النقدية المستلمة';
    if (this.p.credit > 0) {
      if (!cust) return 'اختر العميل للبيع الآجل';
      if (cust.creditLimit <= 0) return 'هذا العميل غير مسموح له بالآجل (الحد الائتماني صفر)';
      if (cust.balance + this.p.credit > cust.creditLimit) return `يتجاوز الحد الائتماني (${money(cust.creditLimit)}) ، الرصيد الحالي ${money(cust.balance)}`;
    }
    return '';
  });

  async open(v: Record<string, any>) { try { await this.d.openShift(v['cash']); this.ui.toast('تم فتح الوردية'); } catch (e) { this.ui.error(e); } }

  add(p: Product, qty: number) {
    if (!this.allowNeg()) {
      const have = this.lines().find((l) => l.productId === p.id)?.qty ?? 0;
      if (have + qty > p.stock) return this.ui.toast(`المتاح من ${p.name}: ${num(p.stock)}`, 'err');
    }
    this.lines.update((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) { const c = [...ls]; c[i] = { ...c[i], qty: round2(c[i].qty + qty) }; return c; }
      return [...ls, { productId: p.id, name: p.name, price: p.price, cost: p.cost, qty, stock: p.stock, unit: p.unit }];
    });
  }
  enter() {
    let raw = this.q().trim(); if (!raw) return;
    let qty = 1;
    const m = raw.match(/^(\d+(?:\.\d+)?)\*(.+)$/);
    if (m) { qty = Number(m[1]); raw = m[2]; }
    const all = this.d.products.items().filter((p) => p.active);
    const exact = all.find((p) => p.barcode === raw || p.sku === raw);
    const found = exact ?? (this.shown().length === 1 ? this.shown()[0] : undefined);
    if (found) { this.add(found, qty); this.q.set(''); }
    else this.ui.toast(this.shown().length ? 'اختر المنتج من القائمة' : 'المنتج غير موجود', 'err');
    this.scan()?.nativeElement.focus();
  }
  chg(l: Line, n: number) { this.setQty(l, l.qty + n); }
  setQty(l: Line, v: number | string) {
    const q = Number(v);
    if (!(q > 0)) return this.remove(l);
    if (!this.allowNeg() && q > l.stock) { this.ui.toast(`المتاح ${num(l.stock)} فقط`, 'err'); return; }
    this.lines.update((ls) => ls.map((x) => (x.productId === l.productId ? { ...x, qty: q } : x)));
  }
  remove(l: Line) { this.lines.update((ls) => ls.filter((x) => x.productId !== l.productId)); }
  setDiscount(v: string) { this.discount.set(Math.min(this.subtotal(), Math.max(0, Number(v) || 0))); }
  async clear() { if (await this.ui.confirm('مسح الفاتورة الحالية؟', 'مسح', true)) this.reset(); }
  private reset() { this.lines.set([]); this.discount.set(0); this.custId.set(''); this.scan()?.nativeElement.focus(); }

  hold() {
    const h: Held = { id: Date.now(), at: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }), lines: this.lines(), discount: this.discount(), customerId: this.custId() };
    this.held.update((x) => [...x, h]); localStorage.setItem(HELD_KEY, JSON.stringify(this.held())); this.reset(); this.ui.toast('تم تعليق الفاتورة');
  }
  resume(h: Held) {
    if (this.lines().length) return this.ui.toast('أنهِ أو علّق الفاتورة الحالية أولاً', 'err');
    this.lines.set(h.lines); this.discount.set(h.discount); this.custId.set(h.customerId);
    this.held.update((x) => x.filter((y) => y.id !== h.id)); localStorage.setItem(HELD_KEY, JSON.stringify(this.held()));
  }
  setAuto(v: boolean) { this.autoPrint.set(v); localStorage.setItem('possys.autoprint', v ? '1' : '0'); }

  pay() { this.p = { cash: this.total(), card: 0, credit: 0 }; this.pv.update((x) => x + 1); this.paying.set(true); }
  setP(k: 'cash' | 'card' | 'credit', v: string) { this.p[k] = Math.max(0, Number(v) || 0); this.pv.update((x) => x + 1); }
  fill(k: 'cash' | 'card' | 'credit') { this.p = { cash: 0, card: 0, credit: 0, [k]: this.total() } as typeof this.p; this.pv.update((x) => x + 1); }

  async finish() {
    this.busy.set(true);
    try {
      const items: SaleItem[] = this.lines().map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, cost: l.cost }));
      const cust: Customer | undefined = this.d.customers.get(this.custId());
      const r = await this.d.completeSale({ items, discount: this.discount(), tax: this.tax(), cash: this.p.cash, card: this.p.card, credit: this.p.credit, change: this.change(), customer: cust });
      this.paying.set(false);
      this.ui.toast(`تم إصدار الفاتورة #${num(r.no)}`);
      if (this.autoPrint()) {
        const sale = { no: r.no, at: new Date().toISOString(), cashierName: this.auth.profile()?.name ?? '', customerName: cust?.name ?? '', items, subtotal: this.subtotal(), discount: this.discount(), tax: this.tax(), total: r.total, cash: this.p.cash - this.change(), card: this.p.card, credit: this.p.credit, change: this.change() };
        printReceipt(sale as any, this.d.meta.settings());
      }
      this.reset();
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
}
