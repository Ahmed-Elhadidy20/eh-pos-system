import { dateTimeAr, esc, money, num } from './core/fmt';
import { logoTag, printDoc } from './core/print';
import type { Sale, Return } from './data';

export function printReceipt(s: Sale, set: Record<string, any>) {
  const rows = s.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${num(i.qty)}</td><td>${money(i.price)}</td><td>${money(i.qty * i.price)}</td></tr>`).join('');
  const pay = [
    s.cash > 0 ? `<div class="row"><span>نقدي</span><span>${money(s.cash)}</span></div>` : '',
    s.card > 0 ? `<div class="row"><span>بطاقة</span><span>${money(s.card)}</span></div>` : '',
    (s.wallet ?? 0) > 0 ? `<div class="row"><span>محفظة</span><span>${money(s.wallet)}</span></div>` : '',
    s.credit > 0 ? `<div class="row"><span>آجل (${esc(s.customerName)})</span><span>${money(s.credit)}</span></div>` : '',
    s.change > 0 ? `<div class="row"><span>الباقي للعميل</span><span>${money(s.change)}</span></div>` : '',
  ].join('');
  printDoc('فاتورة ' + s.no, `
    ${logoTag(set['logo'], 40)}<h1>${esc(set['storeName'])}</h1>
    <div class="c muted">${esc(set['address'] ?? '')} ${set['phone'] ? '· ' + esc(set['phone']) : ''}</div>
    <hr>
    <div class="row"><span>فاتورة رقم ${num(s.no)}</span><span>${dateTimeAr(s.at)}</span></div>
    <div class="row"><span>الكاشير: ${esc(s.cashierName)}</span><span>${s.customerName ? 'العميل: ' + esc(s.customerName) : ''}</span></div>
    <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>
    <hr>
    <div class="row"><span>المجموع</span><span>${money(s.subtotal)}</span></div>
    ${s.discount > 0 ? `<div class="row"><span>الخصم</span><span>- ${money(s.discount)}</span></div>` : ''}
    ${s.tax > 0 ? `<div class="row"><span>الضريبة</span><span>${money(s.tax)}</span></div>` : ''}
    <div class="row b" style="font-size:15px"><span>الإجمالي</span><span>${money(s.total)}</span></div>
    <hr>${pay}<hr>
    <div class="c">${esc(set['receiptFooter'] ?? '')}</div>
  `, '80mm');
}

/** الإيصال كنص عادي للطباعة الحرارية عبر الوكيل المحلي (ESC/POS). */
export function thermalPayload(s: Sale, set: Record<string, any>) {
  const lines: string[] = [];
  if (set['address']) lines.push(String(set['address']));
  if (set['phone']) lines.push('ت: ' + set['phone']);
  lines.push('فاتورة رقم ' + num(s.no));
  lines.push(dateTimeAr(s.at));
  lines.push('الكاشير: ' + (s.cashierName || ''));
  if (s.customerName) lines.push('العميل: ' + s.customerName);
  lines.push('--------------------------------');
  for (const i of s.items) lines.push(`${i.name}  ${num(i.qty)} x ${money(i.price)}  ${money(i.qty * i.price)}`);
  lines.push('--------------------------------');
  lines.push('المجموع: ' + money(s.subtotal));
  if (s.discount > 0) lines.push('الخصم: -' + money(s.discount));
  if (s.tax > 0) lines.push('الضريبة: ' + money(s.tax));
  lines.push('الإجمالي: ' + money(s.total));
  if (s.cash > 0) lines.push('نقدي: ' + money(s.cash));
  if (s.card > 0) lines.push('بطاقة: ' + money(s.card));
  if ((s.wallet ?? 0) > 0) lines.push('محفظة: ' + money(s.wallet));
  if (s.credit > 0) lines.push('آجل: ' + money(s.credit));
  if (s.change > 0) lines.push('الباقي: ' + money(s.change));
  if (set['receiptFooter']) lines.push('', String(set['receiptFooter']));
  return { header: String(set['storeName'] ?? ''), text: lines.join('\n'), cut: true };
}

/** يبعت الإيصال لوكيل الطباعة على جهاز الكاشير. */
export async function printThermal(payload: Record<string, unknown>, agentUrl: string) {
  const url = String(agentUrl || 'http://127.0.0.1:9110').replace(/\/+$/, '') + '/print';
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  } catch {
    throw new Error('تعذر الوصول لوكيل الطباعة على ' + url + '. شغّل tools/print-agent.py على جهاز الكاشير وسيبه شغال، وبعدها جرّب تاني.');
  }
  if (!res.ok) throw new Error('وكيل الطباعة رد بخطأ ' + res.status + '. تأكد إنه شغال على الجهاز.');
  return res.json();
}

export function printReturn(r: Return, set: Record<string, any>) {
  const rows = r.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${num(i.qty)}</td><td>${money(i.qty * i.price)}</td></tr>`).join('');
  printDoc('مرتجع ' + r.no, `
    <h1>${esc(set['storeName'])}</h1><div class="c b">إيصال مرتجع رقم ${num(r.no)}</div>
    <div class="row"><span>عن فاتورة ${num(r.saleNo)}</span><span>${dateTimeAr(r.at)}</span></div>
    <table><thead><tr><th>الصنف</th><th>الكمية</th><th>القيمة</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row b"><span>المبلغ المردود</span><span>${money(r.total)}</span></div>
    <div class="muted">${r.method === 'cash' ? 'صُرف نقداً' : 'خُصم من حساب العميل'}</div>
  `, '80mm');
}
