import { signal } from '@angular/core';

/**
 * النسخ الاحتياطي التلقائي على جهاز العميل نفسه.
 *
 * البيانات الأصلية في السحابة (Firestore) — ده نسخة إضافية على الجهاز:
 * إما فولدر التنزيلات (تنزيل عادي)، أو فولدر/هارد خارجي يختاره العميل مرة واحدة
 * وبنكتب عليه تلقائي بعد كده (File System Access API + حفظ المقبض في IndexedDB).
 *
 * كل نسخة بتتحفظ كمان في مخزن محلي (IndexedDB) قبل الكتابة على الجهاز،
 * فلو الإذن اتسحب أو الهارد اتفصل مفيش نسخة بتضيع: بتنزل في التنزيلات وبتفضل في المخزن.
 */
export interface DevBackupCfg {
  enabled: boolean;
  /** التنزيلات، أو فولدر/هارد اختاره العميل. */
  mode: 'downloads' | 'folder';
  every: number;
  unit: 'hours' | 'days';
  keep: number;
}

export interface DevBackupState {
  lastAt: string;
  lastFile: string;
  lastBytes: number;
  lastWhere: 'folder' | 'downloads';
  folderName: string;
  failAt: string;
  failReason: string;
}

export interface LocalCopy { key: string; at: string; name: string; bytes: number }
export interface BackupSource { json: string; rows: number }
export interface RunResult { where: 'folder' | 'downloads'; file: string; bytes: number; rows: number; error: string }

const PREFIX = 'possys';
const CFG_KEY = PREFIX + '.devBackup.cfg';
const ST_KEY = PREFIX + '.devBackup.state';
const DB_NAME = PREFIX + '_devbackup';
const HANDLES = 'handles';
const COPIES = 'copies';

export const DEV_BACKUP_DEFAULTS: DevBackupCfg = { enabled: false, mode: 'downloads', every: 1, unit: 'days', keep: 7 };
const EMPTY_STATE: DevBackupState = { lastAt: '', lastFile: '', lastBytes: 0, lastWhere: 'downloads', folderName: '', failAt: '', failReason: '' };

function readStored<T>(key: string, def: T): T {
  try { const v = localStorage.getItem(key); return v ? ({ ...def, ...(JSON.parse(v) as object) } as T) : def; } catch { return def; }
}
function writeStored(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* التخزين ممتلئ أو مقفول */ } }

/** الإشارات محفوظة على globalThis عشان الإعدادات والشل بيستخدموا نفس النسخة حتى لو الموديول اتحمّل في أكتر من chunk. */
const G = globalThis as unknown as {
  __devBackupCfg?: ReturnType<typeof signal<DevBackupCfg>>;
  __devBackupState?: ReturnType<typeof signal<DevBackupState>>;
  __devBackupTimer?: ReturnType<typeof setInterval>;
  __devBackupKick?: ReturnType<typeof setTimeout>;
};
export const cfgSignal = (G.__devBackupCfg ??= signal<DevBackupCfg>(readStored(CFG_KEY, DEV_BACKUP_DEFAULTS)));
export const stateSignal = (G.__devBackupState ??= signal<DevBackupState>(readStored(ST_KEY, EMPTY_STATE)));

/** بيعيد قراءة الحالة من التخزين (مثلاً بعد نسخة نفّذها الشل أو تاب تاني). */
export function refreshState() { stateSignal.set(loadState()); }

export function loadCfg(): DevBackupCfg { return readStored(CFG_KEY, DEV_BACKUP_DEFAULTS); }
export function saveCfg(c: DevBackupCfg) { writeStored(CFG_KEY, c); cfgSignal.set(c); }
export function loadState(): DevBackupState { return readStored(ST_KEY, EMPTY_STATE); }
function saveState(s: DevBackupState) { writeStored(ST_KEY, s); stateSignal.set(s); }

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(HANDLES)) db.createObjectStore(HANDLES);
      if (!db.objectStoreNames.contains(COPIES)) db.createObjectStore(COPIES, { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function idb<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => res(req.result as T);
    req.onerror = () => rej(req.error);
  }));
}

export function supportsFolder(): boolean {
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** بيسأل العميل يختار فولدر/هارد وبيحفظ المقبض عشان الكتابة التلقائية بعد كده. لازم يتنادى من ضغطة زر. */
export async function pickFolder(): Promise<string> {
  const picker = (window as unknown as { showDirectoryPicker?: (o: unknown) => Promise<any> }).showDirectoryPicker;
  if (!picker) throw new Error('المتصفح ده مش بيدعم الكتابة في فولدر — استخدم Chrome أو Edge، أو اختار «فولدر التنزيلات»');
  const handle = await picker({ mode: 'readwrite' });
  await idb(HANDLES, 'readwrite', (s) => s.put(handle, 'dir'));
  const st = loadState();
  st.folderName = String(handle?.name ?? '');
  st.failAt = '';
  st.failReason = '';
  saveState(st);
  const c = loadCfg();
  c.mode = 'folder';
  saveCfg(c);
  return st.folderName;
}

async function folderHandle(): Promise<any> {
  try { return await idb<any>(HANDLES, 'readonly', (s) => s.get('dir')); } catch { return undefined; }
}

export async function folderPermission(): Promise<'granted' | 'prompt' | 'denied' | 'none'> {
  const h = await folderHandle();
  if (!h) return 'none';
  try {
    const p = await h.queryPermission({ mode: 'readwrite' });
    return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'prompt';
  } catch { return 'none'; }
}

export async function forgetFolder() {
  try { await idb(HANDLES, 'readwrite', (s) => s.delete('dir')); } catch { /* مفيش مقبض */ }
  const st = loadState();
  st.folderName = '';
  saveState(st);
}

function two(n: number) { return String(n).padStart(2, '0'); }

/** اسم ملف واضح فيه التاريخ والوقت: pos-backup-20261214-0910.json */
export function backupFileName(d = new Date()): string {
  return `${PREFIX}-backup-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
}

function downloadText(text: string, name: string) {
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function reasonOf(e: unknown): string {
  const name = String((e as { name?: string })?.name ?? '');
  const msg = String((e as { message?: string })?.message ?? e ?? '');
  if (name === 'NotAllowedError' || msg.includes('permission') || msg.includes('NotAllowed')) return 'الإذن على الفولدر اتسحب — النسخة اتنزلت في التنزيلات بدل الفولدر';
  if (name === 'NotFoundError' || msg.includes('NotFound')) return 'الفولدر/الهارد مش موصول — النسخة اتنزلت في التنزيلات';
  if (name === 'AbortError') return 'اختيار الفولدر اتلغى — النسخة اتنزلت في التنزيلات';
  if (name === 'NoModificationAllowedError' || name === 'InvalidStateError') return 'الملف مفتوح في برنامج تاني — النسخة اتنزلت في التنزيلات';
  return msg || 'تعذرت الكتابة على الفولدر — النسخة اتنزلت في التنزيلات';
}

async function writeToFolder(json: string, name: string, keep: number) {
  const h = await folderHandle();
  if (!h) throw new Error('مفيش فولدر متسجل على الجهاز — اختار فولدر الأول');
  let perm: string = await h.queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted') perm = await h.requestPermission({ mode: 'readwrite' });
  if (perm !== 'granted') throw new Error('إذن الكتابة على الفولدر اتسحب — اختار الفولدر تاني');
  const fh = await h.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(json);
  await w.close();
  const back = await fh.getFile();
  if (!back.size || back.size < 32) throw new Error('الكتابة على الفولدر رجعت ملف فاضي');
  // النسخ القديمة بتتشال فوق العدد المطلوب (الفولدر بس؛ التنزيلات النظام مش بيمسح منها)
  try {
    const names: string[] = [];
    for await (const [n] of (h as any).entries()) {
      if (String(n).startsWith(PREFIX + '-backup-') && String(n).endsWith('.json')) names.push(String(n));
    }
    names.sort().reverse();
    for (const old of names.slice(Math.max(1, keep))) { try { await h.removeEntry(old); } catch { /* مقفول */ } }
  } catch { /* المتصفح مش بيدعم العدّ على الفولدر */ }
}

export async function saveLocalCopy(name: string, json: string, keep: number) {
  try {
    await idb(COPIES, 'readwrite', (s) => s.put({ key: name, at: new Date().toISOString(), name, bytes: json.length, json }));
    const all = await listCopies();
    for (const old of all.slice(Math.max(1, keep))) { try { await idb(COPIES, 'readwrite', (s) => s.delete(old.key)); } catch { /* تجاهل */ } }
  } catch { /* المخزن المحلي مش متاح */ }
}

export async function listCopies(): Promise<LocalCopy[]> {
  try {
    const all = await idb<{ key: string; at: string; name: string; bytes: number }[]>(COPIES, 'readonly', (s) => s.getAll());
    return all.map((x) => ({ key: x.key, at: x.at, name: x.name, bytes: x.bytes })).sort((a, b) => (a.at < b.at ? 1 : -1));
  } catch { return []; }
}

export async function downloadCopy(key: string): Promise<boolean> {
  try {
    const row = await idb<{ json?: string } | undefined>(COPIES, 'readonly', (s) => s.get(key));
    if (!row?.json) return false;
    downloadText(row.json, key);
    return true;
  } catch { return false; }
}

/** بينفّذ نسخة جديدة على الجهاز. بيرجع تفاصيلها، أو null لو النسخ التلقائي مقفول. */
export async function runDeviceBackup(src: () => Promise<BackupSource>, force = false): Promise<RunResult | null> {
  const cfg = loadCfg();
  if (!cfg.enabled && !force) return null;
  const data = await src();
  const json = data.json;
  const name = backupFileName();
  const bytes = new TextEncoder().encode(json).length;
  const keep = Math.max(1, Number(cfg.keep) || 7);
  await saveLocalCopy(name, json, keep);
  let where: 'folder' | 'downloads' = 'downloads';
  let error = '';
  if (cfg.mode === 'folder') {
    try { await writeToFolder(json, name, keep); where = 'folder'; } catch (e) { error = reasonOf(e); }
  }
  if (where === 'downloads') downloadText(json, name);
  const st = loadState();
  st.lastAt = new Date().toISOString();
  st.lastFile = name;
  st.lastBytes = bytes;
  st.lastWhere = where;
  if (where === 'folder') { st.failAt = ''; st.failReason = ''; }
  else if (error) { st.failAt = st.lastAt; st.failReason = error; }
  saveState(st);
  return { where, file: name, bytes, rows: data.rows, error };
}

function intervalMs(cfg: DevBackupCfg): number {
  const n = Math.max(1, Number(cfg.every) || 1);
  return cfg.unit === 'days' ? n * 86400000 : n * 3600000;
}

/** هل موعد النسخة التالية جه؟ */
export function dueNow(cfg = loadCfg(), st = loadState()): boolean {
  if (!cfg.enabled) return false;
  if (!st.lastAt) return true;
  return Date.now() - new Date(st.lastAt).getTime() >= intervalMs(cfg);
}

/** عدد الأيام من آخر نسخة على الجهاز (null لو مفيش نسخة). */
export function daysSinceLast(st = loadState()): number | null {
  if (!st.lastAt) return null;
  return (Date.now() - new Date(st.lastAt).getTime()) / 86400000;
}

/** بيتنادى بعد الدخول: بيفحص كل دقيقة، ولو الموعد جه بينفّذ نسخة. */
export function startDeviceBackupTimer(src: () => Promise<BackupSource>) {
  if (G.__devBackupTimer) return;
  const tick = () => {
    if (!dueNow()) return;
    void runDeviceBackup(src).then(() => refreshState()).catch(() => undefined);
  };
  G.__devBackupTimer = setInterval(tick, 60000);
  G.__devBackupKick = setTimeout(tick, 8000);
}

export function stopDeviceBackupTimer() {
  if (G.__devBackupTimer) clearInterval(G.__devBackupTimer);
  if (G.__devBackupKick) clearTimeout(G.__devBackupKick);
  G.__devBackupTimer = undefined;
  G.__devBackupKick = undefined;
}
