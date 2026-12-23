import { AppInfo } from './core/export';
import { enterDemoIfRequested } from './core/demo';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

AppInfo.org = 'نظام نقاط البيع';

// بعد كل نشر تتغير أسماء ملفات الصفحات؛ جهاز يحمل نسخة قديمة يفشل في تحميل الصفحة.
// نعيد التحميل مرة واحدة تلقائياً بدل أن تبدو الصفحة معطلة.
function staleChunkGuard() {
  if (typeof window === 'undefined') return;
  const reload = () => {
    const key = 'chunk-reload';
    const last = Number(sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < 20000) return;
    sessionStorage.setItem(key, String(Date.now()));
    location.reload();
  };
  window.addEventListener('error', (e) => {
    const msg = String((e as any)?.message ?? '');
    if (/Loading chunk|dynamically imported module|Importing a module script failed/i.test(msg)) reload();
  });
  window.addEventListener('unhandledrejection', (e) => {
    const msg = String((e as any)?.reason?.message ?? (e as any)?.reason ?? '');
    if (/Loading chunk|dynamically imported module|Importing a module script failed|Failed to fetch/i.test(msg)) reload();
  });
}
staleChunkGuard();

// لينك الديمو (#/demo) بيتقري قبل أول شاشة، عشان النظام يفتح بجلسة ديمو من غير تسجيل.
enterDemoIfRequested();

/**
 * حارس النسخة: بيقارن اسم ملف التطبيق المحمّل دلوقتي باللي في index.html على السيرفر.
 * لو مختلف، يبقى فيه نشر جديد → نعمل تحديث مرة واحدة عشان ما نفضلش على نسخة قديمة
 * (ده اللي كان بيخلي صفحات زي سجل التغييرات تبان فاضية والتنقل يعلّق).
 */
function versionGuard() {
  if (typeof window === 'undefined') return;
  const loaded = [...document.querySelectorAll('script[src]')].map((s) => (s as HTMLScriptElement).src).find((u) => /\/main-[A-Z0-9]+\.js/.test(u));
  if (!loaded) return;
  const loadedName = loaded.split('/').pop()!;
  let busy = false;
  const check = async () => {
    if (busy || document.visibilityState === 'hidden') return;
    busy = true;
    try {
      const res = await fetch('/?v=' + Date.now(), { cache: 'no-store' });
      const html = await res.text();
      const m = html.match(/main-[A-Z0-9]+\.js/);
      if (m && m[0] !== loadedName) { location.reload(); return; }
    } catch { /* الشبكة واقعة — نحاول تاني بعدين */ }
    busy = false;
  };
  setInterval(check, 3 * 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void check(); });
}
versionGuard();

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideRouter(routes, withHashLocation())],
};
