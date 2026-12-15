import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { AppForm, Modal, Ui, type Field } from '../core/ui';
import { money, num, round2, sumBy } from '../core/fmt';
import { Data, type Customer, type Product, type SaleItem } from '../data';
import { printReceipt, printThermal, thermalPayload } from '../receipt';
import { Auth } from '../core/auth';
import { expiryState } from './products';

interface Line { productId: string; name: string; price: number; listPrice: number; disc: number; cost: number; qty: number; stock: number; unit: string; expiry?: string }
interface Held { id: number; at: string; lines: Line[]; discount: number; customerId: string }
const HELD_KEY = 'possys.held';
/** تطبيع اسم العميل للمقارنة: توحيد المسافات وحالة الحروف */
const normName = (v?: string | null) => (v ?? '').toString().trim().toLowerCase().replace(/\s+/g, ' ');

@Component({
  selector: 'app-cashier',
  imports: [Modal, AppForm],
  host: { '(window:keydown)': 'onKey($event)' },
  template: `
    @if (!d.myShift() && !isDemo()) {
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
            <button class="btn sm" type="button" (click)="help.set(true)" title="اختصارات لوحة المفاتيح (F1)" aria-label="اختصارات لوحة المفاتيح"><i class="ic ic-key"></i> F1</button>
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
          <h3><i class="ic ic-receipt"></i> الفاتورة <span class="muted small">{{ isDemo() ? 'وضع العرض' : 'وردية #' + num(d.myShift()?.no ?? 0) }}</span></h3>
          <div class="cart-lines">
            @for (l of lines(); track l.productId) {
              <div class="cl">
                <div class="cl-n"><div class="bold">{{ l.name }}</div><div class="muted small">{{ money(l.listPrice) }} × {{ num(l.qty) }}@if (l.disc > 0) { · خصم {{ num(l.disc) }}٪ }</div></div>
                <div class="qty">
                  <button (click)="chg(l, -1, qi)">−</button>
                  <input #qi type="number" [attr.value]="l.qty" min="0" step="any" (input)="onQtyInput(l, qi)" />
                  <button (click)="chg(l, 1, qi)">+</button>
                </div>
                <div class="ldisc"><input type="number" min="0" max="100" step="1" [value]="l.disc || ''" placeholder="0" (input)="setLineDisc(l, $any($event.target).value)" /><span>٪</span></div>
                <div class="cl-t bold">{{ money(l.price * l.qty) }}</div>
                <button class="x" (click)="remove(l)" aria-label="حذف"><i class="ic ic-x"></i></button>
              </div>
            } @empty { <div class="empty">السلة فارغة. امسح باركود أو اختر منتجاً.</div> }
          </div>
          <div class="sum">
            <div class="row"><span class="sp">المجموع</span><b>{{ money(subtotal()) }}</b></div>
            <div class="row">
              <span class="sp">خصم</span>
              <div class="row" style="gap:4px">
                <button class="btn sm" [class.primary]="discKind() === 'amount'" type="button" (click)="setKind('amount')">ج.م</button>
                <button class="btn sm" [class.primary]="discKind() === 'percent'" type="button" (click)="setKind('percent')">٪</button>
                <input class="input" style="width:96px" type="number" min="0" [value]="discount()" (input)="setDiscount($any($event.target).value)" />
              </div>
            </div>
            @if (effDiscount() > 0) {
              <div class="row muted small"><span class="sp">الخصم المحتسب</span><b>{{ money(effDiscount()) }} · {{ num(discountPct()) }}٪</b></div>
            }
            @if (needsApproval()) {
              <div class="warn-box small">الخصم {{ num(discountPct()) }}٪ أكبر من الحد المسموح ({{ num(maxDiscountPct()) }}٪) — محتاج موافقة المدير قبل إصدار الفاتورة.</div>
            }
            @if (approvedBy()) { <div class="hint-box small">الخصم معتمد من: {{ approvedBy() }}</div> }
            @if (taxRate() > 0) { <div class="row"><span class="sp">ضريبة {{ taxRate() }}٪</span><b>{{ money(tax()) }}</b></div> }
            <div class="row total"><span class="sp">الإجمالي</span><b>{{ money(total()) }}</b></div>
          </div>
          @if (canCredit()) {
          <div class="cust-box">
            @if (custSel(); as c) {
              <div class="cust-picked">
                <div style="min-width:0">
                  <div class="bold"><i class="ic ic-user"></i> {{ c.name }}</div>
                  <div class="muted small ltr">{{ c.phone }}@if (c.balance > 0) { · عليه {{ money(c.balance) }} }</div>
                </div>
                <button class="btn sm" type="button" (click)="clearCust()">تغيير</button>
              </div>
            } @else {
              <label class="cust-lbl">العميل (اختياري)</label>
              <div class="cust-wrap">
                <input #custInp class="input" type="text" autocomplete="off" placeholder="اكتب حرفين من اسم العميل أو رقم هاتفه (F3)" [value]="cq()" (input)="onCq($any($event.target).value)" (focus)="cOpen.set(true)" />
                @if (cOpen() && cq().trim().length >= 2) {
                  <div class="cust-list">
                    @for (m of custMatches(); track m.id) {
                      <button type="button" class="cust-item" (click)="pick(m)">
                        <span class="bold">{{ m.name }}</span>
                        <span class="muted small ltr">{{ m.phone }}@if (m.balance > 0) { · {{ money(m.balance) }} }</span>
                      </button>
                    } @empty { <div class="cust-none">لا يوجد عميل مطابق</div> }
                    <button type="button" class="cust-new" (click)="openNew()"><i class="ic ic-plus"></i> عميل جديد{{ cq().trim() ? ' «' + cq().trim() + '»' : '' }}</button>
                  </div>
                }
              </div>
            }
          </div>
          }
          <div class="row" style="gap:8px">
            <button class="btn success sp" style="padding:14px" [disabled]="!lines().length" (click)="startPay()"><i class="ic ic-card"></i> دفع</button>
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
          <div class="field"><label>محفظة إلكترونية</label><input class="input" type="number" min="0" [value]="p.wallet" (input)="setP('wallet', $any($event.target).value)" /></div>
          @if (canCredit()) {
            <div class="field"><label>آجل (على حساب العميل)</label><input class="input" type="number" min="0" [value]="p.credit" (input)="setP('credit', $any($event.target).value)" /></div>
            <div class="field"><label>العميل</label>
              <div class="picker">
                <input class="input" [value]="custName()" (input)="custSearch($any($event.target).value)"
                       placeholder="اكتب اسم العميل أو رقمه…" autocomplete="off" />
                @if (custOpen()) {
                  <div class="pick-list">
                    <button type="button" class="pick-item" (click)="pickCustomer(null)">بدون عميل</button>
                    @for (c of custHits(); track c.id) { <button type="button" class="pick-item" (click)="pickCustomer(c)">{{ c.name }} — {{ c.phone }}</button> }
                    @if (!custHits().length) { <div class="pick-empty">مفيش عميل بالاسم ده — سجّله من شاشة العملاء الأول</div> }
                  </div>
                }
              </div></div>
          }
          @if (canCredit() && p.credit > 0) {
            <div class="field" style="grid-column:1/-1">
              <label>اسم العميل (آجل)</label>
              <input #creditNameInput class="input" type="text" autocomplete="off" placeholder="اكتب اسم العميل — لو مش موجود هيتعمل تلقائي" (input)="onCreditName()" />
              <div class="muted small">لو الاسم جديد، النظام يعمل عميل بحد ائتماني {{ money(autoCreditLimit) }} ج.م تقدر تعدّله من صفحة العملاء.</div>
            </div>
          }
        </div>
        <div class="row" style="margin:10px 0;flex-wrap:wrap;gap:6px">
          <button class="btn sm" (click)="fill('cash')">الكل نقداً</button>
          <button class="btn sm" (click)="fill('card')">الكل بطاقة</button>
          <button class="btn sm" (click)="fill('wallet')">الكل محفظة</button>
          @if (canCredit()) { <button class="btn sm" (click)="fill('credit')">الكل آجل</button> }
        </div>
        <div class="grid g-2" style="margin-bottom:6px">
          <div class="hint-box">المدفوع: {{ money(paidSum()) }}</div>
          <div [class]="remaining() > 0 ? 'warn-box' : 'hint-box'">{{ remaining() > 0 ? 'المتبقي: ' + money(remaining()) : 'الباقي للعميل: ' + money(change()) }}</div>
        </div>
        @if (payError()) { <div class="warn-box" style="background:var(--danger-soft);color:var(--danger)">{{ payError() }}</div> }
        <div class="actions"><button class="btn success" [disabled]="!!payError() || busy()" (click)="finish()">{{ busy() ? 'جارٍ الحفظ…' : 'تأكيد وإصدار الفاتورة' }}</button><button class="btn" (click)="paying.set(false)">رجوع</button></div>
      </app-modal>
    }
    @if (approveOpen()) {
      <app-modal title="موافقة المدير" width="440px" (closed)="approveOpen.set(false)">
        <div class="warn-box small" style="margin-bottom:10px">{{ approveNote() }}</div>
        <app-form [fields]="approveFields" submitLabel="موافقة وتنفيذ" [busy]="busy()" (save)="approve($event)" (cancel)="approveOpen.set(false)" />
      </app-modal>
    }
    @if (newCust()) {
      <app-modal title="عميل جديد" width="440px" (closed)="newCust.set(false)">
        <app-form [fields]="ncFields" [value]="{}" submitLabel="تسجيل وربط بالفاتورة" (save)="saveNewCust($event)" (cancel)="newCust.set(false)" />
      </app-modal>
    }
    @if (help()) {
      <app-modal title="اختصارات لوحة المفاتيح" width="460px" (closed)="help.set(false)">
        <p class="muted small" style="margin-bottom:10px">بتشتغل من أي مكان في صفحة الكاشير — حتى وأنت واقف على خانة بحث.</p>
        <div class="sc-list">
          @for (s of shortcuts; track s.k) { <div class="sc-row"><kbd>{{ s.k }}</kbd><span>{{ s.l }}</span></div> }
        </div>
        <div class="actions"><button class="btn" type="button" (click)="help.set(false)">تم</button></div>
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
    .tn { font-weight: 700; min-height: 40px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } .tp { color: var(--brand); font-weight: 800; } .ts { font-size: 12px; color: var(--muted); } .ts.low { color: var(--warn); font-weight: 700; }
    .cart { position: sticky; top: 76px; display: flex; flex-direction: column; gap: 12px; }
    .cart-lines { max-height: 38vh; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
    .cl { display: grid; grid-template-columns: 1fr auto auto auto; gap: 8px; align-items: center; padding: 8px; border: 1px solid var(--border); border-radius: 10px; }
    .qty { display: flex; align-items: center; gap: 2px; } .qty button { width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); font-weight: 800; }
    .qty input { width: 52px; text-align: center; border: 1px solid var(--border); border-radius: 8px; height: 28px; background: var(--surface); }
    .ldisc { display: flex; align-items: center; gap: 2px; font-size: 11px; color: var(--muted); }
    .ldisc input { width: 44px; text-align: center; border: 1px solid var(--border); border-radius: 8px; height: 26px; background: var(--surface); }
    .x { background: none; border: none; color: var(--danger); font-weight: 800; }
    .sum { display: flex; flex-direction: column; gap: 8px; border-top: 1px dashed var(--border); padding-top: 10px; }
    .total { font-size: 20px; font-weight: 800; color: var(--brand); }
    .pay-total { text-align: center; font-size: 30px; font-weight: 800; color: var(--brand); margin-bottom: 12px; }
    .cust-box { border-top: 1px dashed var(--border); padding-top: 10px; }
    .cust-lbl { font-size: 12px; font-weight: 700; color: var(--muted); display: block; margin-bottom: 6px; }
    .cust-wrap { position: relative; }
    .cust-list { position: absolute; z-index: 30; inset-inline: 0; top: calc(100% + 4px); background: var(--surface); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; max-height: 260px; overflow-y: auto; }
    .cust-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; text-align: start; background: none; border: none; padding: 10px 12px; border-bottom: 1px solid var(--border); }
    .cust-item:hover { background: var(--brand-soft); }
    .cust-none { padding: 10px 12px; color: var(--muted); font-size: 13px; }
    .cust-new { display: flex; align-items: center; gap: 6px; width: 100%; text-align: start; background: var(--brand-soft); color: var(--brand); border: none; padding: 11px 12px; font-weight: 800; }
    .cust-picked { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--brand-soft); border-radius: 10px; padding: 8px 10px; }
    .sc-list { display: flex; flex-direction: column; gap: 8px; }
    .sc-row { display: flex; align-items: center; gap: 12px; padding: 7px 10px; border: 1px solid var(--border); border-radius: 10px; }
    .sc-row span { font-size: 13px; }
    kbd { min-width: 62px; text-align: center; font-family: inherit; font-weight: 800; font-size: 12px; background: var(--bg); border: 1px solid var(--border); border-bottom-width: 3px; border-radius: 8px; padding: 4px 8px; direction: ltr; }
    @media (max-width: 980px) { .pos-split { grid-template-columns: 1fr; } .cart { position: static; } .tiles { max-height: 44vh; } }
  `],
})
export class Cashier {
  protected d = inject(Data);
  private ui = inject(Ui);
  protected auth = inject(Auth);
  /** الآجل والعملاء بيتخفوا لمن مالوش صلاحية عملاء (زي زائر الديمو). */
  protected canCredit = computed(() => this.auth.can('customers.view'));
  /** حساب الزائر: بيجرّب الشاشة كاملة، بس مفيش حفظ ولا تعديل على السيرفر (القواعد بترفض أصلاً). */
  protected isDemo = computed(() => this.auth.profile()?.role === 'demo');
  protected num = num; protected money = money;
  private scan = viewChild<ElementRef<HTMLInputElement>>('scan');
  protected q = signal('');
  protected cat = signal('');
  protected lines = signal<Line[]>([]);
  protected discount = signal(0);
  protected discKind = signal<'amount' | 'percent'>('amount');
  protected approvedBy = signal('');
  /** اعتماد المدير: uid (اللي القواعد بتتحقق منه) + وقت الموافقة. */
  protected approvedByUid = signal('');
  protected approvedAt = signal('');
  protected approveOpen = signal(false);
  /** الإجراء المستني للموافقة: خصم، حذف صنف، مسح الفاتورة… */
  protected pending = signal<null | (() => void)>(null);
  protected approveNote = signal('');
  protected approveFields: Field[] = [
    { key: 'user', label: 'اسم مستخدم المدير أو بريده', required: true, full: true },
    { key: 'pass', label: 'كلمة المرور', type: 'password', required: true, full: true },
  ];
  protected maxDiscountPct = computed(() => Number(this.d.meta.get('maxDiscountPercent') ?? 10));
  /** إجمالي قبل أي خصم (أسعار القائمة × الكميات) — عشان خصم السطر والخصم العام يتحسبوا مع بعض. */
  protected grossSubtotal = computed(() => round2(sumBy(this.lines(), (l) => l.listPrice * l.qty)));
  /** نسبة الخصم الفعلية: كل الفرق بين سعر القائمة والإجمالي النهائي (خصم سطور + خصم عام). */
  protected discountPct = computed(() => {
    const g = this.grossSubtotal();
    return g > 0 ? round2(((g - (this.subtotal() - this.effDiscount())) / g) * 100) : 0;
  });
  protected needsApproval = computed(() => this.discountPct() > this.maxDiscountPct() && !this.auth.can('discounts.override') && !this.approvedBy());
  protected paying = signal(false);
  protected busy = signal(false);
  protected custId = signal('');
  /** اختيار العميل بالكتابة والبحث بدل القائمة المنسدلة. */
  protected custQuery = signal('');
  protected custOpen = signal(false);
  protected custHits = computed(() => {
    const q = this.custQuery().trim().toLowerCase();
    const all = this.d.customers.items();
    if (!q) return all.slice(0, 12);
    return all.filter((c) => (c.name || '').toLowerCase().includes(q) || (c.phone || '').includes(q)).slice(0, 12);
  });
  protected custName = computed(() => {
    const id = this.custId();
    if (!id) return '';
    const c = this.d.customers.get(id);
    return c ? `${c.name} — ${c.phone}` : '';
  });
  custSearch(v: string) { this.custQuery.set(v); this.custOpen.set(true); }
  pickCustomer(c: { id: string; name: string; phone: string } | null) {
    this.custId.set(c?.id ?? '');
    this.custQuery.set('');
    this.custOpen.set(false);
  }
  protected creditNameEl = viewChild<ElementRef<HTMLInputElement>>('creditNameInput');
  protected readonly autoCreditLimit = 5000;
  private typedName() { return (this.creditNameEl()?.nativeElement.value ?? '').trim(); }
  onCreditName() { this.pv.update((x) => x + 1); }
  protected cq = signal('');
  protected cOpen = signal(false);
  private custInp = viewChild<ElementRef<HTMLInputElement>>('custInp');
  protected help = signal(false);
  /** اختصارات الكاشير — بتوفر وقت على الكاشير اللي بيشتغل بالكيبورد بس */
  protected shortcuts = [
    { k: 'F1', l: 'قائمة الاختصارات دي' },
    { k: 'F2', l: 'التركيز على خانة الباركود / البحث' },
    { k: 'F3', l: 'التركيز على خانة العميل' },
    { k: 'F4', l: 'بدء الدفع (نفس زر دفع)' },
    { k: 'F8', l: 'تعليق الفاتورة الحالية' },
    { k: 'F9', l: 'مسح الفاتورة الحالية' },
    { k: 'Ctrl + Enter', l: 'تأكيد وإصدار الفاتورة (داخل نافذة الدفع)' },
    { k: 'Esc', l: 'إغلاق النافذة المفتوحة' },
    { k: 'Enter', l: 'إضافة المنتج للسلة من خانة البحث' },
  ];
  /** كل الاختصارات بتشتغل حتى لو المؤشر جوه خانة كتابة (ما عدا Enter العادي). */
  onKey(e: KeyboardEvent) {
    const k = e.key;
    if (k === 'F1') { e.preventDefault(); this.help.update((x) => !x); return; }
    if (k === 'F2') { e.preventDefault(); const el = this.scan()?.nativeElement; if (el) { el.focus(); el.select(); } return; }
    if (k === 'F3') { e.preventDefault(); this.custInp()?.nativeElement.focus(); return; }
    if (k === 'F4') { e.preventDefault(); if (this.lines().length && !this.paying() && !this.approveOpen()) this.startPay(); return; }
    if (k === 'F8') { e.preventDefault(); if (this.lines().length && !this.paying()) this.hold(); return; }
    if (k === 'F9') { e.preventDefault(); if (this.lines().length && !this.paying()) void this.clear(); return; }
    if (k === 'Enter' && (e.ctrlKey || e.metaKey) && this.paying()) {
      e.preventDefault();
      if (!this.payError() && !this.busy()) void this.finish();
    }
  }
  protected newCust = signal(false);
  protected ncFields: Field[] = [
    { key: 'name', label: 'اسم العميل', required: true, minLen: 2, full: true },
    { key: 'phone', label: 'رقم الهاتف', type: 'tel', required: true, full: true },
  ];
  protected custSel = computed(() => this.d.customers.get(this.custId()));
  /** عميل مطابق للاسم المكتوب في خانة الآجل (مقارنة مرنة: مسافات وحالة الحروف) */
  protected creditMatch = computed(() => {
    this.pv();
    const n = normName(this.typedName());
    if (!n) return undefined;
    return this.d.customers.items().find((c) => normName(c.name) === n);
  });
  protected custMatches = computed(() => {
    const q = this.cq().trim().toLowerCase();
    if (q.length < 2) return [];
    return this.d.customers.items()
      .filter((c) => (c.name ?? '').toLowerCase().includes(q) || (c.phone ?? '').includes(q))
      .slice(0, 6);
  });
  onCq(v: string) { this.cq.set(v); this.cOpen.set(true); }
  pick(c: Customer) { this.custId.set(c.id); this.cq.set(''); this.cOpen.set(false); }
  clearCust() { this.custId.set(''); this.cq.set(''); this.cOpen.set(false); }
  openNew() { this.newCust.set(true); }
  async saveNewCust(v: Record<string, any>) {
    try {
      const id = await this.d.customers.add({ name: String(v['name']).trim(), phone: String(v['phone']).trim(), address: '', creditLimit: 0, balance: 0, notes: '' });
      this.custId.set(id); this.newCust.set(false); this.cq.set(''); this.cOpen.set(false);
      this.ui.toast('تم تسجيل العميل وربطه بالفاتورة');
    } catch (e) { this.ui.error(e); }
  }
  protected p = { cash: 0, card: 0, wallet: 0, credit: 0 };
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
  /** الخصم الفعلي: لا يزيد أبداً عن المجموع، ولو السلة فاضية يرجع صفر تلقائياً. */
  protected effDiscount = computed(() => {
    if (!this.lines().length) return 0;
    const v = Math.max(0, this.discount());
    return this.discKind() === 'percent' ? round2((this.subtotal() * Math.min(100, v)) / 100) : round2(Math.min(v, this.subtotal()));
  });
  protected tax = computed(() => round2(Math.max(0, this.subtotal() - this.effDiscount()) * this.taxRate() / 100));
  protected total = computed(() => round2(Math.max(0, this.subtotal() - this.effDiscount()) + this.tax()));
  protected paidSum = computed(() => (this.pv(), round2(this.p.cash + this.p.card + this.p.wallet + this.p.credit)));
  protected remaining = computed(() => (this.pv(), round2(Math.max(0, this.total() - this.paidSum()))));
  protected change = computed(() => (this.pv(), round2(Math.max(0, this.paidSum() - this.total()))));
  protected payError = computed(() => {
    this.pv();
    const cust = this.d.customers.get(this.custId());
    if (this.remaining() > 0) return 'المبلغ المدفوع أقل من الإجمالي';
    if (this.change() > this.p.cash + 0.001) return 'الباقي أكبر من النقدية المستلمة';
    if (this.p.credit > 0) {
      const typed = this.typedName();
      const target = this.creditMatch() ?? cust;
      if (!target) {
        if (!typed) return 'اكتب اسم العميل في خانة «اسم العميل (آجل)» أو اختاره من القائمة';
        if (this.p.credit > this.autoCreditLimit) return `العميل الجديد «${typed}» هياخد حد ائتماني ${money(this.autoCreditLimit)} ج.م — قلّل مبلغ الآجل أو أضِف العميل من صفحة العملاء بحد أعلى`;
        return '';
      }
      if (target.creditLimit <= 0) return `هذا العميل غير مسموح له بالآجل (الحد الائتماني صفر) — عدّل حدّه من صفحة العملاء`;
      if (target.balance + this.p.credit > target.creditLimit) return `يتجاوز الحد الائتماني (${money(target.creditLimit)}) ، الرصيد الحالي ${money(target.balance)}`;
    }
    return '';
  });

  async open(v: Record<string, any>) { try { await this.d.openShift(v['cash']); this.ui.toast('تم فتح الوردية'); } catch (e) { this.ui.error(e); } }

  add(p: Product, qty: number) {
    const exp = expiryState(p, Number(this.d.meta.get('expiryWarnDays') ?? 7));
    if (exp === 'expired') {
      if (this.d.meta.get('blockExpired') !== false) return this.ui.toast(`«${p.name}» منتهي الصلاحية (${p.expiry}) — البيع ممنوع`, 'err');
      this.ui.toast(`تحذير: «${p.name}» منتهي الصلاحية`, 'err');
    } else if (exp === 'soon') {
      this.ui.toast(`«${p.name}» قرب ينتهي (${p.expiry})`);
    }
    if (!this.allowNeg()) {
      const have = this.lines().find((l) => l.productId === p.id)?.qty ?? 0;
      if (have + qty > p.stock) return this.ui.toast(`المتاح من ${p.name}: ${num(p.stock)}`, 'err');
    }
    this.lines.update((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) { const c = [...ls]; c[i] = { ...c[i], qty: round2(c[i].qty + qty) }; return c; }
      return [...ls, { productId: p.id, name: p.name, price: p.price, listPrice: p.price, disc: 0, cost: p.cost, qty, stock: p.stock, unit: p.unit, expiry: p.expiry }];
    });
  }
  /** باركود الميزان: ١٣ رقم بيبدأ بـ2 — أول ٥ أرقام كود الصنف، والخمسة اللي بعدهم الوزن بالجرام. */
  private scaleLine(raw: string): { product: Product; qty: number } | null {
    // باركود الميزان بييجي ١٢ أو ١٣ رقم حسب الميزان (آخر رقم ممكن يكون رقم تحقق)
    if (!/^2\d{11,12}$/.test(raw)) return null;
    const plu = raw.slice(1, 6);
    const grams = Number(raw.slice(6, 11));
    if (!(grams > 0)) return null;
    const all = this.d.products.items().filter((p) => p.active);
    const product = all.find((p) => (p.barcode ?? '').endsWith(plu) || (p.sku ?? '') === plu || (p.barcode ?? '') === raw);
    if (!product) return null;
    return { product, qty: round2(grams / 1000) };
  }
  enter() {
    let raw = this.q().trim(); if (!raw) return;
    const scale = this.scaleLine(raw);
    if (scale) {
      this.add(scale.product, scale.qty);
      this.q.set('');
      this.scan()?.nativeElement.focus();
      return;
    }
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
  /** الكمية العشرية بتتحسب وهي بتتكتب (مش بعد Enter)، والقيمة في الخانة مش مربوطة بالحالة عشان المؤشر ما ينطش. */
  onQtyInput(l: Line, el: HTMLInputElement) {
    const raw = el.value.trim();
    if (!raw) return;
    const q = Number(raw);
    if (!isFinite(q) || q <= 0) return;
    if (!this.allowNeg() && q > l.stock) { this.ui.toast(`المتاح ${num(l.stock)} فقط`, 'err'); el.value = String(l.qty); return; }
    this.lines.update((ls) => ls.map((x) => (x.productId === l.productId ? { ...x, qty: round2(q) } : x)));
  }
  chg(l: Line, n: number, el?: HTMLInputElement) {
    const q = round2(Math.max(0, l.qty + n));
    if (!(q > 0)) return this.remove(l);
    if (!this.allowNeg() && q > l.stock) return this.ui.toast(`المتاح ${num(l.stock)} فقط`, 'err');
    this.lines.update((ls) => ls.map((x) => (x.productId === l.productId ? { ...x, qty: q } : x)));
    if (el) el.value = String(q);
  }
  setQty(l: Line, v: number | string) {
    const q = Number(v);
    if (!(q > 0)) return this.remove(l);
    if (!this.allowNeg() && q > l.stock) { this.ui.toast(`المتاح ${num(l.stock)} فقط`, 'err'); return; }
    this.lines.update((ls) => ls.map((x) => (x.productId === l.productId ? { ...x, qty: q } : x)));
  }  /** حذف صنف من الفاتورة بيمس الخصم/الإجمالي — محتاج موافقة مدير لو الكاشير مش عنده صلاحية التجاوز. */
  remove(l: Line) {
    if (this.auth.can('discounts.override')) return this.doRemove(l);
    this.askApproval(`حذف الصنف «${l.name}» من الفاتورة (قيمته ${money(l.price * l.qty)}).`, () => this.doRemove(l));
  }
  private doRemove(l: Line) {
    this.lines.update((ls) => ls.filter((x) => x.productId !== l.productId));
    if (!this.lines().length) this.discount.set(0);
  }
  private askApproval(note: string, action: () => void) {
    this.approveNote.set(note + ' المدير يدخل بياناته للموافقة.');
    this.pending.set(action);
    this.approveOpen.set(true);
  }
  /** خصم لكل صنف بالنسبة المئوية: بيعدّل سعر البيع في السطر نفسه */
  setLineDisc(l: Line, v: string) {
    const d = Math.min(100, Math.max(0, Number(v) || 0));
    this.lines.update((ls) => ls.map((x) => (x.productId === l.productId ? { ...x, disc: d, price: round2(x.listPrice * (1 - d / 100)) } : x)));
  }
  setDiscount(v: string) {
    const n = Math.max(0, Number(v) || 0);
    this.discount.set(this.discKind() === 'percent' ? Math.min(100, n) : round2(Math.min(n, this.subtotal())));
  }
  /** تبديل نوع الخصم بيحوّل الرقم نفسه (10٪ على 8 ج.م = 0.80 ج.م) بدل ما يفضل 10 */
  setKind(k: 'amount' | 'percent') {
    if (k === this.discKind()) return;
    const eff = this.effDiscount();
    if (k === 'percent') this.discount.set(this.subtotal() > 0 ? Math.min(100, round2((eff / this.subtotal()) * 100)) : 0);
    else this.discount.set(round2(eff));
    this.discKind.set(k);
  }
  async clear() {
    if (!this.lines().length) return;
    if (!this.auth.can('discounts.override')) return this.askApproval('مسح الفاتورة الحالية بالكامل.', () => this.reset());
    if (await this.ui.confirm('مسح الفاتورة الحالية؟', 'مسح', true)) this.reset();
  }
  private reset() { this.lines.set([]); this.discount.set(0); this.discKind.set('amount'); this.approvedBy.set(''); this.approvedByUid.set(''); this.approvedAt.set(''); this.custId.set(''); this.cq.set(''); if (this.creditNameEl()) this.creditNameEl()!.nativeElement.value = ''; this.cOpen.set(false); this.pv.update((x) => x + 1); this.scan()?.nativeElement.focus(); }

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

  /** لو الخصم عدّى الحد المسموح، بنطلب موافقة مدير قبل فتح نافذة الدفع. */
  startPay() {
    if (this.needsApproval()) {
      this.askApproval(`الخصم المطلوب ${num(this.discountPct())}٪ والحد المسموح ${num(this.maxDiscountPct())}٪.`, () => this.pay());
      return;
    }
    this.pay();
  }
  async approve(v: Record<string, any>) {
    this.busy.set(true);
    try {
      const who = await this.auth.approveManager(String(v['user'] ?? ''), String(v['pass'] ?? ''));
      this.approvedBy.set(who.name);
      this.approvedByUid.set(who.uid);
      this.approvedAt.set(new Date().toISOString());
      this.approveOpen.set(false);
      this.ui.toast('تمت الموافقة بواسطة ' + who.name);
      const act = this.pending();
      this.pending.set(null);
      if (act) act(); else this.pay();
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
  pay() { this.p = { cash: this.total(), card: 0, wallet: 0, credit: 0 }; this.pv.update((x) => x + 1); this.paying.set(true); }
  setP(k: 'cash' | 'card' | 'wallet' | 'credit', v: string) { this.p[k] = Math.max(0, Number(v) || 0); this.pv.update((x) => x + 1); }
  fill(k: 'cash' | 'card' | 'wallet' | 'credit') { this.p = { cash: 0, card: 0, wallet: 0, credit: 0, [k]: this.total() } as typeof this.p; this.pv.update((x) => x + 1); }

  async finish() {
    this.busy.set(true);
    try {
      if (this.isDemo()) {
        // وضع العرض: بنحسب الفاتورة ونطبعها محلياً، من غير أي كتابة على قاعدة البيانات
        const items: SaleItem[] = this.lines().map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, listPrice: l.listPrice, cost: l.cost }));
        const total = this.total();
        this.paying.set(false);
        this.ui.toast('ده حساب عرض: الفاتورة اتحسبت بس مش هتتحفظ. اعمل حساب لمحلك عشان تبيع فعلاً.', 'err');
        printReceipt({ no: 0, at: new Date().toISOString(), cashierName: 'زائر (عرض)', customerName: '', items, subtotal: this.subtotal(), discount: this.effDiscount(), tax: this.tax(), total, cash: total, card: 0, wallet: 0, credit: 0, change: 0 } as any, this.d.meta.settings());
        this.reset();
        this.busy.set(false);
        return;
      }
      const items: SaleItem[] = this.lines().map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, listPrice: l.listPrice, cost: l.cost }));
      let cust: Customer | undefined = this.d.customers.get(this.custId());
      if (this.p.credit > 0) {
        const typed = this.typedName();
        if (typed) {
          const found = this.creditMatch();
          if (found) { cust = found; this.custId.set(found.id); }
          else if (cust) { /* عميل مختار من القائمة بالفعل — نحترم اختياره */ }
          else {
            const base = { name: typed, phone: '', address: '', creditLimit: this.autoCreditLimit, balance: 0, notes: 'أُنشئ تلقائياً من نافذة الدفع (آجل)' };
            const id = await this.d.customers.add(base);
            cust = ({ id, ...base } as unknown) as Customer;
            this.custId.set(id);
            this.ui.toast(`تم إنشاء العميل «${typed}» بحد ائتماني ${money(this.autoCreditLimit)} ج.م`);
          }
        }
      }
      const r = await this.d.completeSale({ items, discount: this.effDiscount(), discountKind: this.discKind(), discountInput: this.discount(), discountApprovedBy: this.approvedBy(), approvedByUid: this.approvedByUid(), approvedAt: this.approvedAt(), tax: this.tax(), cash: this.p.cash, card: this.p.card, wallet: this.p.wallet, credit: this.p.credit, change: this.change(), customer: cust });
      this.paying.set(false);
      this.ui.toast(`تم إصدار الفاتورة #${num(r.no)}`);
      if (this.autoPrint()) {
        const sale = { no: r.no, at: new Date().toISOString(), cashierName: this.auth.profile()?.name ?? '', customerName: cust?.name ?? '', items, subtotal: this.subtotal(), discount: this.effDiscount(), tax: this.tax(), total: r.total, cash: this.p.cash - this.change(), card: this.p.card, wallet: this.p.wallet, credit: this.p.credit, change: this.change() };
        printReceipt(sale as any, this.d.meta.settings());
        if (this.d.meta.settings()['thermalAutoPrint']) {
          void printThermal(thermalPayload(sale as any, this.d.meta.settings()), String(this.d.meta.settings()['printAgentUrl'] ?? '')).catch((e) => this.ui.error(e));
        }
      }
      this.reset();
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
}
