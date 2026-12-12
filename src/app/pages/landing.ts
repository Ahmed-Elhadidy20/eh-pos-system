import { Component, computed, inject } from '@angular/core';
import { Meta } from '../core/meta-store';
import { APP_ICON, APP_TITLE } from '../meta';
import { icoClass } from '../core/icons';

interface Plan { name: string; price: string; per: string; items: string[]; best?: boolean }

/** صفحة هبوط عامة: بتظهر للي داخل على النظام من غير حساب — فيها المميزات والأسعار ووسيلة تواصل. */
@Component({
  selector: 'app-landing',
  template: `
    <div class="lp">
      <header class="lp-top">
        <div class="lp-brand"><span class="logo"><i [class]="icoClass(icon)"></i></span> {{ title }}</div>
        <a class="btn primary" href="#/login">دخول النظام</a>
      </header>

      <section class="lp-hero">
        <h1>كاشير ومخزون وحسابات محلك في مكان واحد</h1>
        <p class="lp-sub">بيع بالباركود، مخزون بيتحدّث لوحده، آجل للعملاء، ورديات وخزينة، وتقرير إغلاق يومي — كل ده من الموبايل أو الكمبيوتر، وبيشتغل حتى لو النت قطع.</p>
        <div class="lp-cta">
          <a class="btn primary lg" href="#/login">جرّب النظام</a>
          @if (phone()) { <a class="btn lg" [href]="wa()" target="_blank" rel="noopener">تواصل واتساب</a> }
        </div>
      </section>

      <section class="lp-grid">
        @for (f of features; track f.t) {
          <div class="lp-card"><div class="lp-ic">{{ f.i }}</div><div class="bold">{{ f.t }}</div><div class="muted small">{{ f.d }}</div></div>
        }
      </section>

      <section class="lp-plans">
        <h2>الأسعار</h2>
        <p class="muted small">الأسعار قابلة للتعديل من إعدادات المتجر.</p>
        <div class="lp-plan-grid">
          @for (p of plans(); track p.name) {
            <div class="lp-card plan" [class.best]="p.best">
              @if (p.best) { <div class="tag">الأكثر اختياراً</div> }
              <div class="bold plan-name">{{ p.name }}</div>
              <div class="plan-price">{{ p.price }}<span class="muted small">{{ p.per }}</span></div>
              <ul>@for (i of p.items; track i) { <li>{{ i }}</li> }</ul>
              <a class="btn block" [class.primary]="p.best" [href]="wa()" target="_blank" rel="noopener">اطلب الاشتراك</a>
            </div>
          }
        </div>
      </section>

      <section class="lp-contact">
        <h2>تواصل معنا</h2>
        <div class="lp-card">
          <div class="kv-line"><span class="muted">الهاتف</span><b class="ltr">{{ phone() || '—' }}</b></div>
          <div class="kv-line"><span class="muted">واتساب</span><b class="ltr">{{ phone() || '—' }}</b></div>
          <div class="kv-line"><span class="muted">العنوان</span><b>{{ address() || '—' }}</b></div>
        </div>
      </section>

      <footer class="lp-foot muted small">© {{ year }} {{ title }} — كل الحقوق محفوظة.</footer>
    </div>
  `,
  styles: [`
    .lp { max-width: 1040px; margin-inline: auto; padding: 18px 16px 40px; }
    .lp-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0 18px; }
    .lp-brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 18px; }
    .lp-hero { text-align: center; padding: 34px 10px 26px; }
    .lp-hero h1 { font-size: 30px; line-height: 1.35; margin-bottom: 12px; color: var(--brand); }
    .lp-sub { max-width: 720px; margin: 0 auto 20px; color: var(--muted); line-height: 1.9; }
    .lp-cta { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .btn.lg { padding: 12px 22px; font-size: 15px; }
    .lp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin: 24px 0; }
    .lp-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; box-shadow: var(--shadow); }
    .lp-ic { font-size: 22px; margin-bottom: 8px; }
    .lp-plans { margin: 34px 0; text-align: center; }
    .lp-plan-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; margin-top: 14px; text-align: start; }
    .plan { position: relative; display: flex; flex-direction: column; gap: 8px; }
    .plan.best { border-color: var(--brand); }
    .tag { position: absolute; top: -10px; inset-inline-start: 14px; background: var(--brand); color: #fff; font-size: 11px; font-weight: 800; border-radius: 99px; padding: 3px 10px; }
    .plan-name { font-size: 16px; }
    .plan-price { font-size: 26px; font-weight: 800; color: var(--brand); }
    .plan ul { margin: 6px 0 12px; padding-inline-start: 18px; line-height: 1.9; font-size: 13px; }
    .lp-contact { margin: 30px 0; }
    .kv-line { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px dashed var(--border); }
    .kv-line:last-child { border-bottom: none; }
    .lp-foot { text-align: center; margin-top: 26px; }
    @media (max-width: 640px) { .lp-hero h1 { font-size: 23px; } }
  `],
})
export class Landing {
  private meta = inject(Meta);
  protected title = APP_TITLE; protected icon = APP_ICON; protected icoClass = icoClass;
  protected year = new Date().getFullYear();
  protected phone = computed(() => String(this.meta.get('phone') ?? '01001234567'));
  protected address = computed(() => String(this.meta.get('address') ?? ''));
  protected wa = computed(() => {
    const p = this.phone().replace(/\D/g, '');
    return p ? `https://wa.me/2${p.replace(/^0/, '')}` : '#/login';
  });
  protected features = [
    { i: '🛒', t: 'كاشير سريع', d: 'مسح باركود أو بحث بالاسم، خصم بالنسبة أو المبلغ، وتعليق فاتورة واستكمالها.' },
    { i: '📦', t: 'مخزون دقيق', d: 'المخزون بيتخصم مع كل بيع، حد تنبيه لكل صنف، وصلاحية للبضاعة اللي بتخلص بسرعة.' },
    { i: '👥', t: 'آجل العملاء', d: 'حد ائتماني لكل عميل، متابعة المديونيات والتحصيل، وتنبيه لو عدّى الحد.' },
    { i: '💵', t: 'ورديات وخزينة', d: 'فتح وإغلاق وردية، نقدية متوقعة، وفرق الدرج بيتحسب لوحده.' },
    { i: '📈', t: 'تقارير وإغلاق', d: 'أرباح وأصناف راكدة وساعات ذروة، وتقرير إغلاق يومي جاهز للطباعة أو الواتساب.' },
    { i: '🔐', t: 'صلاحيات وسجل', d: 'كل مستخدم بصلاحيات محددة، وسجل تغييرات لكل عملية في النظام.' },
  ];
  protected plans = computed<Plan[]>(() => {
    const basic = String(this.meta.get('planBasicPrice') ?? '299');
    const pro = String(this.meta.get('planProPrice') ?? '499');
    return [
      { name: 'مجاني', price: '0 ج.م', per: ' / للتجربة', items: ['فرع واحد', 'مستخدمان', 'كاشير ومخزون وتقارير أساسية'] },
      { name: 'أساسي', price: basic + ' ج.م', per: ' / شهرياً', items: ['مستخدمون غير محدودين', 'آجل العملاء والورديات', 'تقارير وتصدير Excel و PDF'], best: true },
      { name: 'احترافي', price: pro + ' ج.م', per: ' / شهرياً', items: ['كل مزايا الأساسي', 'أصناف وصلاحية وباركود', 'نسخ احتياطي يومي ودعم أولوية'] },
    ];
  });
}
