import { collection, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { TRIAL_AUTO_START } from './flags';
import { db } from './firebase';
import { PREFIX } from '../meta';
import { BACKUP_COLLECTIONS, closeRestoreWindow, openRestoreWindow } from './export';
import { currentStore, whoami } from './store';

/**
 * عزل بيانات كل متجر: كل مستند في كل مجموعة بياخد storeId، وخريطة الأعضاء في مستند المتجر
 * هي اللي بتحدد مين يشوف المتجر ده. القواعد على السيرفر بتقرا نفس الخريطة، فأي حد من برّه بياخد 403.
 */
export const STORE_ID = 'main';

/** بيضيف مستخدم لخريطة أعضاء المتجر — بتتنادى بعد إنشاء أي مستخدم جديد عشان يقدر يشتغل. */
export async function addStoreMember(uid: string, role: string) {
  const sid = currentStore.id || STORE_ID;
  try {
    await updateDoc(doc(db, `${PREFIX}_stores`, sid), { [`members.${uid}`]: role });
  } catch {
    /* مستند المتجر لسه ما اتعملش: التجهيز الأول هو اللي بيضيف الكل */
  }
}

/** بيعمل مستند المتجر بخريطة الأعضاء، وبيحط storeId على مستند المستخدم وكل المستندات القديمة. */
export async function setupStore(storeName: string, uid: string, userName: string) {
  const storeRef = doc(db, `${PREFIX}_stores`, STORE_ID);
  let storeDoc = true;
  try {
    // الأعضاء: المدير + كل مستخدم ليه نفس المتجر (أو لسه من غير متجر قبل الترحيل)
    const members: Record<string, string> = { [uid]: 'admin' };
    try {
      const users = await getDocs(collection(db, `${PREFIX}_users`));
      for (const d of users.docs) {
        if (d.id === uid) continue;
        const row = d.data() as Record<string, unknown>;
        const sid = String(row['storeId'] ?? '');
        if (!sid || sid === STORE_ID) members[d.id] = String(row['role'] ?? 'staff');
      }
    } catch {
      /* من غير صلاحية عرض المستخدمين: المدير لوحده عضو */
    }
    // متجر جديد (أول تجهيز): بنحط علامة إنه حساب تجربة، والعدّاد يبدأ من أول دخول للعميل.
    let isNew = false;
    try { isNew = !(await getDoc(storeRef)).exists(); } catch { isNew = false; }
    await setDoc(storeRef, {
      name: storeName || 'المتجر',
      members,
      ownerId: uid,
      ownerName: userName,
      at: new Date().toISOString(),
      ...(TRIAL_AUTO_START && isNew ? { trialPending: true } : {}),
    }, { merge: true });
    await setDoc(doc(db, `${PREFIX}_users`, uid), { storeId: STORE_ID }, { merge: true });
  } catch {
    storeDoc = false;
  }
  currentStore.id = STORE_ID;
  const stamped: Record<string, number> = {};
  const failed: string[] = [];
  // المجموعات المالية/التاريخية ممنوع تعديلها إلا في نافذة استرجاع، فبنفتحها للترحيل ونقفلها بعده.
  let win = false;
  try {
    await openRestoreWindow({ id: whoami.id || uid, name: whoami.name || userName });
    win = true;
  } catch {
    /* القواعد القديمة مش محتاجة نافذة */
  }
  try {
    for (const name of BACKUP_COLLECTIONS) {
      // سجل التغييرات إضافة فقط (مفيش تعديل ولا في نافذة الاسترجاع): سجلاته القديمة بتفضل من غير متجر.
      if (name === 'audit') continue;
      try {
        const snap = await getDocs(collection(db, `${PREFIX}_${name}`));
        const missing = snap.docs.filter((d) => !(d.data() as Record<string, unknown>)['storeId']);
        let n = 0;
        for (let i = 0; i < missing.length; i += 400) {
          const b = writeBatch(db);
          for (const d of missing.slice(i, i + 400)) b.set(doc(db, `${PREFIX}_${name}`, d.id), { storeId: STORE_ID }, { merge: true });
          await b.commit();
          n += Math.min(400, missing.length - i);
        }
        stamped[name] = n;
      } catch {
        failed.push(name);
      }
    }
  } finally {
    if (win) await closeRestoreWindow();
  }
  return { storeId: STORE_ID, stamped, failed, storeDoc };
}
