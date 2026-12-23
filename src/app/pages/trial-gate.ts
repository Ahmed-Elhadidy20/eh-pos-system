import { Component, inject } from '@angular/core';
import { Auth } from '../core/auth';
import { Meta } from '../core/meta-store';
import { Trial } from '../core/trial';
import { TRIAL_DAYS, WHATSAPP_DISPLAY, waLink } from '../core/flags';
import { icoClass } from '../core/icons';

/** شاشة بتقفل النظام لما حساب التجربة يخلص. */
@Component({
  selector: 'app-trial-gate',
  template: `
    <div class="gate">
      <div class="card gate-card">
        <div class="stack">
          <div class="ico"><i [class]="ico('clock')"></i></div>
          <h2>التجربة خلصت</h2>
          <p class="muted small">
            حسابك كان في تجربة {{ trial.days }} يوم. شغلك كله محفوظ زي ما هو — لو عايز تكمّل، كلّمنا على واتساب
            وبنسلّمك نفس المتجر ونفس البيانات من غير أي إعادة إدخال.
          </p>
          <div class="row wrap" style="gap:8px;margin-top:6px">
            <a class="btn primary" [href]="trial.waContinue" target="_blank" rel="noopener">كمّل الاشتراك على واتساب</a>
            <a class="btn" [href]="trial.waExtend" target="_blank" rel="noopener">اطلب نسخة من بياناتي</a>
          </div>
          <div class="tiny muted" style="margin-top:10px">
            التواصل المباشر: واتساب {{ phone }} — {{ storeName() }}
          </div>
          <button class="btn sm" style="align-self:flex-start" (click)="logout()">خروج</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .gate{min-height:70vh;display:grid;place-items:center;padding:18px}
    .gate-card{max-width:520px;width:100%}
    .ico{width:44px;height:44px;border-radius:13px;background:#efe9ff;color:#6b46e5;display:grid;place-items:center;font-size:22px}
    h2{font-size:20px}
  `],
})
export class TrialGate {
  trial = inject(Trial);
  private auth = inject(Auth);
  private meta = inject(Meta);
  phone = WHATSAPP_DISPLAY;
  ico = icoClass;
  waHelp = waLink(`مرحبًا أحمد، محتاج مساعدة في حساب التجربة (${TRIAL_DAYS} يوم) لنظام الكاشير والمخزون.`);

  storeName(): string { return String(this.meta.get('storeName') ?? 'متجرك'); }

  async logout() {
    await this.auth.logout();
    window.location.hash = '#/welcome';
  }
}
