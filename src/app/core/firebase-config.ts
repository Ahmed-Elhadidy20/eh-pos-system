/**
 * Firebase web config. It is public by design (it only identifies the project);
 * access is controlled by firestore.rules, not by hiding these values.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyDlvPil4U4Ez5kv8VDimcUO8mPitypWKiA',
  authDomain: 'eh-pos-system.firebaseapp.com',
  projectId: 'eh-pos-system',
  storageBucket: 'eh-pos-system.firebasestorage.app',
  messagingSenderId: '201271044547',
  appId: '1:201271044547:web:a66ec12809178bc2d0b576',
  /**
   * App Check site key (reCAPTCHA v3 / Fraud Defense). فاضي = App Check مش متفعّل.
   * لما المفتاح يتحط هنا، التطبيق يبعت توكنات App Check تلقائياً.
   */
  appCheckSiteKey: '',
};
