import { Component, computed, signal } from '@angular/core';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../core/firebase';

interface Entry { id: string; at: string; atShort: string; byName: string; action: string; entity: string; entityId: string; details: Record<string, unknown> }

/** سجل التغييرات: كل كتابة في النظام بتتسجل هنا (إضافة فقط، مفيش تعديل ولا حذف). */
@Component({
  selector: 'app-audit',
  template: `
    <div class="card">
      <div class="page-head"><h2>سجل التغييرات</h2>
        <input class="input" style="max-width:280px" placeholder="ابحث باسم المستخدم أو السجل" [value]="q()" (input)="q.set($any($event.target).value)" />
      </div>
      <p class="muted small" style="margin-bottom:10px">آخر 500 عملية. السجل للإضافة فقط: مفيش تعديل ولا حذف من التطبيق.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>الوقت</th><th>المستخدم</th><th>العملية</th><th>السجل</th><th>التفاصيل</th></tr></thead>
        <tbody>
          @for (e of rows(); track e.id) {
            <tr>
              <td>{{ e.atShort }}</td><td>{{ e.byName }}</td><td>{{ act(e.action) }}</td><td>{{ ent(e.entity) }}</td>
              <td class="muted small">{{ sum(e) }}</td>
            </tr>
          } @empty { <tr><td colspan="5" class="empty">لا توجد حركات مسجلة بعد</td></tr> }
        </tbody>
      </table></div>
    </div>
  `,
})
export class Audit {
  protected all = signal<Entry[]>([]);
  protected q = signal('');
  protected rows = computed(() => {
    const t = this.q().trim();
    if (!t) return this.all();
    return this.all().filter((e) => (e.byName + ' ' + e.entity + ' ' + e.entityId).includes(t));
  });
  constructor() { void this.load(); }
  private async load() {
    const snap = await getDocs(query(collection(db, 'possys_audit'), orderBy('at', 'desc'), limit(500)));
    this.all.set(snap.docs.map((d) => {
      const v = d.data() as Record<string, unknown>;
      const at = String(v['at'] ?? '');
      return { id: d.id, at, atShort: at.slice(0, 16).replace('T', ' '), byName: String(v['byName'] ?? ''), action: String(v['action'] ?? ''), entity: String(v['entity'] ?? ''), entityId: String(v['entityId'] ?? ''), details: (v['details'] as Record<string, unknown>) ?? {} };
    }));
  }
  protected act(a: string) { return a === 'create' ? 'إضافة' : a === 'update' ? 'تعديل' : a === 'delete' ? 'حذف' : a; }
  protected ent(e: string) { return (e || '').replace('possys_', ''); }
  protected sum(e: Entry) { const k = Object.keys(e.details || {}); return k.length ? k.map((x) => x + ': ' + String(e.details[x])).join(' · ') : ''; }
}
