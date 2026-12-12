# اختبار قواعد فايربيس على المحاكي

بيتحقق من عزل المتاجر ونافذة الاستعادة قبل أي نشر على اللايف.

## التشغيل
```
npm i --prefix /tmp/fb13 firebase-tools@13          # v13 بيتوافق مع Java 11
npm i @firebase/rules-unit-testing firebase
cp firestore.rules /tmp/emu/firestore.rules
cd /tmp/emu && PATH=/tmp/fb13/node_modules/.bin:$PATH firebase emulators:exec --only firestore --project demo-eh "node rules.test.mjs"
```

آخر نتيجة: ١٦ اختبار من ١٦ ناجح (ديسمبر ٢٠٢٦) على نفس ملف firestore.rules اللي اتنشر.
