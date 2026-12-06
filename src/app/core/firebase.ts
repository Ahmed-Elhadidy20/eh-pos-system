import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config';

export const fbApp = initializeApp(firebaseConfig);
export const fbAuth = getAuth(fbApp);
export const db = initializeFirestore(fbApp, {
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({ forceOwnership: true }) }),
});

/** A second Auth instance, used only so an admin can create another user without being signed out. */
export function secondaryAuth() {
  const existing = getApps().find((a) => a.name === 'secondary');
  return getAuth(existing ?? initializeApp(firebaseConfig, 'secondary'));
}
export { getApp };
