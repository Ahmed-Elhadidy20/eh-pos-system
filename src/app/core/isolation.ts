import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { PREFIX } from '../meta';
import { BACKUP_COLLECTIONS } from './export';
import { currentStore } from './store';

/**
 * عزل بيانات كل متجر: كل مستند في كل مجموعة بياخد storeId، وخريطة الأعضاء في مستند المتجر
 * هي اللي بتحدد مين يشوف المتجر ده. القواعد على السيرفر بتقرا نفس الخريطة، فأي حد من برّه بياخد 403.
 */
export const STORE_ID = 'main';

/** بيعمل مستند المتجر بخريطة الأعضاء، وبيحط storeId على مستند المستخدم وكل المستندات القديمة. */
export async function setupStore(storeName: string, uid: string, userName: string) {
  const storeRef = doc(db, `${PREFIX}_stores`, STORE_ID);
  let storeDoc = true;
  try {
    await setDoc(storeRef, {
      name: storeName || 'المتجر',
      members: { [uid]: 'admin' },
      ownerId: uid,
      ownerName: userName,
      at: new Date().toISOString(),
    }, { merge: true });
    await setDoc(doc(db, `${PREFIX}_users`, uid), { storeId: STORE_ID }, { merge: true });
  } catch { storeDoc = false; }
  currentStore.id = STORE_ID;
  const stamped: Record<string, number> = {};
  const failed: string[] = [];
  for (const name of BACKUP_COLLECTIONS) {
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
  return { storeId: STORE_ID, stamped, failed, storeDoc };
}
