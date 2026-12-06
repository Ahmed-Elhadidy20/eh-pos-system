// Generates firestore.rules for the shared Firebase project (clinic + POS systems).
// Run: node gen-rules.mjs   (from the repo root, next to rules.config.json)
// Firestore rules cannot concatenate strings inside a path, so every system gets its own
// function block with literal collection paths (okP/canP for possys, okC/canC for clinicsys).
import { readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./rules.config.json', import.meta.url)));
const q = (s) => "'" + s + "'";
const perms = (F, v) => (Array.isArray(v) ? v.map((x) => `can${F}(${q(x)})`).join(' || ') : `can${F}(${q(v)})`);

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
      allow write: if docId == 'counters' ? ok${F}() : can${F}('settings.edit');
    }
`;
  for (const [c, r] of Object.entries(s.collections)) {
    const lines = [`      allow read: if can${F}(${q(r.view)});`];
    lines.push(r.create && r.create !== 'none'
      ? `      allow create: if ${perms(F, r.create)};`
      : '      allow create: if false;');
    const upd = [];
    if (r.update && r.update !== 'none') upd.push(`can${F}(${q(r.update)})`);
    for (const l of r.limited ?? []) upd.push(`(can${F}(${q(l.perm)}) && changed(${JSON.stringify(l.keys).replace(/"/g, "'")}))`);
    lines.push(upd.length ? `      allow update: if ${upd.join(' || ')};` : '      allow update: if false;');
    // حذف السجلات التجريبية متاح لمن يملك إعدادات النظام، حتى يستطيع العميل تنظيف العرض التجريبي،
    // بينما تبقى السجلات الحقيقية (خصوصاً الفواتير والمدفوعات) غير قابلة للحذف.
    const demoDel = `(resource.data.demo == true && can${F}('settings.edit'))`;
    lines.push(r.delete && r.delete !== 'none'
      ? `      allow delete: if can${F}(${q(r.delete)}) || ${demoDel};`
      : `      allow delete: if ${demoDel};`);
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
