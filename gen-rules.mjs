// Generates firestore.rules for the shared Firebase project (clinic + POS systems).
// Run: node gen-rules.mjs   (from the repo root, next to rules.config.json)
import { readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('./rules.config.json', import.meta.url)));
const q = (s) => `'${s}'`;
const permExpr = (p, v) => (Array.isArray(v) ? v.map((x) => `can(${q(p)}, ${q(x)})`).join(' || ') : `can(${q(p)}, ${q(v)})`);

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

    // An active profile for this system.
    function ok(p) {
      return signedIn() && (isOwner() ||
        (exists(/databases/$(database)/documents/$(p)_users/$(request.auth.uid)) &&
         get(/databases/$(database)/documents/$(p)_users/$(request.auth.uid)).data.active == true));
    }
    function role(p) {
      return get(/databases/$(database)/documents/$(p)_users/$(request.auth.uid)).data.role;
    }
    // Holds permission "perm" in this system (role perms live in <prefix>_roles).
    function can(p, perm) {
      return ok(p) && (isOwner() || role(p) == 'admin' ||
        (exists(/databases/$(database)/documents/$(p)_roles/$(role(p))) &&
         perm in get(/databases/$(database)/documents/$(p)_roles/$(role(p))).data.perms));
    }
    function isAdmin(p) { return ok(p) && (isOwner() || role(p) == 'admin'); }
    // True when an update only touches the listed top-level fields.
    function changed(keys) { return request.resource.data.diff(resource.data).affectedKeys().hasOnly(keys); }
`;

for (const s of cfg.systems) {
  const p = s.prefix;
  out += `
    // ======================= ${p} =======================
    match /${p}_users/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid || can(${q(p)}, 'users.view');
      // The owner signs in for the first time and creates their own admin profile.
      allow create: if isAdmin(${q(p)}) ||
        (request.auth.uid == uid && isOwner() && request.resource.data.role == 'admin' && request.resource.data.active == true);
      allow update: if isAdmin(${q(p)}) || (request.auth.uid == uid && changed(['name', 'phone']));
      allow delete: if isAdmin(${q(p)});
    }
    match /${p}_roles/{roleId} {
      allow read: if ok(${q(p)});
      allow create: if can(${q(p)}, 'users.edit') || (isAdmin(${q(p)}) && request.resource.data.system == true);
      allow update, delete: if can(${q(p)}, 'users.edit');
    }
    match /${p}_meta/{docId} {
      allow read: if ok(${q(p)});
      allow write: if docId == 'counters' ? ok(${q(p)}) : can(${q(p)}, 'settings.edit');
    }
`;
  for (const [c, r] of Object.entries(s.collections)) {
    const lines = [`      allow read: if can(${q(p)}, ${q(r.view)});`];
    lines.push(r.create && r.create !== 'none'
      ? `      allow create: if ${permExpr(p, r.create)};`
      : '      allow create: if false;');
    const upd = [];
    if (r.update && r.update !== 'none') upd.push(`can(${q(p)}, ${q(r.update)})`);
    for (const l of r.limited ?? []) upd.push(`(can(${q(p)}, ${q(l.perm)}) && changed(${JSON.stringify(l.keys).replace(/"/g, "'")}))`);
    lines.push(upd.length ? `      allow update: if ${upd.join(' || ')};` : '      allow update: if false;');
    lines.push(r.delete && r.delete !== 'none'
      ? `      allow delete: if can(${q(p)}, ${q(r.delete)});`
      : '      allow delete: if false;');
    out += `    match /${p}_${c}/{id} {\n${lines.join('\n')}\n    }\n`;
  }
}

out += `
    // ============ legacy demo collections (earlier single-page demos) ============
    // Public read, any signed-in user may write. Deliberately does not match the
    // new "possys_"/"clinicsys_" collections (see the regex above).
    match /{col}/{doc} {
      allow read: if col.matches(${q(cfg.legacyRegex)});
      allow write: if request.auth != null && col.matches(${q(cfg.legacyRegex)});
    }
  }
}
`;
writeFileSync(new URL('./firestore.rules', import.meta.url), out);
console.log('wrote firestore.rules', out.length, 'bytes');
