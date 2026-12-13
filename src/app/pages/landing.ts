import { Component, computed, inject } from '@angular/core';
import { Meta } from '../core/meta-store';
import { APP_ICON, APP_TITLE } from '../meta';
import { icoClass } from '../core/icons';

const WA_BASIC = 'https://wa.me/201000412617?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%20%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D8%B9%D8%A7%D9%8A%D8%B2%20%D8%A3%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D9%83%D8%A7%D8%B4%D9%8A%D8%B1%20%D9%81%D9%8A%20%D8%A7%D9%84%D8%AE%D8%B7%D8%A9%20%D8%A7%D9%84%D8%A3%D8%B3%D8%A7%D8%B3%D9%8A%D8%A9%20%28%D8%AA%D8%B1%D9%83%D9%8A%D8%A8%202500%20%D8%AC%D9%86%D9%8A%D9%87%20%2B%20200%20%D8%AC%D9%86%D9%8A%D9%87%20%D8%B4%D9%87%D8%B1%D9%8A%D9%8B%D8%A7%29.%20%D9%85%D9%85%D9%83%D9%86%20%D8%A7%D9%84%D8%AA%D9%81%D8%A7%D8%B5%D9%8A%D9%84%20%D9%88%D8%B7%D8%B1%D9%8A%D9%82%D8%A9%20%D8%A7%D9%84%D8%A8%D8%AF%D8%A1%D8%9F';
const WA_MID = 'https://wa.me/201000412617?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%20%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D8%B9%D8%A7%D9%8A%D8%B2%20%D8%A3%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D9%83%D8%A7%D8%B4%D9%8A%D8%B1%20%D9%81%D9%8A%20%D8%A7%D9%84%D8%AE%D8%B7%D8%A9%20%D8%A7%D9%84%D9%85%D8%AA%D9%88%D8%B3%D8%B7%D8%A9%20%28%D8%AA%D8%B1%D9%83%D9%8A%D8%A8%203500%20%D8%AC%D9%86%D9%8A%D9%87%20%2B%20350%20%D8%AC%D9%86%D9%8A%D9%87%20%D8%B4%D9%87%D8%B1%D9%8A%D9%8B%D8%A7%29.%20%D9%85%D9%85%D9%83%D9%86%20%D8%A7%D9%84%D8%AA%D9%81%D8%A7%D8%B5%D9%8A%D9%84%20%D9%88%D8%B7%D8%B1%D9%8A%D9%82%D8%A9%20%D8%A7%D9%84%D8%A8%D8%AF%D8%A1%D8%9F';
const WA_FULL = 'https://wa.me/201000412617?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%20%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D8%B9%D8%A7%D9%8A%D8%B2%20%D8%A3%D8%B7%D9%84%D8%A8%20%D8%A7%D8%B4%D8%AA%D8%B1%D8%A7%D9%83%20%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D9%83%D8%A7%D8%B4%D9%8A%D8%B1%20%D9%81%D9%8A%20%D8%A7%D9%84%D8%AE%D8%B7%D8%A9%20%D8%A7%D9%84%D9%83%D8%A7%D9%85%D9%84%D8%A9%20%28%D8%AA%D8%B1%D9%83%D9%8A%D8%A8%205000%20%D8%AC%D9%86%D9%8A%D9%87%20%2B%20550%20%D8%AC%D9%86%D9%8A%D9%87%20%D8%B4%D9%87%D8%B1%D9%8A%D9%8B%D8%A7%29.%20%D9%85%D9%85%D9%83%D9%86%20%D8%A7%D9%84%D8%AA%D9%81%D8%A7%D8%B5%D9%8A%D9%84%20%D9%88%D8%B7%D8%B1%D9%8A%D9%82%D8%A9%20%D8%A7%D9%84%D8%A8%D8%AF%D8%A1%D8%9F';

interface Plan { name: string; price: string; install: string; per: string; items: string[]; cta: string; wa: string; best?: boolean }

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
          <a class="btn primary lg" [href]="waGeneral" target="_blank" rel="noopener">اطلب تجربة على واتساب</a>
          <a class="btn lg" href="#/login">دخول النظام</a>
        </div>
      </section>

      <section class="lp-grid">
        @for (f of features; track f.t) {
          <div class="lp-card"><div class="lp-ic">{{ f.i }}</div><div class="bold">{{ f.t }}</div><div class="muted small">{{ f.d }}</div></div>
        }
      </section>

      <section class="lp-plans">
        <h2>الأسعار</h2>
        <div class="lp-plan-grid">
          @for (p of plans(); track p.name) {
            <div class="lp-card plan" [class.best]="p.best">
              @if (p.best) { <div class="tag">الأكثر اختياراً</div> }
              <div class="bold plan-name">{{ p.name }}</div>
              <div class="plan-price">{{ p.price }}<span class="muted small">{{ p.per }}</span></div>
              <div class="muted small">{{ p.install }}</div>
              <ul>@for (i of p.items; track i) { <li>{{ i }}</li> }</ul>
              <a class="btn block" [class.primary]="p.best" [href]="p.wa" target="_blank" rel="noopener">{{ p.cta }}</a>
            </div>
          }
        </div>
        <p class="muted small" style="margin-top:12px">{{ trialNote }}</p>
        <div class="lp-grid" style="margin-top:10px">
          @for (x of extras; track x.t) {
            <div class="lp-card"><div class="bold">{{ x.t }}</div><div class="muted small">{{ x.p }}</div></div>
          }
        </div>

        <div class="lp-about" style="margin-top:16px;text-align:start">
          <div class="lp-card">
            <div class="bold">داخل في السعر</div>
            <ul class="muted small" style="margin:6px 0 0;padding-inline-start:18px;line-height:1.9">
              <li>حساب متجرك وبياناتك على قاعدة بيانات خاصة بمحلك — مش مشتركة مع أي عميل تاني.</li>
              <li>التركيب مرة واحدة: إنشاء الحساب، رفع منتجاتك، وتدريب الموظفين على النظام.</li>
              <li>تحديثات النظام طول مدة الاشتراك.</li>
              <li>دعم فني على واتساب والتليفون.</li>
              <li>تصدير بياناتك (Excel أو نسخة JSON كاملة) في أي وقت من غير مقابل.</li>
            </ul>
          </div>
          <div class="lp-card">
            <div class="bold">مش داخل في السعر</div>
            <ul class="muted small" style="margin:6px 0 0;padding-inline-start:18px;line-height:1.9">
              <li>الأجهزة: الكمبيوتر أو التابلت والطابعة الحرارية وقارئ الباركود — بنقولك تجيب إيه بالظبط وإنت بتشتري.</li>
              <li>ورق الإيصالات الحراري.</li>
              <li>خط الإنترنت في المحل.</li>
              <li>أجهزة أو فروع زيادة عن اللي في خطتك — بند إضافي بسعره المكتوب فوق.</li>
            </ul>
          </div>
        </div>
      </section>

      <section class="lp-plans">
        <h2>شوف النظام من جوه</h2>
        <div class="lp-shots">
          <img src="shots/cashier.png" alt="شاشة الكاشير" loading="lazy" />
          <img src="shots/products.png" alt="شاشة المنتجات والمخزون" loading="lazy" />
          <img src="shots/audit.png" alt="سجل التغييرات" loading="lazy" />
        </div>
        <p class="muted small">لقطات حقيقية من النظام. تحب تشوفه شغال بنفسك؟ <a class="link" href="#/login">ادخل الديمو</a> أو ابعتلي على واتساب وأنا أعملك عرض مباشر.</p>
      </section>

      <section class="lp-faq">
        <h2 style="text-align:center">أسئلة شائعة</h2>
        <details><summary>الدفع إزاي؟</summary><p>التركيب بيتدفع مرة واحدة عند التسليم، والاشتراك الشهري بيتدفع أول كل شهر. الاشتراك السنوي بيحسب السنة بعشر شهور. الدفع كاش أو تحويل على رقم المحفظة، والفاتورة بتتسلم مع كل دفعة.</p></details>
        <details><summary>أقدر ألغي؟ وهل فيه تعهد؟</summary><p>مفيش تعهد سنوي إجباري. تقدر توقف الاشتراك في أي وقت قبل بداية الشهر الجاي، والنظام بيفضل شغال لآخر شهر مدفوع. التركيب مش بيرجع لأنه شغل اتعمل على أرضك.</p></details>
        <details><summary>بياناتي ملك مين؟ ولو سبت النظام أعمل إيه؟</summary><p>البيانات ملكك بالكامل. في أي وقت تطلب تصدير كامل (منتجات، عملاء، فواتير، مخزون) في ملف Excel أو نسخة احتياطية JSON، وتاخدها على فلاشة أو جوجل درايف. لو قررت تسيب النظام بنسلّمك نسخة كاملة ونقفل الحساب بعد تأكيدك.</p></details>
        <details><summary>محتاج نت شغال طول الوقت؟</summary><p>لا. البيع بيكمل لو النت قطع ويتحفظ على الجهاز، وأول ما النت يرجع بيتزامن لوحده. أول تحميل للنظام بس محتاج نت.</p></details>
        <details><summary>تتبّع الصلاحية داخل في أنهي خطة؟</summary><p>تتبّع صلاحية المنتجات (تنبيه قبل الانتهاء ومنع بيع المنتهي) موجود في كل الخطط، الأساسية قبل غيرها، من غير أي مقابل زيادة.</p></details>
        <details><summary>الكاشير يقدر يعمل خصم من غير علمي؟</summary><p>فيه حد خصم بتحدده إنت في الإعدادات. أي خصم فوقه محتاج اعتماد مدير ببياناته، والخادم نفسه بيرفض أي فاتورة فوق الحد من غير اعتماد مدير نشط في نفس المتجر — مش مجرد تحذير على الشاشة. وكل اعتماد بيتسجل في الفاتورة وفي سجل التغييرات (مين اعتمد وإمتى).</p></details>
        <details><summary>بيشتغل على الموبايل؟</summary><p>أيوه. النظام بيشتغل من متصفح الموبايل والتابلت والكمبيوتر بنفس الحساب، والبيانات بتظهر على كل الأجهزة في نفس اللحظة.</p></details>
        <details><summary>مين اللي عمل النظام؟</summary><p>أحمد علي مسعد الحديدي، مطوّر واجهات (Angular) وخبرة سنة في التيار الخفيف والأنظمة. شوف شغلي على <a class="link" href="https://resume-of-ahmed-al-hadidi.vercel.app" target="_blank" rel="noopener">البورتفوليو</a> و<a class="link" href="https://github.com/Ahmed-Elhadidy20" target="_blank" rel="noopener">جيت هاب</a>.</p></details>
      </section>

      <section class="lp-plans">
        <h2>مين اللي عمل النظام</h2>
        <div class="lp-about">
          <div class="lp-card">
            <div class="bold">أحمد علي مسعد الحديدي</div>
            <div class="muted small">مطوّر واجهات Angular، وخبرة عملية في التيار الخفيف وتركيب الأنظمة. عمل النظام ده من الصفر لمحلات بلقاس والمنصورة.</div>
          </div>
          <div class="lp-card">
            <div class="bold">شهادات</div>
            <div class="muted small">ليسانس التاريخ والحضارة، كلية اللغة العربية بالمنصورة، جامعة الأزهر 2022 · ومنحة تطوير ويب من University of London.</div>
          </div>
          <div class="lp-card">
            <div class="bold">شوف شغلي</div>
            <div class="muted small">
              <a class="link" href="https://resume-of-ahmed-al-hadidi.vercel.app" target="_blank" rel="noopener">البورتفوليو</a> ·
              <a class="link" href="https://github.com/Ahmed-Elhadidy20" target="_blank" rel="noopener">جيت هاب</a> ·
              <a class="link" href="https://youtube.com/@FutureLabCCTV" target="_blank" rel="noopener">يوتيوب</a>
            </div>
          </div>
        </div>
      </section>

      <a class="lp-wa-float" [href]="waGeneral" target="_blank" rel="noopener" aria-label="تواصل على واتساب">واتساب</a>

      <section class="lp-contact">
        <h2>تواصل معنا</h2>
        <div class="lp-card">
          <div class="kv-line"><span class="muted">الهاتف</span><b><a class="ltr" [href]="'tel:' + phone()">{{ phone() }}</a></b></div>
          <div class="kv-line"><span class="muted">واتساب</span><b><a class="ltr" [href]="waGeneral" target="_blank" rel="noopener">{{ phone() }}</a></b></div>
          <div class="kv-line"><span class="muted">العنوان</span><b>{{ address() || '—' }}</b></div>
        </div>
      </section>

      <footer class="lp-foot muted small">© {{ year }} {{ title }} — كل الحقوق محفوظة.</footer>
    </div>
  `,
  styles: [`
    .lp { max-width: 1040px; margin-inline: auto; padding: 18px 16px 40px; }
    .lp-top { position: sticky; top: 0; z-index: 40; backdrop-filter: blur(8px); background: rgba(255,255,255,.92); border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; }
    .lp-wa-float { position: fixed; inset-inline-start: 16px; bottom: 18px; z-index: 60; display: inline-flex; align-items: center; gap: 8px;
      background: #25d366; color: #fff; padding: 12px 16px; border-radius: 999px; font-weight: 700; box-shadow: 0 8px 22px rgba(0,0,0,.22); text-decoration: none; }
    .lp-wa-float:hover { filter: brightness(1.05); }
    .lp-shots { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin: 18px 0; }
    .lp-shots img { width: 100%; border-radius: 14px; border: 1px solid var(--border); display: block; }
    .lp-faq { max-width: 820px; margin: 26px auto; }
    .lp-faq details { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; margin-bottom: 8px; }
    .lp-faq summary { cursor: pointer; font-weight: 700; }
    .lp-faq p { margin: 8px 0 0; color: var(--muted); line-height: 1.8; }
    .lp-about { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .lp-top-old { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0 18px; }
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
    .lp-plan-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 14px; text-align: start; align-items: stretch; }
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
    @media (max-width: 900px) { .lp-plan-grid { grid-template-columns: 1fr; } }
    @media (max-width: 640px) { .lp-hero h1 { font-size: 23px; } }
  `],
})
export class Landing {
  private meta = inject(Meta);
  protected title = APP_TITLE; protected icon = APP_ICON; protected icoClass = icoClass;
  protected year = new Date().getFullYear();
  /** رقم التواصل المعروض على صفحة البيع (مختلف عن رقم المتجر اللي في الفواتير). */
  protected phone = computed(() => String(this.meta.get('landingPhone') ?? '01000412617'));
  protected waGeneral = 'https://wa.me/201000412617?text=%D8%A3%D9%87%D9%84%D9%8B%D8%A7%20%D8%A3%D8%AD%D9%85%D8%AF%D8%8C%20%D8%B9%D8%A7%D9%8A%D8%B2%20%D8%A3%D8%B9%D8%B1%D9%81%20%D8%AA%D9%81%D8%A7%D8%B5%D9%8A%D9%84%20%D9%86%D8%B8%D8%A7%D9%85%20%D8%A7%D9%84%D9%83%D8%A7%D8%B4%D9%8A%D8%B1%20%D9%88%D8%A7%D9%84%D9%85%D8%AE%D8%B2%D9%88%D9%86%20%D9%88%D8%A3%D8%AC%D8%B1%D9%91%D8%A8%20%D8%A7%D9%84%D8%AF%D9%8A%D9%85%D9%88.';
  /** عنوان صفحة البيع — منفصل عن عنوان المتجر اللي بيطبع على الفواتير. */
  protected address = computed(() => String(this.meta.get('landingAddress') ?? 'بلقاس، الدقهلية'));

  protected features = [
    { i: '🛒', t: 'كاشير سريع', d: 'مسح باركود أو بحث بالاسم، خصم بالنسبة أو المبلغ، وتعليق فاتورة واستكمالها.' },
    { i: '📦', t: 'مخزون دقيق', d: 'المخزون بيتخصم مع كل بيع، حد تنبيه لكل صنف، وصلاحية للبضاعة اللي بتخلص بسرعة.' },
    { i: '👥', t: 'آجل العملاء', d: 'حد ائتماني لكل عميل، متابعة المديونيات والتحصيل، وتنبيه لو عدّى الحد.' },
    { i: '💵', t: 'ورديات وخزينة', d: 'فتح وإغلاق وردية، نقدية متوقعة، وفرق الدرج بيتحسب لوحده.' },
    { i: '📈', t: 'تقارير وإغلاق', d: 'أرباح وأصناف راكدة وساعات ذروة، وتقرير إغلاق يومي جاهز للطباعة أو الواتساب.' },
    { i: '🔐', t: 'صلاحيات وسجل', d: 'كل مستخدم بصلاحيات محددة، وسجل تغييرات لكل عملية في النظام.' },
  ];
  protected plans = computed<Plan[]>(() => [
    {
      name: 'أساسي', price: '200 ج.م', install: 'تركيب 2500 ج.م مرة واحدة', per: ' / شهرياً', cta: 'اطلب الخطة', wa: WA_BASIC,
      items: [
        'جهاز واحد',
        'بيع وباركود ومخزون وفواتير ومرتجعات وورديات',
        'إيصال حراري 80 مم',
        'تتبّع الصلاحية ومنع بيع المنتهي',
        'تقارير أساسية',
        'تدريب بسيط على التليفون ودعم عادي',
      ],
    },
    {
      name: 'متوسط', price: '350 ج.م', install: 'تركيب 3500 ج.م مرة واحدة', per: ' / شهرياً', cta: 'اطلب الخطة', wa: WA_MID,
      items: [
        'كل اللي في الأساسي + جهازين',
        'موردين ومشتريات',
        'عملاء وآجل ودفع مقسّم',
        'صلاحيات مستخدمين وسجل تدقيق',
        'نسخ احتياطي يومي',
      ],
    },
    {
      name: 'كامل', price: '550 ج.م', install: 'تركيب 5000 ج.م مرة واحدة', per: ' / شهرياً', cta: 'اطلب الخطة', wa: WA_FULL,
      items: [
        'كل اللي في المتوسط',
        'فروع ومخازن متعددة وجرد',
        'تقارير متقدمة وتصدير Excel و PDF',
        'تركيب على أجهزة المحل وتدريب حضوري',
        'دعم أولوية',
      ],
    },
  ]);
  protected trialNote = 'تجربة 14 يوم قبل الاشتراك — والاشتراك السنوي بيحسب السنة بعشر شهور.';
  protected extras = [
    { t: 'جهاز إضافي', p: '500 ج.م / سنة' },
    { t: 'فرع إضافي', p: '+2000 ج.م / سنة' },
  ];
}
