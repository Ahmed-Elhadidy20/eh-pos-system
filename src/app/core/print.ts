import { esc } from './fmt';

/** شعار المؤسسة أعلى المستند المطبوع (صورة مصغّرة محفوظة في الإعدادات). */
export const logoTag = (src?: string, h = 54) =>
  src ? `<div class="c"><img src="${src}" alt="" style="max-height:${h}px;max-width:70%;object-fit:contain;margin:0 0 4px"></div>` : '';

type Paper = '80mm' | 'A4' | 'A5';

/** يبني مستند الطباعة كامل الصفحة (CSS مستقل عن التطبيق) بمقاس الورق المطلوب. */
export function docHtml(title: string, body: string, width: Paper = 'A4') {
  const receipt = width === '80mm';
  const a5 = width === 'A5';
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { size: ${receipt ? '80mm auto' : a5 ? 'A5' : 'A4'}; margin: ${receipt ? '3mm' : a5 ? '10mm' : '14mm'}; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #111; font-size: ${receipt ? '12px' : a5 ? '11.5px' : '13px'}; margin: 0; ${receipt ? 'width: 74mm;' : ''} }
    h1 { font-size: ${receipt ? '16px' : a5 ? '17px' : '22px'}; margin: 0 0 4px; text-align: center; }
    h2 { font-size: 15px; margin: 14px 0 6px; border-bottom: 1px solid #999; padding-bottom: 3px; }
    .c { text-align: center; } .muted { color: #555; } .b { font-weight: 700; } .l { text-align: left; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0; }
    th, td { padding: ${receipt ? '2px 1px' : a5 ? '4px 5px' : '6px 8px'}; text-align: right; ${receipt ? '' : 'border: 1px solid #ccc;'} vertical-align: top; }
    td + td, th + th { white-space: nowrap; }
    ${receipt ? 'table { font-size: 11px; }' : ''}
    ${receipt ? 'th { border-bottom: 1px dashed #000; } tr.tot td { border-top: 1px dashed #000; font-weight: 700; }' : 'th { background: #f1f1f1; }'}
    hr { border: 0; border-top: 1px dashed #666; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
    .row > * { white-space: nowrap; }
    .box { border: 1px solid #aaa; border-radius: 6px; padding: 8px 10px; margin: 6px 0; }
    .sig { margin-top: 40px; display: flex; justify-content: space-between; } .sig div { width: 40%; border-top: 1px solid #000; text-align: center; padding-top: 4px; }
    .rx { font-size: 15px; line-height: 1.9; }
  </style></head><body>${body}</body></html>`;
}

const SHEET_W: Record<Paper, string> = { '80mm': '302px', A5: '559px', A4: '794px' };

/**
 * يعرض المستند في معاينة طباعة ظاهرة فوق الشاشة: المستند نفسه بمقاس الورق، وزر طباعة يفتح حوار الطباعة،
 * وزر إغلاق. لا يعتمد على نوافذ منبثقة ولا يطبع في الخفاء، فيرى المستخدم ما سيخرج من الطابعة قبل الطباعة.
 */
export function printDoc(title: string, body: string, width: Paper = 'A4') {
  const html = docHtml(title, body, width);
  document.getElementById('__print_overlay')?.remove();

  const wrap = document.createElement('div');
  wrap.id = '__print_overlay';
  wrap.setAttribute('style', 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.6);display:flex;flex-direction:column;');
  wrap.setAttribute('dir', 'rtl');

  const bar = document.createElement('div');
  bar.setAttribute('style', 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;background:#0f172a;color:#fff;');

  const mkBtn = (label: string, primary = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('style', `font:inherit;font-weight:600;padding:8px 18px;border-radius:8px;border:0;cursor:pointer;${primary ? 'background:#4f46e5;color:#fff' : 'background:#e2e8f0;color:#0f172a'}`);
    return b;
  };
  const btnPrint = mkBtn('طباعة', true);
  const btnClose = mkBtn('إغلاق');
  const cap = document.createElement('span');
  cap.textContent = title;
  cap.setAttribute('style', 'margin-inline-start:auto;font-size:13px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;');

  const sheet = document.createElement('div');
  sheet.setAttribute('style', 'flex:1;overflow:auto;display:flex;justify-content:center;align-items:flex-start;padding:16px;');

  const frame = document.createElement('iframe');
  frame.setAttribute('title', title);
  frame.setAttribute('style', `width:${SHEET_W[width]};max-width:100%;height:100%;min-height:70vh;border:0;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.4);`);
  frame.srcdoc = html;

  sheet.append(frame);
  bar.append(btnPrint, btnClose, cap);
  wrap.append(bar, sheet);
  document.body.append(wrap);

  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  btnClose.onclick = close;
  btnPrint.onclick = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print(); } catch { /* المتصفح رفض الطباعة */ } };
}

/** Download rows as a UTF-8 CSV (with BOM so Excel shows Arabic correctly). */
export function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  const q = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const text = '\ufeff' + [header, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
