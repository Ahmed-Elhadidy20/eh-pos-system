import { Component, Injectable, computed, inject, input, linkedSignal, output, signal, HostListener } from '@angular/core';
import { AppInfo, OrgName, exportCsvFile, exportPdf, exportXlsx, XDoc } from './export';
import { icoClass } from './icons';
import { num } from './fmt';

/* ---------- toasts + confirm ---------- */
/** رسائل خطأ عربية مفهومة بدل نص Firebase الإنجليزي. */
export function errText(e: unknown): string {
  const any = e as any;
  const code = String(any?.code ?? '');
  const msg = String(any?.message ?? any ?? '');
  if (code.includes('permission-denied') || msg.includes('insufficient permissions')) return 'ليست لديك صلاحية لتنفيذ هذا الإجراء.';
  if (code.includes('unavailable') || msg.includes('offline')) return 'تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.';
  if (code.includes('failed-precondition') || msg.includes('requires an index')) return 'الخادم يحتاج فهرساً لهذا الاستعلام. أبلغ المدير.';
  if (code.includes('resource-exhausted') || msg.includes('quota')) return 'تم تجاوز الحد المسموح مؤقتاً. حاول بعد قليل.';
  if (code.includes('auth/')) return msg;
  return msg && !/^[A-Za-z0-9 .:_\-]+$/.test(msg) ? msg : 'تعذر إتمام العملية. حاول مرة أخرى.';
}

@Injectable({ providedIn: 'root' })
export class Ui {
  readonly toasts = signal<{ id: number; msg: string; kind: 'ok' | 'err' }[]>([]);
  readonly dialog = signal<{ msg: string; ok: string; danger: boolean; res: (v: boolean) => void } | null>(null);
  private n = 0;
  toast(msg: string, kind: 'ok' | 'err' = 'ok') {
    const text = (msg ?? '').toString().trim() || (kind === 'err' ? 'حدث خطأ غير متوقع. حاول مرة أخرى.' : 'تم');
    msg = text;
    const id = ++this.n;
    this.toasts.update((t) => [...t, { id, msg, kind }]);
    setTimeout(() => this.toasts.update((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 4000 : 3000);
  }
  error(e: unknown) { console.error('[pos]', e); this.toast(errText(e), 'err'); }
  confirm(msg: string, ok = 'تأكيد', danger = false) {
    return new Promise<boolean>((res) => this.dialog.set({ msg, ok, danger, res }));
  }
}

@Component({
  selector: 'ui-host',
  template: `
    <div class="toasts no-print">
      @for (t of ui.toasts(); track t.id) { <div class="toast" [class.err]="t.kind === 'err'">{{ t.msg }}</div> }
    </div>
    @if (ui.dialog(); as d) {
      <div class="modal-back" (click)="close(false)">
        <div class="modal small-modal" (click)="$event.stopPropagation()" role="alertdialog">
          <p class="bold" style="margin-bottom:18px">{{ d.msg }}</p>
          <div class="actions">
            <button class="btn" [class.danger]="d.danger" [class.primary]="!d.danger" (click)="close(true)">{{ d.ok }}</button>
            <button class="btn" (click)="close(false)">إلغاء</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class UiHost {
  constructor(protected ui: Ui) {}
  close(v: boolean) { const d = this.ui.dialog(); this.ui.dialog.set(null); d?.res(v); }
}

/* ---------- modal ---------- */
@Component({
  selector: 'app-modal',
  template: `
    <div class="modal-back" (mousedown)="back($event)">
      <div class="modal" [style.max-width]="width()" role="dialog" aria-modal="true">
        <div class="modal-head"><h2>{{ title() }}</h2><button class="x" (click)="closed.emit()" aria-label="إغلاق"><i class="ic ic-x"></i></button></div>
        <ng-content />
      </div>
    </div>
  `,
})
export class Modal {
  title = input('');
  width = input('620px');
  closed = output();
  back(e: MouseEvent) { if ((e.target as HTMLElement).classList.contains('modal-back')) this.closed.emit(); }
  @HostListener('document:keydown.escape') esc() { this.closed.emit(); }
}

/* ---------- form ---------- */
export interface Field {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'tel' | 'email' | 'date' | 'time' | 'select' | 'textarea' | 'password' | 'checkbox';
  required?: boolean;
  min?: number; max?: number; minLen?: number; step?: number;
  pattern?: RegExp; patternMsg?: string;
  options?: { v: string | number; l: string }[];
  full?: boolean; placeholder?: string; hint?: string; readonly?: boolean; ltr?: boolean;
  hide?: (v: Record<string, any>) => boolean;
  validate?: (v: Record<string, any>) => string | null;
}

@Component({
  selector: 'app-form',
  template: `
    <form class="form-grid" (submit)="submit($event)" novalidate autocomplete="off">
      @for (f of fields(); track f.key) {
        @if (!f.hide || !f.hide(vals())) {
          <div class="field" [class.full]="f.full || f.type === 'textarea'" [class.bad]="shown() && err(f)">
            @if (f.type !== 'checkbox') {
              <label [attr.for]="'f-' + f.key">{{ f.label }}@if (f.required) { <b class="req">*</b> }</label>
            }
            @switch (f.type) {
              @case ('select') {
                @if (shortList(f)) {
                  <div class="seg" [id]="'f-' + f.key">
                    @for (o of f.options ?? []; track o.v) {
                      <button type="button" class="seg-btn" [class.on]="'' + o.v === '' + vals()[f.key]" [disabled]="f.readonly" (click)="set(f.key, o.v, f)">{{ o.l }}</button>
                    }
                  </div>
                } @else {
                  <div class="picker">
                    <input class="input" [id]="'f-' + f.key" autocomplete="off" [readOnly]="!!f.readonly"
                      [value]="openKey() === f.key ? (q()[f.key] ?? '') : selLabel(f)"
                      [placeholder]="openKey() === f.key ? (selLabel(f) || 'اكتب للبحث…') : (f.placeholder ?? 'اختر…')"
                      (focus)="openPick(f.key)" (input)="typePick(f.key, $any($event.target).value)" />
                    @if (openKey() === f.key) {
                      <div class="pick-list">
                        @for (o of pickOpts(f); track o.v) {
                          <button type="button" class="pick-item" [class.on]="'' + o.v === '' + vals()[f.key]" (click)="choose(f, o.v)">{{ o.l }}</button>
                        }
                        @if (!pickOpts(f).length) { <div class="pick-empty">لا نتائج مطابقة</div> }
                      </div>
                    }
                  </div>
                }
              }
              @case ('textarea') {
                <textarea class="input" rows="3" [id]="'f-' + f.key" [value]="vals()[f.key] ?? ''" [placeholder]="f.placeholder ?? ''"
                  (input)="set(f.key, $any($event.target).value, f)"></textarea>
              }
              @case ('checkbox') {
                <label class="check"><input type="checkbox" [checked]="!!vals()[f.key]" (change)="set(f.key, $any($event.target).checked, f)" /> {{ f.label }}</label>
              }
              @default {
                <input class="input" [class.ltr]="f.ltr || f.type === 'email' || f.type === 'tel' || f.type === 'password'" [id]="'f-' + f.key" [type]="f.type ?? 'text'"
                  [value]="vals()[f.key] ?? ''" [placeholder]="f.placeholder ?? ''" [readOnly]="!!f.readonly"
                  [attr.min]="f.min" [attr.max]="f.max" [attr.step]="f.step ?? (f.type === 'number' ? 'any' : null)"
                  [attr.inputmode]="f.type === 'number' ? 'decimal' : null"
                  (input)="set(f.key, $any($event.target).value, f)" />
              }
            }
            @if (shown() && err(f); as m) { <small class="err">{{ m }}</small> }
            @else if (f.hint) { <small class="muted">{{ f.hint }}</small> }
          </div>
        }
      }
      <div class="full actions">
        <button class="btn primary" type="submit" [disabled]="busy()">{{ busy() ? 'جارٍ الحفظ…' : submitLabel() }}</button>
        @if (cancelable()) { <button class="btn" type="button" (click)="cancel.emit()">إلغاء</button> }
        <ng-content />
      </div>
    </form>
  `,
})
export class AppForm {
  fields = input.required<Field[]>();
  value = input<Record<string, any>>({});
  submitLabel = input('حفظ');
  cancelable = input(true);
  busy = input(false);
  save = output<Record<string, any>>();
  cancel = output();
  changed = output<Record<string, any>>();
  protected shown = signal(false);
  protected openKey = signal<string | null>(null);
  protected q = signal<Record<string, string>>({});
  @HostListener('document:pointerdown', ['$event'])
  closePick(e: PointerEvent) {
    const t = e.target as HTMLElement | null;
    if (!t || !t.closest('.picker')) this.openKey.set(null);
  }
  /** قوائم قصيرة (٤ خيارات أو أقل بلا خيار فارغ) بتبقى أزرار مباشرة بدل قائمة. */
  shortList(f: Field): boolean {
    const o = f.options ?? [];
    return o.length > 0 && o.length <= 4 && o.every((x) => x.v !== '' && x.v !== null && x.v !== undefined) && !f.placeholder;
  }
  selLabel(f: Field): string {
    const cur = this.vals()[f.key];
    if (cur === '' || cur === null || cur === undefined) return '';
    const o = (f.options ?? []).find((x) => '' + x.v === '' + cur);
    return o ? o.l : '';
  }
  openPick(k: string) { this.q.update((x) => ({ ...x, [k]: '' })); this.openKey.set(k); }
  typePick(k: string, v: string) { this.q.update((x) => ({ ...x, [k]: v })); this.openKey.set(k); }
  pickOpts(f: Field): { v: string | number; l: string }[] {
    const raw = (this.q()[f.key] ?? '').trim().toLowerCase();
    let all = [...(f.options ?? [])];
    if (!f.required && !all.some((o) => o.v === '')) all = [{ v: '', l: '— بدون —' }, ...all];
    const list = raw ? all.filter((o) => ('' + o.l).toLowerCase().includes(raw) || ('' + o.v).toLowerCase().includes(raw)) : all;
    return list.slice(0, 40);
  }
  choose(f: Field, v: string | number) {
    this.set(f.key, v, f);
    this.q.update((x) => ({ ...x, [f.key]: '' }));
    this.openKey.set(null);
  }
  protected vals = linkedSignal<Record<string, any>>(() => ({ ...this.value() }));

  set(key: string, raw: any, f: Field) {
    let v = raw;
    if (f.type === 'number') v = raw === '' ? null : Number(raw);
    if (f.type === 'select' && f.options?.length && typeof f.options[0].v === 'number' && raw !== '') v = Number(raw);
    this.vals.update((x) => ({ ...x, [key]: v }));
    this.changed.emit(this.vals());
  }
  err(f: Field): string | null {
    if (f.hide?.(this.vals())) return null;
    const v = this.vals()[f.key];
    const empty = v === undefined || v === null || v === '' || v === false;
    if (f.required && (f.type === 'checkbox' ? !v : empty)) return 'هذا الحقل مطلوب';
    if (empty) return f.validate?.(this.vals()) ?? null;
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) return 'صيغة البريد الإلكتروني غير صحيحة';
    if (f.type === 'tel' && !/^[0-9+\s\-()]{7,20}$/.test(String(v))) return 'رقم الهاتف غير صحيح';
    if (f.type === 'number') {
      if (typeof v !== 'number' || isNaN(v)) return 'أدخل رقماً صحيحاً';
      if (f.min !== undefined && v < f.min) return `القيمة يجب ألا تقل عن ${f.min}`;
      if (f.max !== undefined && v > f.max) return `القيمة يجب ألا تزيد عن ${f.max}`;
    }
    if (f.minLen && String(v).length < f.minLen) return `يجب ألا يقل عن ${f.minLen} أحرف`;
    if (f.pattern && !f.pattern.test(String(v))) return f.patternMsg ?? 'القيمة غير صحيحة';
    return f.validate?.(this.vals()) ?? null;
  }
  submit(e: Event) {
    e.preventDefault();
    this.shown.set(true);
    if (this.fields().some((f) => this.err(f))) {
      queueMicrotask(() => (document.querySelector('.field.bad input, .field.bad select, .field.bad textarea') as HTMLElement | null)?.focus());
      return;
    }
    const out: Record<string, any> = {};
    for (const f of this.fields()) {
      if (f.hide?.(this.vals())) continue;
      const v = this.vals()[f.key];
      out[f.key] = typeof v === 'string' ? v.trim() : v ?? (f.type === 'number' ? 0 : '');
    }
    this.save.emit(out);
  }
}

/* ---------- table ---------- */
export interface Col<T = any> {
  label: string;
  val?: (r: T) => string | number | null | undefined;
  raw?: (r: T) => string | number; // sort + csv value
  badge?: (r: T) => { t: string; k: 'success' | 'warn' | 'danger' | 'info' | 'muted' } | null;
  cls?: string;
  nosort?: boolean;
}
export interface RowAction<T = any> {
  label: string; icon?: string; kind?: 'danger' | 'primary' | 'success';
  show?: (r: T) => boolean; run: (r: T) => void;
}

@Component({
  selector: 'app-table',
  template: `
    <div class="toolbar tbl-bar no-print">
      @if (searchable()) { <input class="input grow" type="search" [placeholder]="placeholder()" [value]="q()" (input)="q.set($any($event.target).value); page.set(0)" /> }
      <ng-content select="[bar]" />
      <span class="muted small">{{ num(filtered().length) }} سجل</span>
      @if (csv()) {
        <button class="btn sm" [disabled]="busy()" (click)="doExport('xlsx')"><i class="ic ic-download"></i> Excel</button>
        <button class="btn sm" [disabled]="busy()" (click)="doExport('pdf')"><i class="ic ic-file"></i> PDF</button>
        <button class="btn sm" [disabled]="busy()" (click)="doExport('csv')"><i class="ic ic-sheet"></i> CSV</button>
      }
    </div>
    <div class="table-wrap">
      <table class="rtable">
        <thead><tr>
          @for (c of cols(); track c.label; let i = $index) {
            <th [class.sortable]="!c.nosort" (click)="sortBy(i)">{{ c.label }}@if (sortCol() === i) { <i class="ic" [class]="asc() ? 'ic ic-chevron-up' : 'ic ic-chevron-down'"></i> }</th>
          }
          @if (actions().length) { <th class="no-print"></th> }
        </tr></thead>
        <tbody>
          @for (r of paged(); track r.id ?? $index) {
            <tr [class.clickable]="clickable()" (click)="rowClick.emit(r)">
              @for (c of cols(); track c.label) {
                <td [attr.data-label]="c.label" [class]="c.cls ?? ''">
                  @if (c.badge && c.badge(r); as b) { <span class="badge b-{{ b.k }}">{{ b.t }}</span> }
                  @else { {{ c.val ? c.val(r) : '' }} }
                </td>
              }
              @if (actions().length) {
                <td class="acts no-print" (click)="$event.stopPropagation()">
                  @for (a of actions(); track a.label) {
                    @if (!a.show || a.show(r)) { <button class="btn sm" [class.danger]="a.kind === 'danger'" [class.primary]="a.kind === 'primary'" [class.success]="a.kind === 'success'" (click)="a.run(r)"><i [class]="icoClass(a.icon)"></i> {{ a.label }}</button> }
                  }
                </td>
              }
            </tr>
          } @empty {
            <tr><td [attr.colspan]="cols().length + 1" class="empty">{{ empty() }}</td></tr>
          }
        </tbody>
      </table>
    </div>
    @if (pages() > 1) {
      <div class="pager no-print">
        <button class="btn sm" [disabled]="page() === 0" (click)="page.set(page() - 1)">السابق</button>
        <span class="muted small">صفحة {{ num(page() + 1) }} من {{ num(pages()) }}</span>
        <button class="btn sm" [disabled]="page() >= pages() - 1" (click)="page.set(page() + 1)">التالي</button>
      </div>
    }
  `,
})
export class AppTable {
  private ui = inject(Ui);
  protected icoClass = icoClass;
  protected num = num;
  rows = input.required<any[]>();
  cols = input.required<Col[]>();
  actions = input<RowAction[]>([]);
  searchKeys = input<((r: any) => string) | null>(null);
  placeholder = input('بحث…');
  empty = input('لا توجد بيانات');
  pageSize = input(15);
  csv = input<string>('');
  org = input('');
  title = input('تقرير');
  meta = input<string[]>([]);
  clickable = input(false);
  searchable = input(true);
  rowClick = output<any>();
  protected q = signal('');
  protected page = signal(0);
  protected sortCol = signal(-1);
  protected asc = signal(true);

  protected filtered = computed(() => {
    const q = this.q().trim().toLowerCase();
    const fn = this.searchKeys();
    let r = this.rows();
    if (q) r = r.filter((x) => (fn ? fn(x) : this.cols().map((c) => String(c.val?.(x) ?? '')).join(' ')).toLowerCase().includes(q));
    const i = this.sortCol();
    if (i >= 0) {
      const c = this.cols()[i];
      const g = (x: any) => c.raw?.(x) ?? c.val?.(x) ?? '';
      r = [...r].sort((a, b) => {
        const x = g(a), y = g(b);
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ar')) * (this.asc() ? 1 : -1);
      });
    }
    return r;
  });
  protected pages = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize())));
  protected paged = computed(() => {
    const p = Math.min(this.page(), this.pages() - 1);
    return this.filtered().slice(p * this.pageSize(), (p + 1) * this.pageSize());
  });
  sortBy(i: number) {
    if (this.cols()[i].nosort) return;
    if (this.sortCol() === i) this.asc.update((a) => !a); else { this.sortCol.set(i); this.asc.set(true); }
  }
  protected busy = signal(false);
  protected docFor(): XDoc {
    return {
      org: this.org() || OrgName.value || AppInfo.org, title: this.title() || this.csv(), cols: this.cols(),
      rows: this.filtered(), fileName: this.csv() || 'report',
      meta: [...this.meta(), `${this.filtered().length} سجل`],
    };
  }
  async doExport(fmt: 'xlsx' | 'pdf' | 'csv') {
    const ui = this.ui;
    this.busy.set(true);
    try {
      const doc = this.docFor();
      if (fmt === 'xlsx') await exportXlsx(doc);
      else if (fmt === 'csv') exportCsvFile(doc);
      else await exportPdf(doc);
      ui.toast('تم إنشاء ملف ' + (fmt === 'pdf' ? 'PDF' : fmt.toUpperCase()));
    } catch (e) { ui.error(e); }
    this.busy.set(false);
  }

}
