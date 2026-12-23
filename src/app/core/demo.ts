/**
 * وضع الديمو: أي حد بيفتح لينك الديمو بياخد النظام كامل ببيانات جاهزة،
 * ويقدر يضيف ويعدّل ويمسح براحته — بس مفيش أي حاجة بتتكتب على السيرفر.
 *
 * كل حاجة بتتحفظ في sessionStorage (جلسة التاب بس):
 * - لو الزائر عمل تحديث للصفحة، شغله لسه موجود.
 * - أول ما يقفل التاب أو يدوس «خروج من الديمو»، البيانات بتتمسح خلاص.
 * مفيش أي كتابة على Firestore في الوضع ده، ومفيش أي حساب حقيقي بيستخدم.
 */

const MODE_KEY = 'eh-pos-demo-mode';
const STATE_KEY = 'eh-pos-demo-state';

/** عيادة وهمية للديمو — كل البيانات تحتها في الذاكرة بس */
export const DEMO_STORE_ID = 'demo-store';

export interface DemoState {
  /** اسم المجموعة → سجلاتها */
  rows: Record<string, any[]>;
  /** مستند الإعدادات */
  settings: Record<string, any>;
  /** عدّادات الأرقام (ملف المريض، الروشتة، الفاتورة) */
  counters: Record<string, number>;
}

/** الحالة الحالية للديمو في الذاكرة — بتتملي عند أول دخول من buildPosDemo أو من الـsnapshot */
export const demo: { on: boolean; state: DemoState } = {
  on: false,
  state: { rows: {}, settings: {}, counters: {} },
};

function session(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function isDemoSession(): boolean {
  try {
    return session()?.getItem(MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemoSession(on: boolean): void {
  const s = session();
  if (!s) return;
  try {
    if (on) s.setItem(MODE_KEY, '1');
    else s.removeItem(MODE_KEY);
  } catch {
    /* ignore */
  }
}

/** بينفذ قبل أول شاشة: #/demo أو ?demo=1 بيدخلوا وضع الديمو */
export function enterDemoIfRequested(): void {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash || '';
  let wants = false;
  try {
    wants = new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    /* ignore */
  }
  if (!wants && /^#?\/demo(\/|$|\?)/.test(hash)) wants = true;
  watchDemoLinks();
  if (!wants) return;
  setDemoSession(true);
  if (window.location.search.includes('demo=1')) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('demo');
      window.history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + '#/demo');
    } catch {
      /* ignore */
    }
  }
}

let watching = false;

/**
 * لينك `#/demo` جوه النظام بيغيّر الـhash بس من غير إعادة تحميل، فالبرنامج ما بيعرفش إنه دخل الديمو.
 * بنسمع التغيير، وبنشغّل الديمو ونعيد التحميل مرة واحدة عشان الجلسة تبدأ نضيفة.
 */
function watchDemoLinks(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('hashchange', () => {
    if (demo.on || isDemoSession()) return;
    if (/^#\/demo(\/|$|\?)/.test(window.location.hash || '')) {
      setDemoSession(true);
      window.location.reload();
    }
  });
}

/** بيملي الحالة من الـsnapshot لو موجود، وإلا بيبني بيانات الديمو الجاهزة. */
export function hydrateDemo(build: () => DemoState): void {
  demo.on = true;
  const saved = readSnapshot();
  demo.state = saved ?? build();
  if (!saved) persistDemo();
}

function readSnapshot(): DemoState | null {
  try {
    const raw = session()?.getItem(STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DemoState;
    if (!parsed || !parsed.rows || typeof parsed.rows !== 'object') return null;
    return { rows: parsed.rows, settings: parsed.settings ?? {}, counters: parsed.counters ?? {} };
  } catch {
    return null;
  }
}

let writeTimer: ReturnType<typeof setTimeout> | null = null;

/** بنكتب بعد لحظة هدوء عشان الكتابة السريعة ما تبطّئش الواجهة */
export function persistDemo(): void {
  if (!demo.on) return;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    try {
      session()?.setItem(STATE_KEY, JSON.stringify(demo.state));
    } catch {
      /* لو مساحة الجلسة اتملت، الديمو بيكمل في الذاكرة عادي */
    }
  }, 250);
}

/** سجلات مجموعة في الديمو — بتنشأ فاضية أول مرة */
export function demoRows(name: string): any[] {
  return (demo.state.rows[name] ??= []);
}

export function clearDemoSession(): void {
  demo.on = false;
  const s = session();
  if (!s) return;
  try {
    s.removeItem(STATE_KEY);
    s.removeItem(MODE_KEY);
  } catch {
    /* ignore */
  }
}
