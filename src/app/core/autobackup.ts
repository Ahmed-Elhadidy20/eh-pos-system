import { backupAll, downloadText, stampName } from './export';

/**
 * نسخ احتياطي تلقائي يومي: بيتنفّذ مرة واحدة في اليوم على جهاز المدير،
 * وبيتحفظ محلياً (IndexedDB) عشان ما ينزّلش ملف كل يوم من غير ما حد يطلب.
 * بنحتفظ بآخر ٧ نسخ، وأقدم نسخة بتتشال أوتوماتيك.
 */
const DB_NAME = 'possys_backup';
const STORE = 'snapshots';
const LAST_KEY = 'possys.autoBackupAt';
const KEEP = 7;

export interface SnapshotMeta { day: string; at: string; rows: number }
interface Snapshot extends SnapshotMeta { json: string }

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'day' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

const tx = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  open().then((db) => new Promise<T>((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }));

export function lastAutoBackupAt(): string { try { return localStorage.getItem(LAST_KEY) ?? ''; } catch { return ''; } }

export async function listSnapshots(): Promise<SnapshotMeta[]> {
  try {
    const all = await tx<Snapshot[]>('readonly', (s) => s.getAll() as IDBRequest<Snapshot[]>);
    return all.map((x) => ({ day: x.day, at: x.at, rows: x.rows })).sort((a, b) => (a.day < b.day ? 1 : -1));
  } catch { return []; }
}

export async function getSnapshot(day: string): Promise<Snapshot | undefined> {
  try { return await tx<Snapshot | undefined>('readonly', (s) => s.get(day) as IDBRequest<Snapshot | undefined>); } catch { return undefined; }
}

/** بينفّذ نسخة جديدة (أو بيرجع الموجودة لو النهارده اتعملت خلاص). */
export async function runAutoBackup(force = false): Promise<SnapshotMeta> {
  const day = new Date().toISOString().slice(0, 10);
  if (!force) {
    const existing = await getSnapshot(day);
    if (existing) return { day: existing.day, at: existing.at, rows: existing.rows };
  }
  const f = await backupAll();
  const rows = Object.values(f.collections).reduce((n, c) => n + c.length, 0);
  const snap: Snapshot = { day, at: new Date().toISOString(), rows, json: JSON.stringify(f) };
  await tx('readwrite', (s) => s.put(snap));
  try { localStorage.setItem(LAST_KEY, snap.at); } catch { /* تجاهل */ }
  const all = await listSnapshots();
  for (const old of all.slice(KEEP)) { try { await tx('readwrite', (s) => s.delete(old.day)); } catch { /* تجاهل */ } }
  return { day: snap.day, at: snap.at, rows: snap.rows };
}

/** بيتنادى بعد الدخول: بينفّذ نسخة اليوم لو لسه ما اتعملتش. */
export async function maybeAutoBackup(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const existing = await getSnapshot(today);
  if (existing) return;
  try { await runAutoBackup(); } catch { /* الشبكة واقعة — نحاول تاني في الفتحة الجاية */ }
}

export async function downloadSnapshot(day: string): Promise<boolean> {
  const snap = await getSnapshot(day);
  if (!snap) return false;
  downloadText(stampName('pos-backup-' + day, 'json'), snap.json);
  return true;
}
