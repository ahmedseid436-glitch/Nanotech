# Security Specification — DKT Ethiopia Operations Dashboard

## 1. Data Invariants
1. **Identity Integrity**: Every `/users/{userId}`, `/users/{userId}/private/{docId}`, and `/workspaces/{userId}` document must belong to `request.auth.uid == userId`, with `uid`/`ownerId` equal to `request.auth.uid` and verified email (`request.auth.token.email_verified == true`).
2. **No Self-Assigned Admin Privileges**: Users creating their own `/users/{userId}` document may only set `role == 'member'` (or `'viewer'`). Role escalation to `'admin'` is forbidden from client writes.
3. **PII Isolation**: User email is stored exclusively in `/users/{userId}/private/info` and is readable/writable only by the owning UID or verified admin (`ahmedseid436@gmail.com` or `/admins/{uid}`).
4. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must match `request.time`.
5. **Bounded Payloads**: All strings, maps, and arrays have strict `.size()` bounds; `isValidId()` restricts document IDs to `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).
6. **Shared Operations Sync**: `/shared_operations/dkt_ethiopia_main` allows single-doc reads by verified users (`isVerifiedUser()`), denies blanket collection `list`, and permits writes only from verified admins or `member` profiles (`viewer`/SMT read-only profiles cannot write).

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/{uid}`, `/workspaces/{uid}`, or `/shared_operations/dkt_ethiopia_main`.
2. Unverified email (`email_verified: false`) attempting create/update on `/workspaces/{uid}` or `/shared_operations/dkt_ethiopia_main`.
3. User A attempting to read User B's `/users/{userB}/private/info` (PII leak).
4. User A attempting to list `/users`, `/workspaces`, or `/shared_operations` without ownership boundary.
5. Self-escalation: User creating `/users/{uid}` with `role: "admin"`.
6. Role tampering: User updating `/users/{uid}` to change `role` from `"member"` to `"admin"`.
7. Shadow field injection: Creating `/workspaces/{uid}` or `/shared_operations/dkt_ethiopia_main` with extra field `isSuperAdmin: true`.
8. Ownership spoofing: Creating `/workspaces/{uid}` with `ownerId: "other-uid"`.
9. Client-forged timestamp: Creating/updating with `updatedAt` != `request.time`.
10. Immortal field mutation: Updating `createdAt`, `workspaceId`, or `ownerId`.
11. Resource poisoning: Using a >128 char or special-character document ID, or `displayName` > 120 chars, or `completedTaskIds` > 30 items, or `skus`/`orders` > 50 items.
12. Read-only `viewer` or direct client write to `/admins/{uid}` or `/shared_operations/dkt_ethiopia_main` attempting unauthorized mutation.
