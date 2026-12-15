# Security Specification — Aplikacja Krawiecka (Szycie+)

## 1. Data Invariants & Master Source of Truth

1. **Identity & Store Kiosk Boundary**: Active store catalogs, formulas, and saved projects (`/stores/{storeId}/projects`) support per-store kiosk reads (and strictly schema-validated kiosk project creation with `createdBy == 'kiosk'` when `active == true`). All catalog/formula writes, project updates/archives/deletes, user profiles, and admin operations require authentication (`email_verified == true` for Google admin accounts).
2. **Admin Bootstrap & Registry**: An administrator is either the bootstrapped project owner (`baluch.arek@gmail.com` with `email_verified == true`) or a UID present in `/admins/{uid}`. Users can NEVER self-assign `admin` or `store` roles.
3. **Store Master Gate**: Every subcollection under `/stores/{storeId}` (`members`, `products`, `formulas`, `projects`) validates parent store existence via `get(/databases/$(database)/documents/stores/$(storeId))` and enforces either store membership synchronously or `active == true` where kiosk access is explicitly enabled.
4. **Tiered Identity Updates**:
   - Regular `users/{uid}` updates only allow the owner to update `displayName` and `updatedAt` (never `role` or `assignedStoreId`).
   - Store editors (`role == 'store'`) can modify store products, formulas, and service prices, EXCEPT on `category == 'opcjeceny'` where only an `admin` may alter `nazwa` (preserving original `update_opcjeceny.php` business rules).
   - `SavedProject` updates, archiving, and deletions are restricted to authenticated store staff / admins; documents become immutable once `status == 'archived'` unless overridden by an `admin`.
5. **PII Isolation**: User emails live exclusively in `/users/{uid}/private/info` readable/writable only by `isOwner(uid)` or `isAdmin()`.
6. **Zero Raw HTML Storage**: `SavedProject` stores strictly typed `formData` and bounded `lineItems` (max 30 entries) instead of raw HTML, eliminating Stored XSS.
7. **Temporal & Immutable Fields**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on every write. `storeId`, `ownerId`, `createdBy`, `uid`, and `category` are immutable after creation.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` (e.g., `existing().storeId == storeId`) combined with RBAC (`isStoreMember(storeId)`) or `isActiveStore(storeId)` so cross-store collection scraping is impossible.

---

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Unauthenticated Product Read / Write** (`GET/POST /stores/store-038/products/p1` with `auth == null`) — reproduces legacy PHP Broken Access Control bug; must be denied.
2. **Email Spoofing Attack** (`auth = { uid: 'evil', email: 'baluch.arek@gmail.com', email_verified: false }`) — attempting admin read/write on `/stores` without verified email; must be denied.
3. **Self-Assigned Admin Role Escalation** (`CREATE /users/u1` with `{ uid: 'u1', displayName: 'Hacker', role: 'admin', ... }`) — must be denied because self-registration forces `role == 'viewer'`.
4. **Role Escalation via Profile Update** (`UPDATE /users/u1` changing `role` from `'viewer'` to `'admin'`) — blocked by `affectedKeys().hasOnly(['displayName', 'updatedAt'])`.
5. **Shadow / Ghost Field Injection** (`CREATE /stores/store-038/products/p1` adding `{ isVerified: true }` or `{ discountOverride: 99 }`) — blocked by strict `keys().hasOnly(...)`.
6. **PII Blanket Read Attack** (`GET /users/victimUid/private/info` by another signed-in user `attackerUid`) — blocked by `isOwner(uid) || isAdmin()`.
7. **Cross-Store Product Tampering (IDOR)** (`UPDATE /stores/store-075/products/p1` by member of `store-038`) — blocked by Master Gate membership check on `store-075`.
8. **Tiered Permission Violation on `opcjeceny`** (`UPDATE /stores/store-038/products/opt1` where `category == 'opcjeceny'`, store editor attempting to rename `nazwa`) — blocked because store editors may only update `['referencja', 'cena', 'updatedAt', 'updatedBy']`.
9. **ID Poisoning / Denial of Wallet** (`CREATE /stores/store-038/products/<1500-char-id>` or `opis` > 300 chars) — blocked by `isValidId()` and `.size()` guards.
10. **Unbounded Array / Value Poisoning on SavedProject** (`CREATE /stores/store-038/projects/pr1` with 35 `lineItems` or `orderNumber: 'ABC123'` or `totalAmount: 'free'`) — blocked by `isValidProject()`.
11. **Timestamp Forgery / Backdating** (`CREATE /stores/store-038/projects/pr1` with client-forged `createdAt` != `request.time`) — blocked by Temporal Integrity check.
12. **Terminal State Mutation** (`UPDATE /stores/store-038/projects/pr1` where `existing().status == 'archived'` by a non-admin store user) — blocked by Terminal State Locking (`existing().status != 'archived'`).
