import { esc } from './fmt';
import { collection, deleteDoc, doc, getDocs, query, setDoc, Timestamp, where, writeBatch } from 'firebase/firestore';
import { demo, demoRows } from './demo';
import { ISOLATION_ON, currentStore } from './store';
import { db } from './firebase';
import { PREFIX } from '../meta';
// مكتبات التصدير تُحمَّل عند الطلب فقط (import ديناميكي) حتى لا تثقل تحميل التطبيق على الهاتف.
let xlsxLib: any = null;
async function loadXlsx() { return (xlsxLib ??= await import('xlsx')); }

export const AppInfo = { org: 'النظام' };
/** اسم المؤسسة الظاهر في ترويسة ملفات التصدير — يُحدَّث من الإعدادات. */
export const OrgName = { value: '' };

export interface XCol { label: string; val?: (r: any) => any; raw?: (r: any) => any; badge?: (r: any) => { t: string; k: string } | null | undefined }
export interface XDoc { org: string; title: string; cols: XCol[]; rows: any[]; meta?: string[]; fileName: string }

/** dd/mm/yyyy hh:mm بتوقيت مصر */
export function egStamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} - ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function plain(r: any, c: XCol): any {
  if (c.badge) { const b = c.badge(r); if (b) return b.t; }
  const v = c.raw ? c.raw(r) : c.val ? c.val(r) : '';
  return v ?? '';
}

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/** ملف Excel حقيقي (.xlsx) بترويسة عربية واتجاه من اليمين لليسار وأرقام قابلة للجمع. */
export async function exportXlsx(doc: XDoc) {
  const XLSX: any = await loadXlsx();
  const cols = doc.cols;
  const n = cols.length;
  const aoa: any[][] = [];
  aoa.push([doc.org]);
  aoa.push([doc.title]);
  if (doc.meta?.length) aoa.push([doc.meta.join('   |   ')]);
  aoa.push([`تاريخ التصدير: ${egStamp()}   |   عدد السجلات: ${doc.rows.length}`]);
  aoa.push([]);
  aoa.push(cols.map((c) => c.label));
  for (const r of doc.rows) {
    aoa.push(cols.map((c) => {
      const raw = c.raw ? c.raw(r) : undefined;
      if (typeof raw === 'number' && isFinite(raw)) return raw;
      return plain(r, c);
    }));
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // الأرقام الحقيقية تبقى أرقام؛ أي نص يشبه الرقم (مثل رقم هاتف يبدأ بصفر) يبقى نصاً
  for (let ri = 0; ri < doc.rows.length; ri++) {
    cols.forEach((c, ci) => {
      const raw = c.raw ? c.raw(doc.rows[ri]) : undefined;
      if (typeof raw === 'number') return;
      const ref = XLSX.utils.encode_cell({ r: 5 + ri, c: ci });
      const cell = ws[ref];
      if (cell && cell.t === 'n') ws[ref] = { t: 's', v: String(cell.v) };
    });
  }
  const headRow = 5;
  // بدون دمج خلايا: النص الطويل ينساب على الخلايا الفارغة كما في Excel العادي
  for (const ri of [0, 1, 2, 3]) {
    const ref = XLSX.utils.encode_cell({ r: ri, c: 0 });
    if (ws[ref]) ws[ref].s = { alignment: { horizontal: 'right', vertical: 'center', wrapText: false }, font: { sz: ri === 0 ? 14 : ri === 1 ? 12 : 10, bold: ri < 2 } };
  }
  ws['!views'] = [{ RTL: true }];
  ws['!cols'] = cols.map((c) => ({ wch: Math.min(42, Math.max(12, c.label.length + 6)) }));
  ws['!rows'] = [{ hpt: 24 }, { hpt: 22 }, { hpt: 18 }, { hpt: 18 }, { hpt: 20 }];
  // تنسيق رأس الجدول
  for (let i = 0; i < n; i++) {
    const ref = XLSX.utils.encode_cell({ r: headRow - 1, c: i });
    if (ws[ref]) ws[ref].s = { font: { bold: true }, alignment: { horizontal: 'center' } };
  }
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  const sheetName = doc.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'تقرير';
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  saveBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${doc.fileName}.xlsx`);
}

/** CSV بترميز UTF-8 مع BOM حتى تظهر العربية سليمة في Excel. */
export function exportCsvFile(doc: XDoc) {
  const q = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [[doc.org], [doc.title], [doc.meta?.join(' | ') ?? ''], [`تاريخ التصدير: ${egStamp()}`], [], doc.cols.map((c) => c.label), ...doc.rows.map((r) => doc.cols.map((c) => plain(r, c)))];
  const text = '\ufeff' + lines.map((l) => l.map(q).join(',')).join('\r\n');
  saveBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${doc.fileName}.csv`);
}

const PW = 794, PH = 1123, M = 34, FOOT = 42;

function pageHtml(doc: XDoc, idx: number, total: number, body: string) {
  return `<div class="xh"><div class="xo">${esc(doc.org)}</div><div class="xt">${esc(doc.title)}</div>
    ${doc.meta?.length ? `<div class="xm">${doc.meta.map((m) => esc(m)).join(' · ')}</div>` : ''}</div>
    <table class="xtb"><thead><tr>${doc.cols.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
    <div class="xf"><span>تاريخ التصدير: ${esc(egStamp())}</span><span>صفحة ${idx} من ${total}</span></div>`;
}

/** PDF جاهز للطباعة: A4، عربي RTL، خط عربي مضمّن في الصفحة، رأس وتذييل وأرقام صفحات. */
export async function exportPdf(doc: XDoc) {
  const [{ jsPDF }, { toCanvas }] = await Promise.all([import('jspdf'), import('html-to-image')]);
  try { await (document as any).fonts?.ready; } catch { /* ignore */ }
  const host = document.createElement('div');
  host.setAttribute('dir', 'rtl');
  const font = getComputedStyle(document.body).fontFamily || 'Cairo, Tahoma, Arial, sans-serif';
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${PW}px;background:#fff;color:#111;font-family:${font};`;
  host.innerHTML = `<style>
    .xpg{width:${PW}px;height:${PH}px;padding:${M}px;box-sizing:border-box;background:#fff;display:flex;flex-direction:column;direction:rtl}
    .xh{text-align:center;border-bottom:2px solid #0f766e;padding-bottom:8px;margin-bottom:10px}
    .xo{font-size:20px;font-weight:700;color:#0f766e}
    .xt{font-size:16px;font-weight:700;margin-top:2px}
    .xm{font-size:11px;color:#555;margin-top:3px}
    .xtb{width:100%;border-collapse:collapse;font-size:11.5px;table-layout:fixed}
    .xtb th{background:#e6f4f1;border:1px solid #9dc7c1;padding:6px 4px;font-weight:700;text-align:center;word-wrap:break-word}
    .xtb td{border:1px solid #cfd8d6;padding:5px 4px;text-align:right;word-wrap:break-word;line-height:1.5}
    .xtb tr:nth-child(even) td{background:#f7faf9}
    .xf{margin-top:auto;padding-top:8px;border-top:1px solid #bbb;display:flex;justify-content:space-between;font-size:10px;color:#555}
  </style>`;
  document.body.appendChild(host);
  const cells = doc.rows.map((r) => '<tr>' + doc.cols.map((c) => `<td>${esc(String(plain(r, c)))}</td>`).join('') + '</tr>');
  // تقسيم الصفوف إلى صفحات حسب الطول المقاس فعلياً
  const pageOf: string[][] = [];
  const probe = document.createElement('div');
  probe.className = 'xpg';
  host.appendChild(probe);
  let cur: string[] = [];
  for (const row of cells) {
    cur.push(row);
    probe.innerHTML = pageHtml(doc, 1, 1, cur.join(''));
    if (probe.scrollHeight > PH && cur.length > 1) {
      cur.pop();
      pageOf.push(cur);
      cur = [row];
      probe.innerHTML = pageHtml(doc, 1, 1, cur.join(''));
    }
  }
  pageOf.push(cur);
  if (!pageOf.length) pageOf.push([]);
  probe.remove();
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  for (let i = 0; i < pageOf.length; i++) {
    const el = document.createElement('div');
    el.className = 'xpg';
    el.innerHTML = pageHtml(doc, i + 1, pageOf.length, pageOf[i].join(''));
    host.appendChild(el);
    const canvas = await toCanvas(el, { pixelRatio: 2, backgroundColor: '#ffffff', width: PW, height: PH, cacheBust: true });
    if (i > 0) pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297);
    el.remove();
  }
  host.remove();
  pdf.save(`${doc.fileName}.pdf`);
}


/**
 * نسخ احتياطي واسترجاع لكل بيانات النظام.
 * البيانات كلها في Firebase Firestore (سحابة جوجل) — مفيش ملف محلي هو المصدر.
 * النسخة الاحتياطية ملف JSON واحد فيه كل المجموعات، وينفع يترجع منه على نفس الحساب.
 */
export const BACKUP_COLLECTIONS = [
  'categories', 'products', 'costs', 'customers', 'suppliers', 'sales', 'returns', 'purchases',
  'stock_moves', 'shifts', 'cash_moves', 'cust_payments', 'supp_payments', 'balance_moves',
  'roles', 'users', 'meta', 'audit',
];

export interface BackupFile {
  app: string;
  version: number;
  at: string;
  collections: Record<string, { id: string; data: Record<string, unknown> }[]>;
}

export async function backupAll(onProgress?: (done: number, total: number, name: string) => void): Promise<BackupFile> {
  const collections: BackupFile['collections'] = {};
  let done = 0;
  // وضع الديمو: النسخة بتتبني من الذاكرة — مفيش أي قراءة من السيرفر.
  if (demo.on) {
    for (const name of BACKUP_COLLECTIONS) {
      collections[name] = demoRows('possys_' + name).map((x) => ({ id: String(x.id ?? ''), data: { ...x } }));
      onProgress?.(++done, BACKUP_COLLECTIONS.length, name);
    }
    return { app: PREFIX, version: 1, at: new Date().toISOString(), collections };
  }
  for (const name of BACKUP_COLLECTIONS) {
    // النسخة الاحتياطية للمتجر الحالي بس (سجل التغييرات مستقل ومفيهوش storeId للسجلات القديمة)
    const scoped = ISOLATION_ON && currentStore.id && name !== 'audit' ? [where('storeId', '==', currentStore.id)] : [];
    const snap = await getDocs(query(collection(db, `${PREFIX}_${name}`), ...scoped));
    collections[name] = snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));
    onProgress?.(++done, BACKUP_COLLECTIONS.length, name);
  }
  return { app: PREFIX, version: 1, at: new Date().toISOString(), collections };
}

export function backupCounts(f: BackupFile): { name: string; count: number }[] {
  return Object.entries(f.collections).map(([name, rows]) => ({ name, count: rows.length }));
}

/** المجموعات المقفولة عن التعديل في القواعد (سجلات مالية/تاريخية) — الاسترجاع بيفتح لها نافذة مؤقتة. */
export const RESTORE_LOCKED = ['sales', 'returns', 'stock_moves', 'cash_moves', 'cust_payments', 'supp_payments', 'balance_moves'];
export const RESTORE_WINDOW_MINUTES = 15;

/** بتفتح تصريح استرجاع للمدير لمدة محدودة، والقواعد بتسمح في النافذة دي بس بتعديل المجموعات المقفولة. */
export async function openRestoreWindow(by: { id: string; name: string }) {
  const now = new Date();
  const until = new Date(now.getTime() + RESTORE_WINDOW_MINUTES * 60000);
  // لو فيه نافذة قديمة (استعادة اتقطعت) بنشيلها الأول — القواعد ما بتسمحش بتعديل نافذة مفتوحة.
  try { await deleteDoc(doc(db, 'possys_meta', 'restore_window')); } catch { /* مفيش نافذة قديمة */ }
  await setDoc(doc(db, 'possys_meta', 'restore_window'), {
    at: now.toISOString(), until: Timestamp.fromDate(until), byId: by.id, byName: by.name,
  });
  return { at: now, until };
}

export async function closeRestoreWindow() {
  try { await deleteDoc(doc(db, 'possys_meta', 'restore_window')); } catch { /* النافذة بتقفل لوحدها بانتهاء الوقت */ }
}

/** الاسترجاع بيكتب المستندات اللي في الملف فوق اللي موجود بنفس الرقم، ومش بيمسح أي حاجة تانية.
 *  كل مجموعة بتتحاول لوحدها: لو القواعد منعت واحدة، الباقي بيكمل والتقرير بيقول إيه اللي فشل. */
export async function restoreAll(f: BackupFile, onProgress?: (done: number, total: number, name: string) => void) {
  if (!f || !f.collections || typeof f.collections !== 'object') throw new Error('الملف ليس نسخة احتياطية صالحة');
  const names = Object.keys(f.collections);
  let done = 0, written = 0;
  const failed: { name: string; error: string; rows: number }[] = [];
  for (const name of names) {
    const rows = f.collections[name] ?? [];
    try {
      if (name === 'audit') {
        // سجل التغييرات إضافة فقط: بنكتب اللي ناقص بس، وما بنلمسش اللي موجود — عشان الأثر ما يتمحيش.
        const have = new Set((await getDocs(collection(db, `${PREFIX}_audit`))).docs.map((d) => d.id));
        const missing = rows.filter((r) => !have.has(r.id));
        for (let i = 0; i < missing.length; i += 400) {
          const b = writeBatch(db);
          for (const r of missing.slice(i, i + 400)) b.set(doc(db, `${PREFIX}_audit`, r.id), r.data);
          await b.commit();
          written += Math.min(400, missing.length - i);
        }
      } else {
        for (let i = 0; i < rows.length; i += 400) {
          const b = writeBatch(db);
          const store = currentStore.id ? { storeId: currentStore.id } : {};
          for (const r of rows.slice(i, i + 400)) b.set(doc(db, `${PREFIX}_${name}`, r.id), { ...r.data, ...store }, { merge: true });
          await b.commit();
          written += Math.min(400, rows.length - i);
        }
      }
    } catch (e) {
      const msg = String((e as { message?: string })?.message ?? e);
      failed.push({ name, error: msg.includes('permission') ? 'القواعد منعت التعديل' : msg, rows: rows.length });
    }
    onProgress?.(++done, names.length, name);
  }
  return { collections: names.length, written, failed };
}

export function downloadText(name: string, text: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

export function stampName(prefix: string, ext: string) {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}
