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
