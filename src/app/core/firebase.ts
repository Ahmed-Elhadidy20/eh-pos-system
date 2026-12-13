import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getFirestore, initializeFirestore, persistentLocalCache, persistentSingleTabManager } from 'firebase/firestore';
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

/** The secondary app, used so an admin can create a user or approve an action without leaving their session. */
function secondaryApp() {
  return getApps().find((a) => a.name === 'secondary') ?? initializeApp(firebaseConfig, 'secondary');
}
/** A second Auth instance, used only so an admin can create another user without being signed out. */
export function secondaryAuth() { return getAuth(secondaryApp()); }
/** Firestore bound to the secondary session — القراءة بتتنفذ بصلاحية المدير اللي بيوافق مش بصلاحية الكاشير. */
export function secondaryDb() { return getFirestore(secondaryApp()); }
export { getApp };
