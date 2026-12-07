import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { initializeFirestore, persistentLocalCache, persistentSingleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebase-config';

export const fbApp = initializeApp(firebaseConfig);
export const fbAuth = getAuth(fbApp);

// App Check: بيشتغل بس لما يتحط مفتاح الموقع في firebase-config.ts.
// من غير مفتاح، التطبيق بيكمل عادي (القواعد هي خط الدفاع الأول).
const appCheckKey = (firebaseConfig as { appCheckSiteKey?: string }).appCheckSiteKey;
if (appCheckKey) {
  try {
    initializeAppCheck(fbApp, { provider: new ReCaptchaV3Provider(appCheckKey), isTokenAutoRefreshEnabled: true });
  } catch { /* مفيش تعطيل للتطبيق لو فشل التهيئة */ }
}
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
