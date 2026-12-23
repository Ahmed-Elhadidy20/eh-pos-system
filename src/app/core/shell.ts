import { Component, inject, signal, computed } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterLink, RouterLinkActive, RouterOutlet, type CanActivateFn } from '@angular/router';
import { filter } from 'rxjs';
import { Auth, authMessage } from './auth';
import { dataErrors, pendingWrites } from './store';
import { AppForm, Modal, Ui, UiHost, type Field } from './ui';
import { APP_ICON, APP_TITLE, NAV, ROLE_LABELS } from '../meta';
import { Landing } from '../pages/landing';
import { Welcome } from '../pages/welcome';
import { TrialGate } from '../pages/trial-gate';
import { Trial } from './trial';
import { clearDemoSession, isDemoSession } from './demo';
import { waLink } from './flags';
import { maybeAutoBackup } from './autobackup';
import { startDeviceBackupTimer } from './device-backup';
import { backupAll } from './export';
import { icoClass } from './icons';

/** Route guard: requires the permission in route data (`data: { perm: 'patients.view' }`). */
export const permGuard: CanActivateFn = async (route) => {
  const auth = inject(Auth), router = inject(Router);
  await auth.whenReady();
  if (auth.state() !== 'in') return true;
  const p = route.data['perm'] as string | undefined;
  return auth.can(p) ? true : router.parseUrl('/');
};
/** Sends '/' to the first page the user is allowed to open. */
export const homeGuard: CanActivateFn = async () => {
  const auth = inject(Auth), router = inject(Router);
  await auth.whenReady();
  const first = NAV.find((n) => auth.can(n.perm));
  return router.parseUrl(first ? first.path : '/denied');
};

@Component({
  selector: 'app-login',
  imports: [AppForm],
  template: `
    <div class="login-wrap">
      <div class="login-card">
        <div class="login-logo"><i [class]="icoClass(icon)"></i></div>
        <h1>{{ title }}</h1>
        @if (auth.state() === 'noprofile') { <p class="notice warn">هذا الحساب لا يملك صلاحية دخول للنظام. اطلب من المدير إضافتك كمستخدم.</p> }
        @if (auth.state() === 'inactive') { <p class="notice warn">تم إيقاف هذا الحساب. تواصل مع المدير.</p> }
        @if (auth.expired()) { <p class="notice warn">انتهت الجلسة تلقائياً بعد فترة عدم نشاط. سجّل الدخول مرة أخرى.</p> }
        @if (auth.state() === 'noprofile' || auth.state() === 'inactive') {
          <button class="btn block" (click)="auth.logout()">تسجيل الخروج</button>
        } @else if (mode() === 'login') {
          <app-form [fields]="fields" submitLabel="دخول" [cancelable]="false" [busy]="busy()" (save)="login($event)" />
          <button class="link" (click)="mode.set('reset')">نسيت كلمة المرور؟</button>
          <a class="link" href="#/welcome" style="display:block;margin-top:6px">تعرّف على النظام والأسعار</a>
        } @else {
          <p class="muted small" style="margin-bottom:10px">سنرسل رابط إعادة تعيين كلمة المرور إلى بريدك.</p>
          <app-form [fields]="[fields[0]]" submitLabel="إرسال الرابط" [cancelable]="false" [busy]="busy()" (save)="reset($event)" />
          <button class="link" (click)="mode.set('login')">العودة لتسجيل الدخول</button>
        }
        @if (mode() === 'login') {
          <div class="demo-login">
            <div class="small muted">الديمو بيفتح النظام كامل ببيانات جاهزة وبصلاحية مدير: بيع، مخزون، فواتير، عملاء وورديات — من غير تسجيل. كل حاجة فيه مؤقتة وبتتشال أول ما تقفل الصفحة.</div>
            <a class="btn block" href="#/demo"><i class="ic ic-monitor"></i> جرّب الديمو كامل (من غير حساب)</a>
          </div>
        }
        @if (msg()) { <p class="notice" [class.err]="isErr()">{{ msg() }}</p> }
      </div>
    </div>
  `,
})
export class LoginPage {
  protected auth = inject(Auth);
  private router = inject(Router);
  protected title = APP_TITLE; protected icon = APP_ICON; protected icoClass = icoClass;
  protected mode = signal<'login' | 'reset'>('login');
  protected busy = signal(false);
  protected msg = signal(''); protected isErr = signal(false);
  protected fields: Field[] = [
    { key: 'email', label: 'البريد الإلكتروني أو اسم المستخدم', type: 'text', required: true, full: true },
    { key: 'password', label: 'كلمة المرور', type: 'password', required: true, full: true },
  ];
  async login(v: Record<string, any>) {
    this.busy.set(true); this.msg.set('');
    try { await this.auth.login(v['email'], v['password']); await this.router.navigateByUrl('/'); }
    catch (e) { this.msg.set(authMessage(e)); this.isErr.set(true); }
    this.busy.set(false);
  }
  /** لينك ?demo=1 من كارت المشروع: بيدخل بحساب العرض لوحده من غير كتابة، ويشيل الباراميتر من اللينك. */
  constructor() {
    if (new URLSearchParams(location.search).get('demo') === '1') {
      try { history.replaceState(null, '', location.pathname + location.hash); } catch { /* تجاهل */ }
      void this.demoLogin();
    }
  }
  /** دخول سريع بحساب الزائر (ديمو) — حساب عرض بصلاحيات محدودة ومفيهوش أي بيانات حساسة. */
  async demoLogin() {
    this.busy.set(true); this.msg.set('');
    try { await this.auth.login('demo@ehpos.app', 'Demo2026!'); await this.router.navigateByUrl('/'); }
    catch (e) { this.msg.set(authMessage(e)); this.isErr.set(true); }
    this.busy.set(false);
  }
  async reset(v: Record<string, any>) {
    this.busy.set(true);
    try { await this.auth.reset(v['email']); this.msg.set('تم إرسال رابط إعادة التعيين إذا كان البريد مسجلاً.'); this.isErr.set(false); }
    catch (e) { this.msg.set(authMessage(e)); this.isErr.set(true); }
    this.busy.set(false);
  }
}

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Modal, AppForm, TrialGate],
  template: `
    <div class="shell">
      @if (navigating()) { <div class="nav-progress no-print" aria-hidden="true"></div> }
      <aside class="sidebar no-print" [class.open]="open()">
        <div class="brand"><span class="logo"><i [class]="icoClass(icon)"></i></span> {{ title }}</div>
        @for (l of links(); track l.path) {
          <a class="nav-link" [routerLink]="l.path" routerLinkActive="active" (click)="open.set(false)"><i [class]="icoClass(l.ico)" class="nav-ic"></i> {{ l.label }}</a>
        }
        <div class="spacer"></div>
        <div class="demo-note"><div class="bold">{{ auth.profile()?.name }}</div>{{ roleLabel() }}</div>
      </aside>
      <div class="scrim" [class.show]="open()" (click)="open.set(false)"></div>
      <div class="main">
        @if (demo) {
          <div class="demo-bar no-print">
            <span><b>وضع تجريبي (ديمو)</b> — كل اللي بتعمله هنا مش بيتحفظ، وبيتشال أول ما تقفل الصفحة.</span>
            <a class="db-btn" href="#/welcome">عن النظام</a>
            <button class="db-btn" (click)="exitDemo()">خروج من الديمو</button>
          </div>
        }
        @if (!demo && trial.isTrial()) {
          <div class="trial-bar no-print" [class.over]="trial.expired()">
            @if (trial.expired()) {
              <span><b>التجربة خلصت</b> — بياناتك محفوظة زي ما هي.</span>
            } @else {
              <span><b>تجربة</b> — فاضل {{ trial.daysLeft() }} يوم من أصل {{ trial.days }}.</span>
            }
            <a class="tb-btn" [href]="waContinue" target="_blank" rel="noopener">كمّل على واتساب</a>
          </div>
        }
        @if (!online()) { <div class="offline no-print">لا يوجد اتصال بالإنترنت. التغييرات ستُحفظ عند عودة الاتصال.</div> }
        <header class="topbar no-print">
          <button class="menu-btn" (click)="open.set(true)" aria-label="القائمة"><i class="ic ic-menu"></i></button>
          <h1>{{ pageTitle() }}</h1>
          <span class="sync-chip" [class.warn]="!online()" [class.busy]="pendingWrites() > 0" [title]="syncTitle()">
            @if (errCount() > 0) { تعذر تحميل البيانات — حدّث الصفحة }
            @else if (!online()) { غير متصل } @else if (pendingWrites() > 0) { جارٍ الحفظ… } @else { متزامن }
          </span>
          <button class="btn sm tb-act" (click)="pw.set(true)" title="تغيير كلمة المرور" aria-label="تغيير كلمة المرور"><i class="ic ic-key"></i><span class="lbl">كلمة المرور</span></button>
          <button class="btn sm tb-act out" (click)="auth.logout()" title="تسجيل الخروج" aria-label="تسجيل الخروج"><i class="ic ic-logout"></i><span class="lbl">خروج</span></button>
        </header>
        <main class="page">
          @if (trial.blocked()) { <app-trial-gate /> } @else { <router-outlet /> }
        </main>
      </div>
    </div>
    @if (pw()) {
      <app-modal title="تغيير كلمة المرور" width="440px" (closed)="pw.set(false)">
        <app-form [fields]="pwFields" (save)="changePw($event)" (cancel)="pw.set(false)" />
      </app-modal>
    }
  `,
  styles: [`
    .nav-progress { position: fixed; inset-inline: 0; top: 0; height: 3px; z-index: 200; background: linear-gradient(90deg, var(--brand), #8fd3ff, var(--brand)); background-size: 200% 100%; animation: navbar 1s linear infinite; }
    @keyframes navbar { from { background-position: 0 0; } to { background-position: -200% 0; } }
    .nav-link { cursor: pointer; }
    .sync-chip { font-size: 11px; font-weight: 800; border-radius: 99px; padding: 4px 10px; background: var(--brand-soft); color: var(--brand); white-space: nowrap; }
    .sync-chip.busy { background: var(--warn-soft, #fff4e5); color: var(--warn, #b26a00); }
    .sync-chip.warn { background: var(--danger-soft); color: var(--danger); }
    .demo-bar{position:sticky;top:0;z-index:60;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;background:#241a4d;color:#f0ecff;font-size:12px;padding:7px 12px;line-height:1.6}
    .demo-bar b{color:#fff}
    .db-btn{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.24);color:#fff;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;cursor:pointer;text-decoration:none;font-family:inherit}
    .trial-bar{position:sticky;top:0;z-index:60;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;background:#f4f0ff;color:#3b2596;font-size:12px;padding:6px 12px;border-bottom:1px solid #c9b8ff}
    .trial-bar.over{background:#fee2e2;color:#b91c1c;border-bottom-color:#fca5a5}
    .tb-btn{background:#6b46e5;color:#fff;border-radius:999px;padding:4px 11px;font-size:11.5px;font-weight:700;text-decoration:none}
    .trial-bar.over .tb-btn{background:#b91c1c}
  `],
})
export class Shell {
  protected auth = inject(Auth);
  private ui = inject(Ui);
  protected title = APP_TITLE; protected icon = APP_ICON; protected icoClass = icoClass;
  protected open = signal(false);
  protected navigating = signal(false);
  protected pw = signal(false);
  protected online = signal(navigator.onLine);
  /** وضع الديمو: شريط فوق + خروج بيرجّع للاندينج. */
  protected demo = isDemoSession();
  protected trial = inject(Trial);
  protected waContinue = waLink('مرحبًا أحمد، عايز أكمّل نظام الكاشير والمخزون بعد التجربة.');
  protected exitDemo() { clearDemoSession(); window.location.hash = '#/welcome'; window.location.reload(); }
  protected pageTitle = signal('');
  protected pendingWrites = pendingWrites;
  protected errCount = computed(() => Object.keys(dataErrors()).length);
  protected syncTitle = computed(() => (!this.online() ? 'مفيش إنترنت — التغييرات بتتحفظ على الجهاز وهتتنقل لما النت يرجع' : this.pendingWrites() > 0 ? 'فيه تغييرات بتتحفظ دلوقتي' : 'كل التغييرات محفوظة على السحابة'));
  protected links = computed(() => NAV.filter((n) => this.auth.can(n.perm)));
  protected roleLabel = computed(() => ROLE_LABELS[this.auth.profile()?.role ?? ''] ?? this.auth.profile()?.role ?? '');
  protected pwFields: Field[] = [
    { key: 'cur', label: 'كلمة المرور الحالية', type: 'password', required: true, full: true },
    { key: 'next', label: 'كلمة المرور الجديدة', type: 'password', required: true, minLen: 6, full: true },
    { key: 'again', label: 'تأكيد الكلمة الجديدة', type: 'password', required: true, full: true, validate: () => null },
  ];
  constructor(router: Router) {
    addEventListener('online', () => this.online.set(true));
    addEventListener('offline', () => this.online.set(false));
    const upd = () => {
      this.open.set(false);
      this.pageTitle.set(NAV.find((l) => router.url.startsWith(l.path))?.label ?? '');
      const main = document.querySelector('main.page');
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    };
    // نسخة احتياطية تلقائية مرة واحدة في اليوم (على جهاز المدير بس)
    const started = { done: false };
    const autoBackup = () => {
      if (isDemoSession()) return;
      if (started.done || this.auth.state() !== 'in' || !this.auth.can('settings.edit')) return;
      started.done = true;
      void maybeAutoBackup();
    };
    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(autoBackup);
    // نسخة تلقائية على جهاز العميل (تنزيلات أو فولدر/هارد مختار)
    const devSource = async () => {
      const f = await backupAll();
      return { json: JSON.stringify(f), rows: Object.values(f.collections).reduce((n, c) => n + c.length, 0) };
    };
    const devTimer = () => {
      if (isDemoSession()) return;
      if (this.auth.state() !== 'in' || !this.auth.can('settings.edit')) return;
      startDeviceBackupTimer(devSource);
    };
    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(devTimer);
    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(upd);
    router.events.subscribe((e) => {
      if (e instanceof NavigationStart) this.navigating.set(true);
      else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) this.navigating.set(false);
    });
    upd();
  }
  async changePw(v: Record<string, any>) {
    if (v['next'] !== v['again']) return this.ui.toast('كلمتا المرور غير متطابقتين', 'err');
    try { await this.auth.changeOwnPassword(v['cur'], v['next']); this.pw.set(false); this.ui.toast('تم تغيير كلمة المرور'); }
    catch (e) { this.ui.toast(authMessage(e), 'err'); }
  }
}

@Component({
  selector: 'app-denied',
  template: `<div class="card empty">ليس لديك صلاحية لفتح أي صفحة. تواصل مع المدير لمنحك صلاحيات.</div>`,
})
export class Denied {}

@Component({
  selector: 'app-root',
  imports: [LoginPage, Shell, UiHost, Landing, Welcome, TrialGate],
  template: `
    @switch (auth.state()) {
      @case ('loading') { <div class="splash"><div class="spinner"></div></div> }
      @case ('in') { <app-shell /> }
      @default { @if (welcome()) { <app-welcome /> } @else { <app-login /> } }
    }
    <ui-host />
  `,
})
export class App {
  protected auth = inject(Auth);
  /** صفحة الهبوط بتظهر للي مش مسجّل، من غير ما نطلب منه حساب. */
  protected welcome = signal(typeof location !== 'undefined' && location.hash.startsWith('#/welcome'));
  constructor() {
    addEventListener('hashchange', () => this.welcome.set(location.hash.startsWith('#/welcome')));
  }
}
