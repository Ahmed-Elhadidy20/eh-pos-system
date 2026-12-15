/** Formatting helpers (Arabic locale, Egyptian pound). Dates are stored as ISO / yyyy-mm-dd strings. */
const nf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 3 });
const nm = new Intl.NumberFormat('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const num = (n: number | null | undefined) => nf.format(n ?? 0);
export const money = (n: number | null | undefined) => nm.format(round2(n ?? 0)) + ' ج.م';
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar day key yyyy-mm-dd (not UTC, so Cairo evenings stay on the right day). */
export const dayKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeKey = (d: Date = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const parseDay = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const monthKey = (iso: string) => iso.slice(0, 7);

export const dateAr = (v: string | Date | null | undefined) => {
  if (!v) return '—';
  const d = typeof v === 'string' ? (v.length === 10 ? parseDay(v) : new Date(v)) : v;
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
};
export const dateTimeAr = (v: string | null | undefined) => {
  if (!v) return '—';
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(v));
};
export const timeAr = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
};

/** يفتح واتساب برسالة جاهزة. اللينك بيتقص عند 1800 حرف عشان يشتغل على الموبايل. */
export function whatsappShare(text: string) {
  const msg = text.length > 1800 ? text.slice(0, 1797) + '…' : text;
  window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
}

export const weekdayAr = (d: Date) => new Intl.DateTimeFormat('ar-EG', { weekday: 'long' }).format(d);
export const ageFrom = (birth: string) => {
  if (!birth) return null;
  const b = parseDay(birth), n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
};
/** Doctor display name with exactly one "د." prefix. */
export function docName(n: string | null | undefined): string {
  const s = (n ?? '').trim();
  if (!s) return '';
  return /^د\.?\s/.test(s) ? s : 'د. ' + s;
}

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const uniq = <T>(a: T[]) => [...new Set(a)];
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const sumBy = <T>(a: T[], f: (x: T) => number) => a.reduce((x, y) => x + f(y), 0);
/** Group items and return sorted entries. */
export function groupBy<T>(a: T[], key: (x: T) => string) {
  const m = new Map<string, T[]>();
  for (const x of a) { const k = key(x); (m.get(k) ?? m.set(k, []).get(k)!).push(x); }
  return m;
}
