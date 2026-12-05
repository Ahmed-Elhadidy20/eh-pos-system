import { Component, inject, signal } from '@angular/core';
import { Meta } from '../core/meta-store';
import { AppForm, Ui, type Field } from '../core/ui';

@Component({
  selector: 'app-settings',
  imports: [AppForm],
  template: `
    <div class="card" style="max-width:720px">
      <h3>⚙️ إعدادات المتجر</h3>
      <app-form [fields]="fields" [value]="meta.settings()" [cancelable]="false" [busy]="busy()" (save)="save($event)" />
    </div>
  `,
})
export class Settings {
  protected meta = inject(Meta);
  private ui = inject(Ui);
  protected busy = signal(false);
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
}
