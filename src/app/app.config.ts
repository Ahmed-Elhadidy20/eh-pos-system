import { AppInfo } from './core/export';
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

export const appConfig: ApplicationConfig = {
  providers: [provideBrowserGlobalErrorListeners(), provideRouter(routes, withHashLocation())],
};
