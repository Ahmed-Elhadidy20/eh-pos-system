import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { Auth } from './auth';
import { Coll, currentStore } from './store';
import { isDemoSession } from './demo';
import { PREFIX } from '../meta';
import { TRIAL_AUTO_START, TRIAL_DAYS, waLink } from './flags';

/**
 * حساب التجربة: 14 يوم، وبيفتح للعميل متجر حقيقي على النسخة اللايف.
 * - `trialEndsAt` في مستند المتجر هو آخر يوم، وكل حسابات المتجر بتتقفل بيه مع بعض.
 * - المتجر اللي ملهاش `trialEndsAt` مش حساب تجربة، فمفيش أي قفل عليها.
 * - بعد آخر يوم، الشاشات بتتقفل وتطلب منه يكمّل أو ياخد بياناته.
 */
@Injectable({ providedIn: 'root' })
export class Trial {
  private auth = inject(Auth);
  private unsub?: Unsubscribe;
  /** آخر يوم في التجربة (مللي ثانية) أو null لو مش حساب تجربة */
  readonly endsAt = signal<number | null>(null);

  readonly isTrial = computed(() => this.endsAt() !== null);

  readonly daysLeft = computed(() => {
    const end = this.endsAt();
    if (end === null) return null;
    return Math.max(0, Math.ceil((end - Date.now()) / 86400000));
  });

  readonly expired = computed(() => this.isTrial() && this.daysLeft() === 0);

  /** الشاشات مقفولة؟ */
  readonly blocked = computed(() => this.expired());

  readonly waContinue = waLink('مرحبًا أحمد، عايز أكمّل نظام الكاشير والمخزون بعد التجربة.');
  readonly waExtend = waLink('مرحبًا أحمد، التجربة خلصت وعايز أعرف خطوات التكميل.');
  readonly days = TRIAL_DAYS;

  constructor() {
    // بنقرا مستند المتجر أول ما يكون فيه حساب داخل — سطر واحد، مفيش أي قوائم.
    effect(() => {
      const signed = this.auth.state() === 'in';
      if (!signed || isDemoSession()) return;
      if (this.unsub) return;
      const sid = currentStore.id;
      if (!sid) return;
      this.unsub = onSnapshot(
        doc(db, `${PREFIX}_stores`, sid),
        (s) => {
          const data = s.data() ?? {};
          const v = data['trialEndsAt'];
          const ms = v && typeof v === 'object' && 'toDate' in v ? (v as any).toDate().getTime() : typeof v === 'string' ? Date.parse(v) : NaN;
          this.endsAt.set(Number.isFinite(ms) ? (ms as number) : null);
          // أول دخول لحساب تجربة: العدّاد يبدأ من هنا، مرة واحدة بس.
          if (TRIAL_AUTO_START && data['trialPending'] === true && !Number.isFinite(ms)) void this.autoStart();
        },
        () => this.endsAt.set(null),
      );
    });
  }

  /** بدء التجربة تلقائياً في أول دخول (المدير بس هو اللي يقدر يكتب مستند المتجر). */
  private autoStarted = false;
  private async autoStart(): Promise<void> {
    if (this.autoStarted || !this.auth.isAdmin) return;
    this.autoStarted = true;
    const sid = currentStore.id;
    if (!sid) return;
    const end = new Date(Date.now() + TRIAL_DAYS * 86400000).toISOString();
    try {
      await setDoc(doc(db, `${PREFIX}_stores`, sid), { trialEndsAt: end, trialStartedAt: new Date().toISOString(), trialPending: false }, { merge: true });
      this.endsAt.set(Date.parse(end));
    } catch {
      this.autoStarted = false;
    }
  }

  /** المدير بيبدأ التجربة من الإعدادات: النهاردة + 14 يوم. */
  async start(): Promise<void> {
    const sid = currentStore.id;
    if (!sid) throw new Error('مفيش متجر محدد للحساب');
    const end = new Date(Date.now() + TRIAL_DAYS * 86400000).toISOString();
    await setDoc(doc(db, `${PREFIX}_stores`, sid), { trialEndsAt: end, trialStartedAt: new Date().toISOString() }, { merge: true });
    this.endsAt.set(Date.parse(end));
    Coll.restart();
  }

  /** إنهاء التجربة (تحويل العميل لحساب مدفوع). */
  async end(): Promise<void> {
    const sid = currentStore.id;
    if (!sid) throw new Error('مفيش متجر محدد للحساب');
    await setDoc(doc(db, `${PREFIX}_stores`, sid), { trialEndsAt: null, trialPending: false }, { merge: true });
    this.endsAt.set(null);
  }
}
