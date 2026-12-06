import { esc } from './fmt';

/** شعار المؤسسة أعلى المستند المطبوع (صورة مصغّرة محفوظة في الإعدادات). */
export const logoTag = (src?: string, h = 54) =>
  src ? `<div class="c"><img src="${src}" alt="" style="max-height:${h}px;max-width:70%;object-fit:contain;margin:0 0 4px"></div>` : '';

/** Print an HTML fragment through a hidden iframe. width: '80mm' for receipts, 'A4' for documents. */
export function printDoc(title: string, body: string, width: '80mm' | 'A4' | 'A5' = 'A4') {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow!.document;
  const receipt = width === '80mm';
  const a5 = width === 'A5';
  doc.open();
  doc.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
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
  </style></head><body>${body}</body></html>`);
  doc.close();
  setTimeout(() => {
    iframe.contentWindow!.focus();
    iframe.contentWindow!.print();
    setTimeout(() => iframe.remove(), 4000);
  }, 250);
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
