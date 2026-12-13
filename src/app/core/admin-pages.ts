import { Component, computed, inject, signal } from '@angular/core';
import { Auth, authMessage, type Profile } from './auth';
import { Coll, currentStore } from './store';
import { AppForm, AppTable, Modal, Ui, type Col, type Field, type RowAction } from './ui';
import { DEFAULT_ROLES, PERMS, PREFIX, ROLE_LABELS, USER_DOMAIN } from '../meta';
import { dateAr, dayKey, money, num, sumBy } from './fmt';
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from './firebase';
import { Data, type Expense } from '../data';

interface Role { id: string; name: string; perms: string[]; system?: boolean }
interface UserRow extends Profile { id: string; createdAt?: string }

@Component({
  selector: 'app-users-page',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="card">
      <div class="page-head"><h2>المستخدمون</h2>
        @if (auth.can('users.edit')) { <button class="btn primary" (click)="openNew()"><i class="ic ic-plus"></i> مستخدم جديد</button> }
      </div>
      <div class="hint-box" style="margin:10px 0">كل مستخدم له بريد وكلمة مرور خاصة ودور يحدد صلاحياته. إيقاف المستخدم يمنعه من الدخول فوراً.</div>
      <app-table [rows]="rows()" [cols]="cols" [actions]="acts()" csv="users" empty="لا يوجد مستخدمون" />
    </div>
    @if (form()) {
      <app-modal [title]="form()!.id ? 'تعديل مستخدم' : 'مستخدم جديد'" width="520px" (closed)="form.set(null)">
        <app-form [fields]="fields()" [value]="form()!" [busy]="busy()" (save)="save($event)" (cancel)="form.set(null)" />
      </app-modal>
    }
    @if (del(); as r) {
      <app-modal [title]="'حذف ' + r.name" width="480px" (closed)="del.set(null)">
        <p class="muted small" style="margin-bottom:10px">البروفايل بيتحذف فوراً فيفقد الدخول. اكتب كلمة مروره كمان لو عايز تمسح حساب الدخول نفسه من Firebase نهائياً.</p>
        <app-form [fields]="delFields" [value]="{}" submitLabel="حذف" (save)="doRemove($event)" (cancel)="del.set(null)" />
      </app-modal>
    }
  `,
})
export class UsersPage {
  protected auth = inject(Auth);
  private ui = inject(Ui);
  private users = new Coll<UserRow>(`${PREFIX}_users`, 'users.view');
  private roles = new Coll<Role>(`${PREFIX}_roles`, '');
  constructor() { this.auth.usernameTaken = (u) => this.users.items().some((x) => (x.username ?? '').toLowerCase() === u); }
  protected form = signal<Record<string, any> | null>(null);
  protected busy = signal(false);
  protected rows = computed(() => this.users.items());
  protected cols: Col<UserRow>[] = [
    { label: 'الاسم', val: (r) => r.name },
    { label: 'اسم المستخدم', val: (r) => r.username || '—', cls: 'ltr' },
    { label: 'البريد', val: (r) => this.isUserOnly(r) ? '—' : r.email, cls: 'ltr' },
    { label: 'الهاتف', val: (r) => r.phone ?? '' },
    { label: 'الدور', val: (r) => this.roleName(r.role) },
    { label: 'الحالة', badge: (r) => (r.active ? { t: 'نشط', k: 'success' } : { t: 'موقوف', k: 'danger' }) },
    { label: 'أضيف في', val: (r) => dateAr(r.createdAt) },
  ];
  protected acts = computed<RowAction<UserRow>[]>(() => this.auth.can('users.edit') ? [
    { label: 'تعديل', icon: '✏', run: (r) => this.form.set({ ...r }) },
    { label: 'إيقاف', icon: '⛔', kind: 'danger', show: (r) => r.active && this.uidOf(r) !== this.auth.profile()?.uid, run: (r) => this.toggle(r, false) },
    { label: 'تفعيل', icon: '✅', kind: 'success', show: (r) => !r.active, run: (r) => this.toggle(r, true) },
    { label: 'إعادة تعيين كلمة المرور', icon: '📧', show: (r) => !this.isUserOnly(r), run: (r) => this.resetPw(r) },
    { label: 'حذف', icon: '🗑', kind: 'danger', show: (r) => this.uidOf(r) !== this.auth.profile()?.uid && r.role !== 'admin', run: (r) => this.remove(r) },
  ] : []);
  protected fields = computed<Field[]>(() => {
    const isNew = !this.form()?.['id'];
    return [
      { key: 'name', label: 'الاسم الكامل', required: true, minLen: 3 },
      { key: 'phone', label: 'الهاتف', type: 'tel' },
      { key: 'username', label: 'اسم المستخدم', required: isNew, readonly: !isNew, full: true, hint: 'حروف إنجليزية أو أرقام، 3 إلى 24. يدخل به الموظف بدل البريد.' },
      { key: 'email', label: 'البريد الإلكتروني (اختياري)', type: 'text', required: false, readonly: !isNew, full: true, hint: 'اتركه فارغاً لموظف باسم مستخدم فقط.' },
      ...(isNew ? [{ key: 'password', label: 'كلمة المرور المبدئية', type: 'password' as const, required: true, minLen: 6, full: true, hint: '6 أحرف على الأقل. يستطيع المستخدم تغييرها بعد الدخول.' }] : []),
      { key: 'role', label: 'الدور', type: 'select', required: true, options: this.roleOptions(), full: true },
    ];
  });
  private roleOptions() { return this.roles.items().map((r) => ({ v: r.id, l: r.name })); }
  private roleName(id: string) { return this.roles.get(id)?.name ?? ROLE_LABELS[id] ?? id; }
  openNew() { this.form.set({ role: '' }); }
  async save(v: Record<string, any>) {
    this.busy.set(true);
    try {
      const cur = this.form()!;
      if (cur['id']) {
        if (cur['uid'] === this.auth.profile()?.uid && v['role'] !== 'admin' && this.auth.isAdmin) throw new Error('لا يمكنك إزالة صلاحية المدير عن نفسك');
        await this.users.update(cur['id'], { name: v['name'], phone: v['phone'], role: v['role'] });
      } else {
        await this.auth.createUser(v as any);
      }
      this.form.set(null); this.ui.toast('تم الحفظ');
    } catch (e) { this.ui.toast(authMessage(e), 'err'); }
    this.busy.set(false);
  }
  async toggle(r: UserRow, active: boolean) {
    if (!(await this.ui.confirm(active ? `تفعيل ${r.name}؟` : `إيقاف ${r.name}؟ لن يستطيع الدخول.`, 'نعم', !active))) return;
    await this.users.update(this.uidOf(r), { active }); this.ui.toast('تم التحديث');
  }
  /** rows from Coll carry the document id in `id`; profiles carry it in `uid` */
  protected uidOf(r: UserRow) { return (r as any).uid ?? r.id; }
  protected isUserOnly(r: UserRow) { return !!r.email && r.email.endsWith('@' + USER_DOMAIN); }
  protected del = signal<UserRow | null>(null);
  protected delFields: Field[] = [{ key: 'password', label: 'كلمة مرور المستخدم (اختياري لكن يمسح حساب الدخول نهائياً)', type: 'password' }];
  async remove(r: UserRow) {
    if (!(await this.ui.confirm(`حذف المستخدم ${r.name}؟ سيفقد الدخول للنظام فوراً.`, 'حذف', true))) return;
    this.del.set(r);
  }
  /** الحذف: البروفايل دايماً (الدخول بيتقفل)، وحساب Firebase Auth كمان لو المدير كتب كلمة المرور. */
  async doRemove(v: Record<string, any>) {
    const r = this.del(); if (!r) return;
    const pw = String(v['password'] ?? '').trim();
    this.del.set(null);
    try {
      await deleteDoc(doc(db, `${PREFIX}_users`, this.uidOf(r)));
      if (pw) {
        await this.auth.deleteAuthUser(r.email, pw);
        this.ui.toast('تم حذف المستخدم وحساب الدخول نهائياً');
      } else {
        this.ui.toast('تم حذف المستخدم وفقد الدخول فوراً — حساب الدخول لسه في Firebase Auth');
      }
    } catch (e) { this.ui.error(e); }
  }
  async resetPw(r: UserRow) {
    try { await this.auth.reset(r.email); this.ui.toast('أُرسل رابط إعادة التعيين إلى ' + r.email); } catch (e) { this.ui.toast(authMessage(e), 'err'); }
  }
}

@Component({
  selector: 'app-roles-page',
  imports: [AppForm, Modal],
  template: `
    <div class="card">
      <div class="page-head"><h2>الأدوار والصلاحيات</h2>
        @if (auth.can('users.edit')) { <button class="btn primary" (click)="edit.set({ id: '', name: '', perms: [] })"><i class="ic ic-plus"></i> دور جديد</button> }
      </div>
      <p class="muted small" style="margin:8px 0 14px">المدير يملك كل الصلاحيات دائماً. الصلاحيات تُفرض في قاعدة البيانات نفسها، وليس في الشاشات فقط.</p>
      <div class="grid g-2">
        @for (r of roles.items(); track r.id) {
          <div class="card" style="box-shadow:none">
            <h3>{{ r.name }} @if (r.system) { <span class="badge b-info">أساسي</span> }</h3>
            <div class="muted small" style="margin-bottom:8px">{{ r.perms.length }} صلاحية</div>
            <div class="row" style="flex-wrap:wrap; gap:6px">
              @for (p of r.perms.slice(0, 8); track p) { <span class="chip">{{ label(p) }}</span> }
              @if (r.perms.length > 8) { <span class="muted small">+{{ r.perms.length - 8 }}</span> }
            </div>
            @if (auth.can('users.edit')) {
              <div class="row" style="margin-top:12px">
                <button class="btn sm" (click)="edit.set({ ...r })">تعديل الصلاحيات</button>
                @if (!r.system) { <button class="btn sm danger" (click)="remove(r)">حذف</button> }
              </div>
            }
          </div>
        }
      </div>
    </div>
    @if (edit(); as e) {
      <app-modal [title]="e.id ? 'صلاحيات: ' + e.name : 'دور جديد'" width="720px" (closed)="edit.set(null)">
        @if (!e.id) { <app-form [fields]="[{ key: 'name', label: 'اسم الدور', required: true, minLen: 2, full: true }]" [value]="{ name: e.name }" submitLabel="متابعة" (save)="edit.set({ ...e, name: $event['name'], id: '_new' })" (cancel)="edit.set(null)" /> }
        @else {
          <div class="perm-grid">
            @for (g of groups; track g.group) {
              <div class="full" style="grid-column:1/-1;font-weight:800;margin-top:8px">{{ g.group }}</div>
              @for (p of g.items; track p.key) {
                <label class="check" style="padding-top:0"><input type="checkbox" [checked]="e.perms.includes(p.key)" (change)="toggle(p.key, $any($event.target).checked)" /> {{ p.label }}</label>
              }
            }
          </div>
          <div class="actions" style="margin-top:16px;display:flex;gap:10px">
            <button class="btn primary" (click)="save()">حفظ</button><button class="btn" (click)="edit.set(null)">إلغاء</button>
          </div>
        }
      </app-modal>
    }
  `,
})
export class RolesPage {
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected roles = new Coll<Role>(`${PREFIX}_roles`, '');
  private users = new Coll<UserRow>(`${PREFIX}_users`, 'users.view');
  protected edit = signal<Role | null>(null);
  protected groups = (() => {
    const m = new Map<string, { key: string; label: string }[]>();
    for (const p of PERMS) (m.get(p.group) ?? m.set(p.group, []).get(p.group)!).push(p);
    return [...m].map(([group, items]) => ({ group, items }));
  })();
  label(k: string) { return PERMS.find((p) => p.key === k)?.label ?? k; }
  toggle(k: string, on: boolean) {
    const e = this.edit()!;
    this.edit.set({ ...e, perms: on ? [...new Set([...e.perms, k])] : e.perms.filter((x) => x !== k) });
  }
  async save() {
    const e = this.edit()!;
    const id = e.id === '_new' ? 'r' + Date.now().toString(36) : e.id;
    await setDoc(doc(db, `${PREFIX}_roles`, id), { name: e.name, perms: e.perms, system: e.system ?? false, ...(currentStore.id ? { storeId: currentStore.id } : {}) });
    this.edit.set(null); this.ui.toast('تم حفظ الدور');
  }
  async remove(r: Role) {
    if (this.users.items().some((u) => u.role === r.id)) return this.ui.toast('لا يمكن حذف دور مستخدم حالياً', 'err');
    if (!(await this.ui.confirm(`حذف دور ${r.name}؟`, 'حذف', true))) return;
    await deleteDoc(doc(db, `${PREFIX}_roles`, r.id)); this.ui.toast('تم الحذف');
  }
}
void DEFAULT_ROLES;

/** المصروفات المستقلة عن درج الكاشير: إيجار، كهرباء، رواتب، صيانة… */
@Component({
  selector: 'app-expenses',
  imports: [AppTable, AppForm, Modal],
  template: `
    <div class="card">
      <div class="page-head"><h2><i class="ic ic-sheet"></i> المصروفات</h2>
        @if (auth.can('expenses.manage')) { <button class="btn primary" (click)="openNew()"><i class="ic ic-plus"></i> مصروف جديد</button> }
      </div>
      <p class="muted small" style="margin-bottom:10px">مصروفات المحل (إيجار، كهرباء، رواتب، صيانة…) — مستقلة تماماً عن درج الكاشير، مش بتخصم من الوردية.</p>
      <div class="grid g-3" style="margin-bottom:12px">
        <div class="card stat"><div><div class="label">مصروفات الفترة</div><div class="value down">{{ money(total()) }}</div></div></div>
        <div class="card stat"><div><div class="label">عدد السجلات</div><div class="value">{{ num(rows().length) }}</div></div></div>
        <div class="card stat"><div><div class="label">أكبر بند</div><div class="value">{{ topCat() }}</div></div></div>
      </div>
      <div class="toolbar" style="margin-bottom:10px">
        <label class="small muted">من</label><input class="input" style="width:150px" type="date" [value]="from()" (change)="from.set($any($event.target).value)" />
        <span class="chip">{{ dateAr(from()) }}</span>
        <label class="small muted">إلى</label><input class="input" style="width:150px" type="date" [value]="to()" (change)="to.set($any($event.target).value)" />
        <span class="chip">{{ dateAr(to()) }}</span>
      </div>
      <app-table [rows]="rows()" [cols]="cols" [actions]="acts()" csv="expenses" [title]="'المصروفات'" placeholder="بحث بالبند أو البيان…" [searchKeys]="key" />
    </div>
    @if (form(); as f) {
      <app-modal [title]="editId() ? 'تعديل مصروف' : 'مصروف جديد'" width="480px" (closed)="form.set(null); editId.set('')">
        <app-form [fields]="fields()" [value]="f" [busy]="busy()" (save)="save($event)" (cancel)="form.set(null)" />
      </app-modal>
    }
  `,
})
export class Expenses {
  protected d = inject(Data);
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected num = num; protected money = money; protected dateAr = dateAr;
  protected from = signal(dayKey(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  protected to = signal(dayKey());
  protected form = signal<Record<string, any> | null>(null);
  protected busy = signal(false);
  protected key = (e: Expense) => `${e.category} ${e.note} ${e.paidBy}`;
  protected rows = computed(() => this.d.expenses.items().filter((e) => e.date >= this.from() && e.date <= this.to()).sort((a, b) => b.date.localeCompare(a.date)));
  protected total = computed(() => sumBy(this.rows(), (e) => e.amount));
  protected topCat = computed(() => {
    const m = new Map<string, number>();
    for (const e of this.rows()) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    return best ? `${best[0]} · ${money(best[1])}` : '—';
  });
  protected cols: Col<Expense>[] = [
    { label: 'التاريخ', val: (e) => dateAr(e.date), raw: (e) => e.date },
    { label: 'البند', val: (e) => e.category },
    { label: 'المبلغ', val: (e) => money(e.amount), raw: (e) => e.amount },
    { label: 'طريقة الدفع', val: (e) => (e.method === 'cash' ? 'نقدي من خارج الدرج' : e.method === 'bank' ? 'تحويل بنكي' : 'محفظة') },
    { label: 'البيان', val: (e) => e.note || '—' },
    { label: 'سجّله', val: (e) => e.paidBy },
  ];
  protected acts = computed<RowAction<Expense>[]>(() => this.auth.can('expenses.manage') ? [
    { label: 'تعديل', icon: '✏️', run: (e: Expense) => this.edit(e) },
    { label: 'حذف', icon: '🗑', kind: 'danger' as const, run: (e: Expense) => this.del(e) },
  ] : []);
  protected editId = signal('');
  edit(e: Expense) { this.editId.set(e.id); this.form.set({ date: e.date, category: e.category, amount: e.amount, note: e.note, method: e.method }); }
  protected fields = computed<Field[]>(() => {
    const cats = String(this.d.meta.get('expenseCategories') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    return [
      { key: 'date', label: 'التاريخ', type: 'date', required: true },
      { key: 'category', label: 'البند', type: 'select', required: true, options: cats.map((c) => ({ v: c, l: c })) },
      { key: 'amount', label: 'المبلغ', type: 'number', required: true, min: 0.01 },
      { key: 'method', label: 'طريقة الدفع', type: 'select', required: true, options: [{ v: 'cash', l: 'نقدي من خارج الدرج' }, { v: 'bank', l: 'تحويل بنكي' }, { v: 'wallet', l: 'محفظة إلكترونية' }] },
      { key: 'note', label: 'البيان / ملاحظات', type: 'textarea' },
    ];
  });
  openNew() {
    this.editId.set('');
    const cats = String(this.d.meta.get('expenseCategories') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    this.form.set({ date: dayKey(), category: cats[0] ?? 'أخرى', amount: 0, method: 'cash', note: '' });
  }
  async save(v: Record<string, any>) {
    this.busy.set(true);
    const payload = { date: String(v['date']), category: String(v['category']), amount: Number(v['amount']) || 0, note: String(v['note'] ?? ''), method: (v['method'] as 'cash' | 'bank' | 'wallet') ?? 'cash' };
    try {
      if (this.editId()) { await this.d.updateExpense(this.editId(), payload); this.ui.toast('تم تعديل المصروف'); }
      else { await this.d.addExpense(payload); this.ui.toast('تم تسجيل المصروف'); }
      this.editId.set('');
      this.form.set(null);
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
  async del(e: Expense) {
    if (!(await this.ui.confirm(`حذف مصروف «${e.category}» بقيمة ${money(e.amount)}؟`, 'حذف', true))) return;
    try { await this.d.removeExpense(e.id); this.ui.toast('تم الحذف'); } catch (err) { this.ui.error(err); }
  }
}
