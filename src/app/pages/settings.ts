import { Component, computed, inject, signal } from '@angular/core';
import { Data } from '../data';
import { Meta } from '../core/meta-store';
import { Auth } from '../core/auth';
import { AppForm, Ui, type Field } from '../core/ui';
import { clearDemo, demoCount, seedDemo } from '../seed';
import { shrinkImage } from '../core/img';

@Component({
  selector: 'app-settings',
  imports: [AppForm],
  template: `
    <div class="card" style="max-width:720px">
      <h3><i class="ic ic-settings"></i> إعدادات المتجر</h3>
      <app-form [fields]="fields" [value]="meta.settings()" [cancelable]="false" [busy]="busy()" (save)="save($event)" />
    </div>


    <div class="card" style="max-width:720px;margin-top:16px">
      <h3><i class="ic ic-settings"></i> شعار المتجر</h3>
      <p class="muted">يظهر أعلى الإيصال المطبوع. تُصغَّر الصورة تلقائياً إلى 320 بكسل حتى لا تثقل النظام.</p>
      @if (logo()) { <img [src]="logo()" alt="شعار المتجر" style="max-height:72px;max-width:200px;display:block;margin:0 0 10px" /> }
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label class="btn" style="cursor:pointer">اختيار صورة<input type="file" accept="image/*" style="display:none" (change)="pickLogo($event)" /></label>
        @if (logo()) { <button class="btn danger" (click)="removeLogo()">إزالة الشعار</button> }
      </div>
    </div>
    <div class="card" style="max-width:720px;margin-top:16px">
      <h3><i class="ic ic-flask"></i> بيانات تجريبية</h3>
      <p class="muted">
        بيانات وهمية (أصناف، عملاء، موردون، فواتير وورديات) لعرض النظام على العميل.
        كل سجل يحمل علامة «تجريبي»، والحذف يمسح هذه السجلات فقط ولا يقترب من أي بيانات حقيقية.
      </p>
      <p>
        الحالة:
        @if (count() > 0) {
          <b>البيانات التجريبية محمّلة ({{ count() }} صنف)</b>
        } @else {
          <b>لا توجد بيانات تجريبية</b>
        }
      </p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn" [disabled]="busy() || count() > 0" (click)="seed()">تحميل بيانات تجريبية</button>
        <button class="btn danger" [disabled]="busy() || count() === 0" (click)="clear()">حذف البيانات التجريبية والبدء من جديد</button>
      </div>
    </div>
  `,
})
export class Settings {
  protected meta = inject(Meta);
  private ui = inject(Ui);
  private data = inject(Data);
  private auth = inject(Auth);
  protected busy = signal(false);
  protected count = computed(() => demoCount(this.data));

  protected logo = computed(() => String(this.meta.settings()['logo'] ?? ''));
  async pickLogo(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return this.ui.error('الصورة كبيرة — اختر صورة أصغر من 3 ميجابايت');
    try {
      const data = await shrinkImage(f, 320, 320, 0.85);
      await this.meta.save({ logo: data });
      this.ui.toast('تم حفظ الشعار');
    } catch (err) { this.ui.error(err); }
    (e.target as HTMLInputElement).value = '';
  }
  async removeLogo() { await this.meta.save({ logo: '' }); this.ui.toast('تم إزالة الشعار'); }

  protected fields: Field[] = [
    { key: 'storeName', label: 'اسم المتجر (يظهر في الإيصال)', required: true, full: true },
    { key: 'phone', label: 'هاتف المتجر', type: 'tel' },
    { key: 'address', label: 'العنوان' },
    { key: 'taxRate', label: 'نسبة الضريبة ٪ (0 = بدون)', type: 'number', min: 0, max: 100, required: true },
    { key: 'defaultMinStock', label: 'حد تنبيه المخزون الافتراضي', type: 'number', min: 0, required: true },
    { key: 'receiptFooter', label: 'نص أسفل الإيصال', full: true },
    { key: 'allowNegativeStock', label: 'السماح بالبيع مع رصيد صفر أو سالب', type: 'checkbox', full: true },
  ];

  async save(v: Record<string, any>) {
    this.busy.set(true);
    try { await this.meta.save(v); this.ui.toast('تم حفظ الإعدادات'); } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }

  async seed() {
    if (!(await this.ui.confirm('تحميل بيانات تجريبية وهمية لعرض النظام؟'))) return;
    this.busy.set(true);
    try {
      await seedDemo(this.data, this.auth.profile()?.name ?? 'المدير');
      this.ui.toast('تم تحميل البيانات التجريبية');
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }

  async clear() {
    if (!(await this.ui.confirm('حذف كل السجلات التجريبية؟ لن تُحذف أي بيانات أدخلتها بنفسك.', 'حذف', true))) return;
    this.busy.set(true);
    try {
      const r = await clearDemo(this.data);
      if (r.failed) this.ui.error(`تم حذف ${r.deleted} سجل، وتعذر حذف ${r.failed} سجل بسبب صلاحيات القواعد`);
      else this.ui.toast('تم حذف ' + r.deleted + ' سجل تجريبي');
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }
}
