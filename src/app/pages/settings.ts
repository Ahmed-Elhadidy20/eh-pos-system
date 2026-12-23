import { Component, computed, inject, signal } from '@angular/core';
import { Data } from '../data';
import { Meta } from '../core/meta-store';
import { num } from '../core/fmt';
import { printThermal } from '../receipt';
import { Auth } from '../core/auth';
import { AppForm, Ui, type Field } from '../core/ui';
import { shrinkImage } from '../core/img';
import { backupFileName, cfgSignal, refreshState, daysSinceLast, downloadCopy, folderPermission, forgetFolder, listCopies, loadCfg, pickFolder, runDeviceBackup, saveCfg, stateSignal, supportsFolder, type BackupSource, type LocalCopy } from '../core/device-backup';

import { backupAll, backupCounts, closeRestoreWindow, downloadText, openRestoreWindow, RESTORE_WINDOW_MINUTES, restoreAll, stampName, type BackupFile } from '../core/export';
import { audit, whoami } from '../core/store';
import { setupStore } from '../core/isolation';
import { Trial } from '../core/trial';
import { isDemoSession } from '../core/demo';
import { downloadSnapshot, lastAutoBackupAt, listSnapshots, runAutoBackup, type SnapshotMeta } from '../core/autobackup';

@Component({
  selector: 'app-settings',
  imports: [AppForm],
  template: `
    <div class="card" style="max-width:720px">
      <h3><i class="ic ic-settings"></i> إعدادات المتجر</h3>
      <app-form [fields]="fields" [value]="meta.settings()" [cancelable]="false" [busy]="busy()" (save)="save($event)" />
    </div>

    @if (admin) {
      <div class="card" style="max-width:720px;margin-top:16px">
        <h3><i class="ic ic-clock"></i> حساب التجربة</h3>
        @if (trial.isTrial()) {
          <p>الحساب ده حساب تجربة. فاضل <b>{{ trial.daysLeft() }} يوم</b> من أصل {{ trial.days }}، وبعد آخر يوم شاشات النظام بتتقفل لحد ما يتم التكميل — والبيانات بتفضل زي ما هي.</p>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn primary" (click)="startTrial()">تجديد التجربة {{ trial.days }} يوم</button>
            <button class="btn danger" (click)="endTrial()">إنهاء التجربة (حساب مدفوع)</button>
          </div>
        } @else {
          <p class="muted">الحساب ده مش حساب تجربة، فمفيش أي قفل عليه. التجربة بتبدأ لوحدها من أول دخول للعميل، وتقدر تبدأها يدوي من هنا كمان.</p>
          <button class="btn primary" (click)="startTrial()">ابدأ تجربة {{ trial.days }} يوم</button>
        }
      </div>
    }


    <div class="card" style="max-width:720px;margin-top:16px">
      <h3><i class="ic ic-printer"></i> الطباعة الحرارية</h3>
      <p class="muted">شغّل وكيل الطباعة على جهاز الكاشير (tools/print-agent.py) وسيبه شغال، وبعدها اضغط تجربة.</p>
      <button class="btn" [disabled]="testing()" (click)="testThermal()">تجربة الطباعة</button>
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
      <h3><i class="ic ic-download"></i> نسخة تلقائية على جهازك</h3>
      <p class="muted small">
        نسخة إضافية على الجهاز نفسه: في فولدر التنزيلات، أو في فولدر/هارد خارجي تختاره مرة واحدة والنظام يكتب عليه لوحده.
        البيانات الأصلية بتفضل في السحابة زي ما هي.
      </p>
      <label class="row" style="gap:8px;align-items:center;margin-bottom:10px">
        <input type="checkbox" [checked]="devCfg().enabled" (change)="devEnable($event)" />
        <span><b>تشغيل النسخ التلقائي على الجهاز</b></span>
      </label>
      <div class="row" style="gap:14px;flex-wrap:wrap;margin-bottom:10px">
        <label class="row" style="gap:6px;align-items:center"><input type="radio" name="devmode" [checked]="devCfg().mode === 'downloads'" (change)="devMode('downloads')" /><span>فولدر التنزيلات</span></label>
        <label class="row" style="gap:6px;align-items:center"><input type="radio" name="devmode" [checked]="devCfg().mode === 'folder'" (change)="devMode('folder')" /><span>فولدر/هارد أختاره</span></label>
        <button class="btn sm" (click)="chooseFolder()">اختيار فولدر</button>
        @if (devCfg().mode === 'folder' && devState().folderName) { <button class="btn sm danger" (click)="forgetDevFolder()">إلغاء الفولدر</button> }
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <span class="chip">الفولدر: {{ devState().folderName || 'مافيش' }}</span>
        <span class="chip">{{ devPermLabel() }}</span>
        @if (!devFolderSupported) { <span class="chip">المتصفح ده مش بيدعم الفولدر</span> }
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px;align-items:center">
        <span>كل</span>
        <input class="input" type="number" min="1" max="30" style="max-width:90px" [value]="devCfg().every" (change)="devEvery($event)" />
        <div class="seg" role="group" aria-label="وحدة المدة">
          <button type="button" class="seg-btn" [class.on]="devCfg().unit === 'hours'" (click)="devUnit('hours')">ساعة</button>
          <button type="button" class="seg-btn" [class.on]="devCfg().unit === 'days'" (click)="devUnit('days')">يوم</button>
        </div>
        <span>· نحتفظ بآخر</span>
        <input class="input" type="number" min="1" max="60" style="max-width:90px" [value]="devCfg().keep" (change)="devKeep($event)" />
        <span>نسخة</span>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button class="btn" [disabled]="devBusy()" (click)="backupDeviceNow()">{{ devBusy() ? 'جارٍ…' : 'نسخة على الجهاز الآن' }}</button>
        @if (devCopies().length) { <button class="btn sm" (click)="downloadLocalDevCopy()">تنزيل أحدث نسخة محلية</button> }
      </div>
      @if (devLastLabel()) {
        <div class="hint-box small">
          آخر نسخة على الجهاز: {{ devLastLabel() }} — {{ devState().lastFile }} ({{ devSize() }}) — {{ devState().lastWhere === 'folder' ? 'على الفولدر' : 'في التنزيلات' }}
        </div>
      } @else {
        <div class="warn-box small">مافيش نسخة على الجهاز لسه — شغّل النسخ التلقائي أو اضغط «نسخة على الجهاز الآن».</div>
      }
      @if (devStale()) { <div class="warn-box small" style="margin-top:8px">آخر نسخة على الجهاز بقالها {{ devDays() }} يوم — خُد نسخة النهاردة.</div> }
      @if (devState().failReason) { <div class="warn-box small" style="margin-top:8px">آخر محاولة: {{ devState().failReason }} — النسخة اتنزلت في التنزيلات وفضلت محفوظة في المخزن المحلي، مفيش نسخة ضاعت.</div> }
      <p class="muted small" style="margin-top:10px">
        النسخ القديمة بتتشال تلقائي من الفولدر فوق العدد اللي تحدده. فولدر التنزيلات المتصفح مش بيسمح للنظام يمسح منه ملفات، فبتنزل كل مرة من غير مسح.
      </p>
    </div>

    <div class="card" style="max-width:720px;margin-top:16px">
      <h3><i class="ic ic-download"></i> نسخ احتياطي واسترجاع</h3>
      <p class="muted small">
        كل البيانات محفوظة في قاعدة بيانات سحابية (Firebase Firestore — Google) وليست على جهاز الكاشير.
        النسخة الاحتياطية ملف JSON واحد فيه كل السجلات، ينفع يتحفظ على فلاشة أو جوجل درايف.
      </p>
      @if (lastBackup()) { <div class="hint-box small" style="margin-bottom:8px">آخر نسخة احتياطية متنزلة: {{ lastBackup() }}</div> }
      @else if (!snaps().length) { <div class="warn-box small" style="margin-bottom:8px">مافيش نسخة احتياطية متاخدة من الجهاز ده لسه — خُد نسخة النهارده.</div> }
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <span class="chip">آخر نسخة تلقائية: {{ autoAt() || 'لسه' }}</span>
        <span class="chip">{{ num(snaps().length) }} نسخة محفوظة على الجهاز</span>
        <button class="btn sm" [disabled]="autoBusy()" (click)="backupNow()">{{ autoBusy() ? 'جارٍ…' : 'نسخة تلقائية الآن' }}</button>
        @if (snaps().length) { <button class="btn sm" (click)="downloadAuto(snaps()[0].day)">تنزيل آخر نسخة تلقائية</button> }
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn" [disabled]="busy()" (click)="setupIsolation()"><i class="ic ic-lock"></i> تجهيز عزل المتجر</button>
        <span class="muted small">بينشئ خريطة أعضاء المتجر ويحط رقم المتجر على كل السجلات القديمة.</span>
      </div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn primary" [disabled]="busy()" (click)="backup()"><i class="ic ic-download"></i> تنزيل نسخة احتياطية</button>
        <label class="btn" style="cursor:pointer" [class.disabled]="busy()">استرجاع من ملف<input type="file" accept="application/json,.json" style="display:none" (change)="pickRestore($event)" /></label>
      </div>
      @if (prog(); as p) { <div class="hint-box" style="margin-top:10px">{{ p.name }} — {{ p.done }} من {{ p.total }}</div> }
      <p class="muted small" style="margin-top:10px">
        الاسترجاع بيكتب سجلات الملف فوق السجلات اللي بنفس الرقم، ومش بيمسح أي بيانات تانية.
      </p>
    </div>

    <div class="card" style="max-width:720px;margin-top:16px">
      <h3><i class="ic ic-info"></i> بياناتي فين وبتشتغل إزاي</h3>
      <ul class="muted small" style="line-height:1.9;padding-inline-start:18px;margin:0">
        <li><b>مكان البيانات:</b> سحابة Google (Firebase) — مش على جهاز الكاشير، فلو الجهاز اتكسر البيانات بتفضل موجودة.</li>
        <li><b>المزامنة:</b> كل الأجهزة اللي داخلة بنفس الحساب بتشوف نفس البيانات لحظياً، وأي بيعة على الكاشير بتظهر عند المدير في نفس اللحظة.</li>
        <li><b>من غير نت:</b> الشاشات اللي اتفتحت بتفضل تعرض آخر بيانات محمّلة، والبيع بيكمل ويتحفظ على الجهاز ويتزامن لوحده أول ما النت يرجع. أول تحميل للنظام محتاج نت.</li>
        <li><b>النسخ الاحتياطي:</b> من الكارت اللي فوق — ينصح بنسخة كل يوم بعد قفل الوردية.</li>
      </ul>
    </div>
  `,
})
export class Settings {
  protected meta = inject(Meta);
  private ui = inject(Ui);
  private data = inject(Data);
  private auth = inject(Auth);
  protected busy = signal(false);
  protected demo = isDemoSession();
  protected trial = inject(Trial);
  protected admin = inject(Auth).isAdmin;
  protected num = num;
  protected autoAt = signal(lastAutoBackupAt() ? new Date(lastAutoBackupAt()).toLocaleString('ar-EG') : '');
  protected snaps = signal<SnapshotMeta[]>([]);
  protected autoBusy = signal(false);
  constructor() { void this.refreshSnaps(); void this.refreshDev(); }
  private async refreshSnaps() { try { this.snaps.set(await listSnapshots()); } catch { this.snaps.set([]); } }
  async backupNow() {
    this.autoBusy.set(true);
    try {
      const s = await runAutoBackup(true);
      this.autoAt.set(new Date(s.at).toLocaleString('ar-EG'));
      await this.refreshSnaps();
      this.ui.toast(`تم إنشاء نسخة احتياطية (${s.rows} سجل)`);
    } catch (e) { this.ui.error(e); }
    this.autoBusy.set(false);
  }
  async downloadAuto(day: string) {
    if (!(await downloadSnapshot(day))) return this.ui.toast('النسخة مش موجودة', 'err');
    this.ui.toast('تم تنزيل النسخة');
  }
  protected lastBackup = signal<string>((() => { const v = localStorage.getItem('possys.lastBackup'); return v ? new Date(v).toLocaleString('ar-EG') : ''; })());
  protected prog = signal<{ done: number; total: number; name: string } | null>(null);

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

  // ── النسخ التلقائي على جهاز العميل ──
  protected devCfg = cfgSignal;
  protected devState = stateSignal;
  protected devPerm = signal<'granted' | 'prompt' | 'denied' | 'none'>('none');
  protected devBusy = signal(false);
  protected devCopies = signal<LocalCopy[]>([]);
  protected devFolderSupported = supportsFolder();
  protected devLastLabel = computed(() => { const s = this.devState(); return s.lastAt ? new Date(s.lastAt).toLocaleString('ar-EG') : ''; });
  protected devDays = computed(() => { const d = daysSinceLast(this.devState()); return d === null ? null : Math.floor(d); });
  protected devStale = computed(() => { const d = this.devDays(); return d !== null && d >= 7; });
  protected devPermLabel = computed(() => { const p = this.devPerm(); return p === 'granted' ? 'الإذن شغال' : p === 'prompt' ? 'محتاج إذن جديد' : p === 'denied' ? 'الإذن مرفوض' : 'مافيش فولدر متسجل'; });
  protected devSize = computed(() => { const b = this.devState().lastBytes; return b ? Math.max(1, Math.round(b / 1024)) + ' ك.ب' : ''; });
  private async refreshDev() {
    refreshState();
    try { this.devPerm.set(await folderPermission()); } catch { this.devPerm.set('none'); }
    this.devCopies.set(await listCopies());
  }
  private async devSrc(): Promise<BackupSource> {
    const f = await backupAll();
    return { json: JSON.stringify(f), rows: Object.values(f.collections).reduce((n, c) => n + c.length, 0) };
  }
  protected devEnable(e: Event) { const c = loadCfg(); c.enabled = (e.target as HTMLInputElement).checked; saveCfg(c); }
  protected devMode(m: 'downloads' | 'folder') { const c = loadCfg(); c.mode = m; saveCfg(c); }
  protected devEvery(e: Event) { const c = loadCfg(); c.every = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); saveCfg(c); }
  protected devUnit(u: 'hours' | 'days') { const c = loadCfg(); c.unit = u; saveCfg(c); }
  protected devKeep(e: Event) { const c = loadCfg(); c.keep = Math.max(1, Number((e.target as HTMLInputElement).value) || 7); saveCfg(c); }
  async chooseFolder() {
    try { const n = await pickFolder(); await this.refreshDev(); this.ui.toast(`تم اختيار الفولدر: ${n}`); }
    catch (e) { this.ui.error(e); }
  }
  async forgetDevFolder() {
    await forgetFolder();
    const c = loadCfg(); c.mode = 'downloads'; saveCfg(c);
    await this.refreshDev();
    this.ui.toast('تم إلغاء الفولدر — النسخ هتنزل في التنزيلات');
  }
  async backupDeviceNow() {
    this.devBusy.set(true);
    try {
      const r = await runDeviceBackup(() => this.devSrc(), true);
      await this.refreshDev();
      if (r && r.where === 'folder') this.ui.toast(`تم حفظ النسخة على الفولدر: ${r.file}`);
      else if (r?.error) this.ui.error(`${r.error} (${r.file})`);
      else this.ui.toast(`تم تنزيل النسخة: ${r?.file ?? ''}`);
    } catch (e) { this.ui.error(e); }
    this.devBusy.set(false);
  }
  async downloadLocalDevCopy() {
    const c = this.devCopies()[0];
    if (!c) return this.ui.toast('مافيش نسخة محلية', 'err');
    if (await downloadCopy(c.key)) this.ui.toast('تم تنزيل النسخة');
    else this.ui.error('تعذر تنزيل النسخة المحلية');
  }

  /** المدير بيبدأ أو يجدّد التجربة من هنا: ١٤ يوم من النهاردة. */
  async startTrial() {
    const msg = this.trial.isTrial()
      ? `تجديد التجربة بيبدأ ${this.trial.days} يوم من النهاردة. تكمل؟`
      : `هيبدأ حساب تجربة ${this.trial.days} يوم من النهاردة. تكمل؟`;
    if (!(await this.ui.confirm(msg, 'تجربة', true))) return;
    try { await this.trial.start(); this.ui.toast('التجربة شغالة — الحساب اتظبط'); }
    catch (e) { this.ui.error(e); }
  }
  /** إنهاء التجربة: الحساب بيكمل مدفوع من غير أي قفل. */
  async endTrial() {
    if (!(await this.ui.confirm('إنهاء التجربة بيحوّل الحساب لحساب مدفوع بدون أي قفل. تكمل؟', 'إنهاء التجربة', true))) return;
    try { await this.trial.end(); this.ui.toast('التجربة اتلغت — الحساب مدفوع'); }
    catch (e) { this.ui.error(e); }
  }

  protected fields: Field[] = [
    { key: 'storeName', label: 'اسم المتجر (يظهر في الإيصال)', required: true, full: true },
    { key: 'phone', label: 'هاتف المتجر', type: 'tel' },
    { key: 'address', label: 'العنوان' },
    { key: 'taxRate', label: 'نسبة الضريبة ٪ (0 = بدون)', type: 'number', min: 0, max: 100, required: true },
    { key: 'defaultMinStock', label: 'حد تنبيه المخزون الافتراضي', type: 'number', min: 0, required: true },
    { key: 'maxDiscountPercent', label: 'حد الخصم بدون اعتماد مدير ٪', type: 'number', min: 0, max: 100, full: true,
      hint: 'أي خصم أكبر من النسبة دي بيحتاج اعتماد مدير. الخادم (قواعد Firestore) بيرفض أي فاتورة فوق الحد من غير اعتماد مدير نشط في نفس المتجر — يعني الحماية مش في الشاشة بس.' },
    { key: 'receiptFooter', label: 'نص أسفل الإيصال', full: true },
    { key: 'allowNegativeStock', label: 'السماح بالبيع مع رصيد صفر أو سالب', type: 'checkbox', full: true },
    { key: 'printAgentUrl', label: 'عنوان وكيل الطباعة الحرارية (على جهاز الكاشير)', full: true },
    { key: 'thermalAutoPrint', label: 'طباعة حرارية تلقائية بعد كل بيعة', type: 'checkbox', full: true },
  ];

  protected testing = signal(false);
  async testThermal() {
    this.testing.set(true);
    try {
      await printThermal({ header: String(this.meta.settings()['storeName'] ?? ''), text: 'اختبار الطباعة الحرارية\n' + new Date().toLocaleString('ar-EG'), cut: true }, String(this.meta.settings()['printAgentUrl'] ?? ''));
      this.ui.toast('تم إرسال صفحة اختبار للطابعة');
    } catch (e) { this.ui.error(e); }
    this.testing.set(false);
  }
  async save(v: Record<string, any>) {
    this.busy.set(true);
    try { await this.meta.save(v); this.ui.toast('تم حفظ الإعدادات'); } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }

  /** نسخة احتياطية كاملة: ملف JSON فيه كل مجموعات النظام. */
  async backup() {
    this.busy.set(true);
    try {
      const f = await backupAll((done, total, name) => this.prog.set({ done, total, name }));
      downloadText(stampName('pos-backup', 'json'), JSON.stringify(f));
      localStorage.setItem('possys.lastBackup', new Date().toISOString());
      this.lastBackup.set(new Date().toLocaleString('ar-EG'));
      const rows = backupCounts(f).reduce((n, c) => n + c.count, 0);
      this.ui.toast(`تم تنزيل نسخة احتياطية فيها ${rows} سجل`);
    } catch (e) { this.ui.error(e); }
    this.prog.set(null);
    this.busy.set(false);
  }

  pickRestore(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { void this.restore(String(r.result ?? '')); };
    r.onerror = () => this.ui.error('تعذر قراءة الملف');
    r.readAsText(f);
  }

  /** تجهيز عزل المتجر: خريطة الأعضاء + رقم المتجر على كل السجلات (بيتطلب صلاحية المدير). */
  async setupIsolation() {
    const ok = await this.ui.confirm('تجهيز عزل بيانات المتجر؟ العمليات هتتربط بالمتجر ده، وأي حساب مش في خريطة الأعضاء مش هيشوفها.', 'تجهيز', false);
    if (!ok) return;
    this.busy.set(true);
    try {
      const store = (this.auth.profile() as unknown as Record<string, unknown> | null)?.['storeName'];
      const res = await setupStore(String(store ?? 'المتجر'), whoami.id, whoami.name);
      const total = Object.values(res.stamped).reduce((n, c) => n + c, 0);
      const msg = `تم تجهيز العزل: ${num(total)} سجل اتختم بالمتجر ${res.storeId}` + (res.storeDoc ? '' : ' — مستند المتجر محتاج القواعد الجديدة') + (res.failed.length ? ` — ${res.failed.length} مجموعة القواعد منعتها: ${res.failed.join('، ')}` : '');
      res.failed.length ? this.ui.error(msg) : this.ui.toast(msg);
      audit('تجهيز عزل المتجر', 'store', res.storeId, { stamped: total, failed: res.failed });
    } catch (e) { this.ui.error(e); }
    this.busy.set(false);
  }

  private async restore(text: string) {
    let f: BackupFile;
    try { f = JSON.parse(text) as BackupFile; } catch { return this.ui.error('الملف ليس JSON صالح'); }
    const counts = backupCounts(f);
    const rows = counts.reduce((n, c) => n + c.count, 0);
    if (!rows) return this.ui.error('الملف فاضي — مفيش سجلات لاسترجاعها');
    const ok = await this.ui.confirm(`استرجاع ${rows} سجل من نسخة بتاريخ ${String(f.at ?? '').slice(0, 16).replace('T', ' ')}؟ السجلات اللي بنفس الرقم هتتكتب فوقها، ومفيش حاجة تانية هتتمسح.`, 'استرجاع', true);
    if (!ok) return;
    this.busy.set(true);
    let win = false;
    try {
      // نافذة استرجاع مؤقتة للمدير: القواعد بتسمح فيها بتعديل المجموعات المقفولة (سجلات مالية).
      try { await openRestoreWindow({ id: whoami.id, name: whoami.name }); win = true; } catch { win = false; }
      const res = await restoreAll(f, (done, total, name) => this.prog.set({ done, total, name }));
      audit('استعادة نسخة احتياطية', 'backup', String(f.at ?? ''), {
        rows: res.written, collections: res.collections, failed: res.failed.map((x) => x.name),
        window: win ? RESTORE_WINDOW_MINUTES + ' دقيقة' : 'بدون نافذة',
      });
      if (res.failed.length) {
        const names = res.failed.map((x) => x.name).join('، ');
        this.ui.error(`تم استرجاع ${num(res.written)} سجل، لكن ${num(res.failed.length)} مجموعة القواعد منعتها: ${names}`);
      } else {
        this.ui.toast(`تم استرجاع ${res.written} سجل في ${res.collections} مجموعة`);
      }
    } catch (err) { this.ui.error(err); }
    finally { if (win) await closeRestoreWindow(); }
    this.prog.set(null);
    this.busy.set(false);
  }
}
