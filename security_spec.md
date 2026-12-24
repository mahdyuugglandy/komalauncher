# KOMA Launcher Website — Firestore Security Spec

## Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`email`) and are strictly readable only by the profile owner or a verified admin.
2. Regular users cannot self-assign or escalate `role` to `ADMIN`, nor modify `uid`, `email`, or `createdAt`.
3. Admin status is verified solely via `request.auth.token.email_verified == true` + bootstrapped owner email (`baharlomohamadmahdi@gmail.com`) OR an existing document in `/admins/{request.auth.uid}`.
4. Public catalogs (`/releases`, `/news`, `/settings/status`) contain zero PII, are publicly readable, and writable exclusively by verified admins.
5. All timestamps (`createdAt`, `updatedAt`) must equal `request.time` on write and `createdAt`/`authorUid` are immutable after creation.
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string and list field has an explicit size bound.

## Dirty Dozen Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated `create` on `/releases/rel-1-0-1`.
2. Authenticated non-admin `create` on `/releases/rel-1-0-1`.
3. Authenticated non-admin `update` on `/news/news-koma-1-0`.
4. Authenticated non-admin `update` on `/settings/status` (`maintenance: true`).
5. Self-privilege escalation on `/users/{uid}` `create` with `role: "ADMIN"`.
6. Self-privilege escalation on `/users/{uid}` `update` changing `role` to `"ADMIN"`.
7. Shadow field injection on `/users/{uid}` `update` adding `isVerified: true`.
8. Unverified email spoofing: `email: "baharlomohamadmahdi@gmail.com"`, `email_verified: false` writing `/releases/rel-9-9-9`.
9. Non-owner `get` or `list` on `/users` (PII scraping).
10. Client-forged `createdAt` timestamp on `/releases` `create` not equal to `request.time`.
11. `downloadUrl: "javascript:alert(1)"` failing URL regex `^https?://.+`.
12. Poisoned document ID (`../admin` or `>128` chars) on `/releases/{releaseId}`.
