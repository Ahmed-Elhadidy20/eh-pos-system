// Generates firestore.rules for the shared Firebase project (clinic + POS systems).
// Run: node gen-rules.mjs   (from the repo root, next to rules.config.json)
// Firestore rules cannot concatenate strings inside a path, so every system gets its own
// function block with literal collection paths (okP/canP for possys, okC/canC for clinicsys).
import { readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./rules.config.json', import.meta.url)));
const q = (s) => "'" + s + "'";
const one = (F, x) => (x === '@admin' ? `isAdmin${F}()` : `can${F}(${q(x)})`);
const perms = (F, v) => (Array.isArray(v) ? v.map((x) => one(F, x)).join(' || ') : one(F, v));

let out = `rules_version = '2';
// ---------------------------------------------------------------------------
// Firestore security rules for the shared demo Firebase project.
// Generated from rules.config.json by gen-rules.mjs - edit the config, not this file.
//
// Model: every collection is namespaced by its system prefix ("possys_" or
// "clinicsys_"). A signed-in user needs an active profile document in
// <prefix>_users/{uid}; each action checks a permission string against the
// user's role document in <prefix>_roles/{role}. The owner email always has
// full access so the first admin can be bootstrapped.
// ---------------------------------------------------------------------------
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn() { return request.auth != null && request.auth.token.email != null; }
    function isOwner() { return signedIn() && request.auth.token.email.lower() == ${q(cfg.adminEmail)}; }
    // True when an update only touches the listed top-level fields.
    function changed(keys) { return request.resource.data.diff(resource.data).affectedKeys().hasOnly(keys); }
`;

for (const s of cfg.systems) {
  const p = s.prefix;
  const F = p === 'possys' ? 'P' : 'C';
  const usersPath = `/databases/$(database)/documents/${p}_users/$(request.auth.uid)`;
  const rolePath = `/databases/$(database)/documents/${p}_roles/$(role${F}())`;
  out += `
    // ======================= ${p} =======================
    function ok${F}() {
      return signedIn() && (isOwner() || (exists(${usersPath}) && get(${usersPath}).data.active == true));
    }
    function role${F}() { return get(${usersPath}).data.role; }
    function can${F}(perm) {
      return ok${F}() && (isOwner() || role${F}() == 'admin' ||
        (exists(${rolePath}) && perm in get(${rolePath}).data.perms));
    }
    function isAdmin${F}() { return ok${F}() && (isOwner() || role${F}() == 'admin'); }
    // True when the field was not touched by this write.
    function same${F}(f) { return !(f in request.resource.data.diff(resource.data).affectedKeys()); }
    // نافذة استرجاع مؤقتة: المدير بيفتحها قبل الاستعادة، والقواعد بتسمح فيها بس بتعديل السجلات المالية/التاريخية.
    function restoreOpen${F}() {
      return isAdmin${F}()
        && exists(/databases/$(database)/documents/${p}_meta/restore_window)
        && get(/databases/$(database)/documents/${p}_meta/restore_window).data.until > request.time;
    }
    // عزل بيانات كل متجر: كل مستند بيخص متجر واحد (storeId)، وخريطة الأعضاء في ${p}_stores/{storeId}
    // هي اللي بتحدد مين يشوفه. أي حساب مش في الخريطة بياخد 403.
    function storeDoc${F}(sid) { return /databases/$(database)/documents/${p}_stores/$(sid); }
    function hasStore${F}() {
      return exists(${usersPath}) && get(${usersPath}).data.keys().hasAny(['storeId'])
        && get(${usersPath}).data.storeId is string && get(${usersPath}).data.storeId.size() > 0;
    }
    // عضو في المتجر حسب خريطة الأعضاء. وقبل ما مستند المتجر يتعمل (لحظة النشر الأولى) بنقبل
    // أي حساب ليه متجر مسجّل، عشان النظام ما يقفش في الفترة بين النشر والترحيل.
    function member${F}(sid) {
      return ok${F}() && sid is string && sid.size() > 0
        && (!exists(storeDoc${F}(sid)) ? hasStore${F}() : (request.auth.uid in get(storeDoc${F}(sid)).data.members));
    }
    // مستند قديم من غير storeId (قبل الترحيل): مالك النظام أو حساب ليه متجر — والباقي 403.
    function canDoc${F}(d) { return d.keys().hasAny(['storeId']) ? member${F}(d.storeId) : (isOwner() || hasStore${F}()); }

    // حد الخصم على السيرفر: الخصم فوق حد المتجر ما بيعديش إلا باعتماد مدير نشط في نفس المتجر.
    // الحد بيتقرأ من ${p}_meta/settings (maxDiscountPercent، افتراضي 10)، والاعتماد لازم يكون uid.
    function discountLimit${F}() {
      return exists(/databases/$(database)/documents/${p}_meta/settings)
        && get(/databases/$(database)/documents/${p}_meta/settings).data.keys().hasAny(['maxDiscountPercent'])
        && get(/databases/$(database)/documents/${p}_meta/settings).data.maxDiscountPercent is number
        && get(/databases/$(database)/documents/${p}_meta/settings).data.maxDiscountPercent >= 0
        ? get(/databases/$(database)/documents/${p}_meta/settings).data.maxDiscountPercent : 10;
    }
    function approverOk${F}(sid, uid) {
      return uid is string && uid.size() > 0
        && exists(/databases/$(database)/documents/${p}_users/$(uid))
        && get(/databases/$(database)/documents/${p}_users/$(uid)).data.active == true
        && get(/databases/$(database)/documents/${p}_users/$(uid)).data.role in ['admin', 'manager']
        && get(/databases/$(database)/documents/${p}_users/$(uid)).data.storeId == sid;
    }
    // الخصم بيتقاس على إجمالي أسعار القائمة (grossTotal) بعد ما يتجمع خصم السطور مع الخصم العام
    // (discountTotal) — عشان خصم السطر ما يبقاش باب خلفي. لو الحقلين مش موجودين بنرجع للخصم العام.
    function discountOk${F}(d) {
      let gross = d.get('grossTotal', d.get('subtotal', 0));
      let dt = d.get('discountTotal', d.get('discount', 0));
      return dt is number && gross is number && dt >= 0 && (
        (gross <= 0 ? dt == 0 : (dt * 100.0 / gross) <= discountLimit${F}())
        || ('approvedByUid' in d && approverOk${F}(d.get('storeId', ''), d.approvedByUid))
      );
    }

    match /${p}_users/{uid} {
      allow read: if (request.auth != null && request.auth.uid == uid) || can${F}('users.view');
      // The owner signs in for the first time and creates their own admin profile.
      allow create: if isAdmin${F}() ||
        (request.auth.uid == uid && isOwner() && request.resource.data.role == 'admin' && request.resource.data.active == true);
      allow update: if isAdmin${F}() || (request.auth.uid == uid && changed(['name', 'phone']));
      allow delete: if isAdmin${F}();
    }
    match /${p}_roles/{roleId} {
      allow read: if ok${F}();
      allow create: if can${F}('users.edit') || (isAdmin${F}() && request.resource.data.system == true);
      allow update, delete: if can${F}('users.edit');
    }
    match /${p}_meta/{docId} {
      allow read: if ok${F}();
      allow write: if docId == 'counters' ? ok${F}() : (can${F}('settings.edit') && docId != 'restore_window');
    }
    // نافذة استرجاع النسخة الاحتياطية: المدير بس، ١٥ دقيقة كحد أقصى، وما ينفعش تتعدّل بعد ما تتفتح،
    // وبتتقفل بحذفها بعد الاستعادة أو بانتهاء وقتها. كل فتح بيتسجل في سجل التغييرات.
    match /${p}_meta/restore_window {
      allow read: if isAdmin${F}();
      allow create: if isAdmin${F}()
        && request.resource.data.keys().hasAll(['at', 'until', 'byId', 'byName'])
        && request.resource.data.until is timestamp
        && request.resource.data.until > request.time
        && request.resource.data.until <= request.time + duration.value(16, 'm');
      allow update: if false;
      allow delete: if isAdmin${F}();
    }
    // مستند المتجر: خريطة الأعضاء. القراءة لأعضائه، والكتابة للمدير فقط.
    match /${p}_stores/{storeId} {
      allow read: if member${F}(storeId) || isAdmin${F}();
      allow create: if isAdmin${F}() && request.resource.data.members is map;
      allow update, delete: if isAdmin${F}() && member${F}(storeId);
    }
    // سجل التغييرات (audit log): إضافة فقط. أي مستخدم نشط غير الزائر يكتب، والقراءة لمن يدير المستخدمين أو الإعدادات،
    // ومفيش تعديل ولا حذف نهائياً حتى لا يُمحى أثر.
    match /${p}_audit/{id} {
      allow read: if (can${F}('users.view') || can${F}('settings.edit')) && canDoc${F}(resource.data);
      allow create: if ok${F}() && role${F}() != 'demo'
        && request.resource.data.keys().hasAny(['storeId']) && member${F}(request.resource.data.storeId);
      allow update, delete: if false;
    }
`;
  // ---- money lock -------------------------------------------------------------
  // A locked field (customers.balance, suppliers.balance, invoices.paid) may only move by exactly
  // the amount of a movement document created in the same batch. `!exists` before the batch plus
  // `getAfter` after it proves the document is new, so an old payment cannot be replayed.
  const locks = [];
  for (const [c, r] of Object.entries(s.collections)) {
    if (!r.money) continue;
    const field = r.money.field;
    r.money.movements.forEach((mv, i) => {
      const fn = `lock_${p}_${c}_${i}`;
      const mvPath = `/databases/$(database)/documents/${p}_${mv.coll}/$(request.resource.data.lastMovementId)`;
      const get = `getAfter(${mvPath}).data`;
      const op = mv.signed ? '+' : mv.sign > 0 ? '+' : '-';
      const guard = mv.signed ? `${get}.${mv.amount} != 0` : `${get}.${mv.amount} > 0`;
      out += `
    // ${p}_${c}.${field} += ${mv.sign > 0 ? '+' : '-'} ${p}_${mv.coll}.${mv.amount}, and only from a document created in this same batch.
    function ${fn}(id) {
      return request.resource.data.keys().hasAny(['lastMovementId', 'lastMovementKind'])
        && request.resource.data.lastMovementKind == '${mv.kind}'
        && request.resource.data.lastMovementId is string
        && request.resource.data.lastMovementId.size() > 0
        && !exists(${mvPath})
        && getAfter(${mvPath}) != null
        && ${get}.${mv.owner} == id
        && ${get}.${mv.amount} is number
        && ${guard}
        && request.resource.data.${field} == resource.data.${field} ${op} ${get}.${mv.amount};
    }`;
      locks.push({ c, fn, mv });
      out += '\n';
    });
    if (r.money.createLocked) {
      const mv = r.money.movements[0];
      const mvPath = `/databases/$(database)/documents/${p}_${mv.coll}/$(request.resource.data.lastMovementId)`;
      const get = `getAfter(${mvPath}).data`;
      out += `
    // On create the field must be zero, or equal to a movement created in the same batch.
    function lockCreate_${p}_${c}(id) {
      return request.resource.data.${field} == 0
        || (request.resource.data.keys().hasAny(['lastMovementId'])
            && request.resource.data.lastMovementId is string
            && request.resource.data.lastMovementId.size() > 0
            && !exists(${mvPath})
            && getAfter(${mvPath}) != null
            && ${get}.${mv.owner} == id
            && ${get}.${mv.amount} > 0
            && request.resource.data.${field} == ${get}.${mv.amount});
    }`;
      out += '\n';
    }
  }

  // المستخدمون والأدوار والإعدادات طبقة حساب وإدارة، محميّة بصلاحيات الدور، مش بيانات عملاء.
  const accountLayer = ['users', 'roles', 'meta'];
  for (const [c, r] of Object.entries(s.collections)) {
    const scoped = !accountLayer.includes(c);
    const docOk = scoped ? ` && canDoc${F}(resource.data)` : '';
    const newOk = scoped ? ` && request.resource.data.keys().hasAny(['storeId']) && member${F}(request.resource.data.storeId)` : '';
    const lines = [`      allow read: if can${F}(${q(r.view)})${docOk};`];
    if (r.money) {
      const create = r.create && r.create !== 'none'
        ? `      allow create: if can${F}(${q(r.create)})${newOk}${r.money.createLocked ? ` && lockCreate_${p}_${c}(id)` : ` && request.resource.data.${r.money.field} == 0`}${r.createGuard ? ` && ${r.createGuard}` : ''};`
        : '      allow create: if false;';
      lines.push(create);
      const upd = [];
      if (r.update && r.update !== 'none') upd.push(`(can${F}(${q(r.update)}) && same${F}(${q(r.money.field)}))`);
      for (const l of locks.filter((x) => x.c === c)) upd.push(`(${one(F, l.mv.perm)} && request.resource.data.get('lastMovementKind', '') == ${q(l.mv.kind)} && ${l.fn}(id))`);
      if (r.restoreable) upd.push(`restoreOpen${F}()`);
      lines.push(upd.length ? `      allow update: if (${upd.join('\n        || ')})${scoped ? ` && canDoc${F}(resource.data) && canDoc${F}(request.resource.data)` : ''};` : '      allow update: if false;');
    } else {
    lines.push(r.create && r.create !== 'none'
      ? `      allow create: if (${perms(F, r.create)})${newOk}${r.createGuard ? ` && ${r.createGuard}` : ''};`
      : '      allow create: if false;');
    const upd = [];
    if (r.update && r.update !== 'none') upd.push(`can${F}(${q(r.update)})`);
    for (const l of r.limited ?? []) upd.push(`(can${F}(${q(l.perm)}) && changed(${JSON.stringify(l.keys).replace(/"/g, "'")}))`);
    if (r.restoreable) upd.push(`restoreOpen${F}()`);
    lines.push(upd.length ? `      allow update: if (${upd.join(' || ')})${scoped ? ` && canDoc${F}(resource.data) && canDoc${F}(request.resource.data)` : ''};` : '      allow update: if false;');
    }
    // حذف السجلات التجريبية متاح لمن يملك إعدادات النظام، حتى يستطيع العميل تنظيف العرض التجريبي،
    // بينما تبقى السجلات الحقيقية (خصوصاً الفواتير والمدفوعات) غير قابلة للحذف.
    const demoDel = `(resource.data.demo == true && can${F}('settings.edit'))`;
    lines.push(r.delete && r.delete !== 'none'
      ? `      allow delete: if (can${F}(${q(r.delete)}) || ${demoDel})${docOk};`
      : `      allow delete: if ${demoDel}${docOk};`);
    out += `    match /${p}_${c}/{id} {\n${lines.join('\n')}\n    }\n`;
  }
}

out += `
    // ============ demo collections (portfolio demos: dashboard, pos, clinic) ============
    // Explicit names only - no wildcard, so a collection added later can never inherit
    // access by accident. These nine hold demo data only: every name and phone in them is a
    // placeholder (مريض تجريبي / عميل تجريبي / 01000000001), never a real person.
    // Reads are public so the demos keep working without a login; writes still need a user.
    // Never add a collection holding real customer or patient data to this list.
`;
for (const c of cfg.demoCollections) {
  out += `    match /${c}/{doc} { allow read: if true; allow write: if request.auth != null; }\n`;
}
out += `  }
}
`;

writeFileSync(new URL('./firestore.rules', import.meta.url), out);
console.log('wrote firestore.rules', out.length, 'bytes');
