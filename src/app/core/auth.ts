import { Injectable, signal } from '@angular/core';
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword,
  signOut, updatePassword, deleteUser, reauthenticateWithCredential, EmailAuthProvider, type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, writeBatch, type Unsubscribe } from 'firebase/firestore';
import { db, fbAuth, secondaryAuth, secondaryDb } from './firebase';
import { Coll, audit, currentStore, whoami } from './store';
import { addStoreMember } from './isolation';
import { ADMIN_EMAIL, DEFAULT_ROLES, PREFIX, USER_DOMAIN } from '../meta';
import { clearDemoSession, DEMO_STORE_ID, hydrateDemo, isDemoSession } from './demo';
import { buildPosDemo } from './demo-seed';

export interface Profile { uid: string; name: string; email: string; username?: string; role: string; active: boolean; phone?: string }
export type AuthState = 'loading' | 'out' | 'noprofile' | 'inactive' | 'in';

export function authMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/invalid-credential': 'البريد الإلكتروني أو كلمة المرور غير صحيحة',
    'auth/wrong-password': 'كلمة المرور غير صحيحة',
    'auth/user-not-found': 'لا يوجد حساب بهذا البريد',
    'auth/invalid-email': 'صيغة البريد الإلكتروني غير صحيحة',
    'auth/too-many-requests': 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى',
    'auth/email-already-in-use': 'هذا البريد مستخدم بالفعل',
    'auth/weak-password': 'كلمة المرور ضعيفة (6 أحرف على الأقل)',
    'auth/network-request-failed': 'تعذر الاتصال بالإنترنت',
    'auth/requires-recent-login': 'سجّل الدخول مرة أخرى ثم أعد المحاولة',
    'permission-denied': 'ليس لديك صلاحية لتنفيذ هذا الإجراء',
  };
  return map[code] ?? (e as Error)?.message ?? 'حدث خطأ غير متوقع';
}

@Injectable({ providedIn: 'root' })
export class Auth {
  readonly state = signal<AuthState>('loading');
  readonly profile = signal<Profile | null>(null);
  readonly perms = signal<string[]>([]);
  /** صحيح بعد خروج تلقائي بسبب عدم النشاط، حتى تعرض شاشة الدخول السبب. */
  readonly expired = signal(false);
  /** دقائق عدم النشاط قبل إنهاء الجلسة تلقائياً. */
  readonly idleMinutes = 60;
  private lastActive = Date.now();
  private unsubProfile?: Unsubscribe;
  private unsubRole?: Unsubscribe;
  private waiters: (() => void)[] = [];
  private loggedIn = false;
  /** آخر تسجيل دخول اتسجل في السجل — عشان ما يتكررش لو Firebase بعت الحالة مرتين ورا بعض. */
  private lastLoginAudit = { uid: '', at: 0 };

  constructor() {
    Coll.can = (p) => this.can(p);
    // وضع الديمو: جلسة محلية باسم «مدير (ديمو)» — مفيش Firebase Auth ولا أي طلب للسيرفر.
    if (isDemoSession()) { this.demoSignIn(); return; }
    onAuthStateChanged(fbAuth, (u) => this.onUser(u));
    this.watchIdle();
  }

  /** جلسة الديمو: مدير بكل الصلاحيات على متجر وهمي، والبيانات كلها في الذاكرة. */
  private demoSignIn() {
    hydrateDemo(buildPosDemo);
    const p: Profile = { uid: 'demo-admin', name: 'مدير (ديمو)', email: 'demo@demo.local', role: 'admin', active: true };
    this.profile.set(p);
    whoami.id = p.uid; whoami.name = p.name;
    currentStore.id = DEMO_STORE_ID;
    this.perms.set([]);
    this.set('in');
    Coll.setReady(true);
  }

  /** إنهاء الجلسة تلقائياً بعد فترة عدم نشاط: كاشير مفتوح لا يبقى مسجّلاً للأبد. */
  private watchIdle() {
    if (typeof window === 'undefined') return;
    const bump = () => { this.lastActive = Date.now(); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart', 'wheel']) window.addEventListener(ev, bump, { passive: true });
    setInterval(() => {
      if (!fbAuth.currentUser) { this.lastActive = Date.now(); return; }
      if (Date.now() - this.lastActive > this.idleMinutes * 60_000) {
        this.lastActive = Date.now();
        this.expired.set(true);
        void signOut(fbAuth);
      }
    }, 60_000);
  }

  get isAdmin() { return this.profile()?.role === 'admin'; }
  can(p: string | undefined | null) { return !p || this.isAdmin || this.perms().includes(p); }
  whenReady() {
    return this.state() !== 'loading' ? Promise.resolve() : new Promise<void>((r) => this.waiters.push(r));
  }
  private set(s: AuthState) {
    this.state.set(s);
    if (s !== 'loading') { this.waiters.forEach((w) => w()); this.waiters = []; }
  }

  private onUser(u: User | null) {
    this.unsubProfile?.(); this.unsubRole?.();
    Coll.setReady(false);
    this.profile.set(null); this.perms.set([]); whoami.id = ''; whoami.name = ''; currentStore.id = ''; this.loggedIn = false;
    if (!u || u.isAnonymous) {
      if (u?.isAnonymous) void signOut(fbAuth);
      this.set('out');
      return;
    }
    this.unsubProfile = onSnapshot(
      doc(db, `${PREFIX}_users`, u.uid),
      (snap) => {
        if (!snap.exists()) {
          if ((u.email ?? '').toLowerCase() === ADMIN_EMAIL.toLowerCase()) { void this.bootstrapAdmin(u); return; }
          this.set('noprofile');
          return;
        }
        const p = { ...(snap.data() as Omit<Profile, 'uid'>), uid: u.uid } as Profile;
        this.profile.set(p); whoami.id = p.uid; whoami.name = p.name;
        currentStore.id = String((p as unknown as Record<string, unknown>)['storeId'] ?? '');
        // تسجيل الدخول بيتكتب مرة واحدة لكل جلسة متصفح: تحديث الصفحة أو فتح تاب تاني مش حركة جديدة.
        const now = Date.now();
        let prev: { uid: string; at: number } = { uid: '', at: 0 };
        try { prev = JSON.parse(sessionStorage.getItem('possys.loginAudit') ?? '{"uid":"","at":0}'); } catch { /* تجاهل */ }
        if (prev.uid !== p.uid || now - prev.at > 6 * 60 * 60_000) {
          try { sessionStorage.setItem('possys.loginAudit', JSON.stringify({ uid: p.uid, at: now })); } catch { /* تجاهل */ }
          audit('login', 'possys_users', p.uid, { user: p.name, role: p.role });
        }
        this.loggedIn = true;
        if (!p.active) { this.set('inactive'); Coll.setReady(false); return; }
        this.unsubRole?.();
        if (p.role === 'admin') { this.set('in'); Coll.setReady(true); return; }
        this.unsubRole = onSnapshot(
          doc(db, `${PREFIX}_roles`, p.role),
          (r) => {
            this.perms.set((r.data()?.['perms'] as string[]) ?? []);
            this.set('in');
            Coll.setReady(false); Coll.setReady(true);
          },
          () => { this.perms.set([]); this.set('in'); },
        );
      },
      () => this.set('noprofile'),
    );
  }

  /** The configured owner email signs in for the first time: create their admin profile and the default roles. */
  private async bootstrapAdmin(u: User) {
    const b = writeBatch(db);
    b.set(doc(db, `${PREFIX}_users`, u.uid), {
      name: u.displayName || 'المدير', email: u.email, role: 'admin', active: true, createdAt: new Date().toISOString(),
    });
    for (const [id, r] of Object.entries(DEFAULT_ROLES)) {
      b.set(doc(db, `${PREFIX}_roles`, id), { name: r.name, perms: r.perms, system: true });
    }
    await b.commit();
  }

  /** Accepts an email or a bare username. Usernames map to an internal, non-mailbox address. */
  login(id: string, password: string) {
    this.expired.set(false);
    const v = id.trim();
    return signInWithEmailAndPassword(fbAuth, v.includes('@') ? v : `${v.toLowerCase()}@${USER_DOMAIN}`, password);
  }
  /** True when this profile signs in with a username and has no real mailbox. */
  isUsernameAccount(p: Profile | null) { return !!p && !!p.email && p.email.endsWith('@' + USER_DOMAIN); }
  async logout() {
    if (isDemoSession()) {
      clearDemoSession();
      this.profile.set(null); this.set('out');
      Coll.setReady(false);
      window.location.hash = '#/welcome';
      return;
    }
    return signOut(fbAuth);
  }
  reset(email: string) { return sendPasswordResetEmail(fbAuth, email.trim()); }

  /** حذف حساب الدخول نفسه (Firebase Auth). العميل مبيعرفش يمسح مستخدم غيره غير لو دخل بحسابه،
   *  فبنستخدم نسخة Auth تانية وبندخل بكلمة مرور المستخدم اللي المدير بيكتبها لحظة الحذف. */
  async deleteAuthUser(email: string, password: string) {
    const a = secondaryAuth();
    const cred = await signInWithEmailAndPassword(a, email, password);
    await deleteUser(cred.user);
    await signOut(a);
  }
  async changeOwnPassword(current: string, next: string) {
    const u = fbAuth.currentUser!;
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, current));
    await updatePassword(u, next);
  }

  /** Admin creates a login for a staff member; the admin stays signed in. */
  async createUser(v: { name: string; username?: string; email?: string; password: string; role: string; phone?: string }) {
    const uname = (v.username ?? '').trim().toLowerCase();
    const email = (v.email ?? '').trim() || `${uname}@${USER_DOMAIN}`;
    if (uname && !/^[a-z0-9._-]{3,24}$/.test(uname)) throw new Error('اسم المستخدم: 3 إلى 24 حرفاً إنجليزياً أو رقماً بدون مسافات');
    if (uname && this.usernameTaken(uname)) throw new Error('اسم المستخدم مستخدم بالفعل');
    const sa = secondaryAuth();
    const cred = await createUserWithEmailAndPassword(sa, email, v.password);
    try {
      await setDoc(doc(db, `${PREFIX}_users`, cred.user.uid), {
        name: v.name, email, username: uname || null, role: v.role, active: true, phone: v.phone ?? '',
        createdAt: new Date().toISOString(),
        ...(currentStore.id ? { storeId: currentStore.id } : {}),
      });
      // عضو في المتجر: من غير كده القواعد بترفض أي كتابة ليه
      await addStoreMember(cred.user.uid, v.role);
    } finally { await signOut(sa); }
  }
  /**
   * موافقة مدير على عملية (زي خصم أكبر من الحد): بنتحقق من بياناته على نسخة Auth منفصلة
   * عشان جلسة الكاشير تفضل زي ما هي، وبنرجع اسمه لو دوره مدير أو مدير فرع ونشط.
   */
  async approveManager(user: string, password: string): Promise<{ uid: string; name: string }> {
    const u = user.trim();
    if (!u || !password) throw new Error('ادخل اسم المستخدم وكلمة المرور');
    const email = u.includes('@') ? u : `${u.toLowerCase()}@${USER_DOMAIN}`;
    const sa = secondaryAuth();
    try {
      const cred = await signInWithEmailAndPassword(sa, email, password);
      // القراءة بجلسة المدير نفسه: قواعد Firestore ما بتسمحش للكاشير يقرا بروفايل حد تاني
      const snap = await getDoc(doc(secondaryDb(), `${PREFIX}_users`, cred.user.uid));
      if (!snap.exists()) throw new Error('هذا المستخدم غير مسجل في النظام');
      const prof = snap.data() as { name?: string; role?: string; active?: boolean };
      if (!prof.active) throw new Error('هذا الحساب موقوف');
      if (prof.role !== 'admin' && prof.role !== 'manager') throw new Error('الموافقة لازم تكون من مدير أو مدير فرع');
      // بيرجع uid كمان: القواعد بتتحقق من الـuid نفسه (مستخدم نشط ودوره مدير في نفس المتجر)
      return { uid: cred.user.uid, name: prof.name || u };
    } catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      if (code) throw new Error(authMessage(e));
      throw e;
    } finally { await signOut(sa).catch(() => undefined); }
  }

  /** Set by the users page so createUser can refuse a duplicate username. */
  usernameTaken: (u: string) => boolean = () => false;
}
