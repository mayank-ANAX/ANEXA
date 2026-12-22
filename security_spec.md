# Firestore Security Spec

## Data Invariants
1. **Default Deny**: Every unspecified path in Firestore denies all reads and writes.
2. **PII Isolation**: `/users/{userId}` contains `email` and is readable/writable strictly by `request.auth.uid == userId` with verified email (`email_verified == true`).
3. **Master Gate Ownership**: `/users/{userId}/artifacts/{artifactId}` requires both matching path `userId == request.auth.uid`, existing parent `/users/{userId}` doc, and `ownerId == request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `userId`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Lock**: Once an artifact's `status` is `'deleted'`, no further updates are permitted.
6. **Strict Schema & Bounds**: Every string enforces `.size()` limits, every ID matches `^[a-zA-Z0-9_\-]+$`, `downloadUrl` must start with `https://`, `sizeBytes` is bounded `1..26214400` (25 MB), and shadow/extra keys are rejected.

## Dirty Dozen Attack Payloads (All Must Fail with `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/u1`
2. Authenticated user `u2` reading `/users/u1` (PII theft)
3. Unverified email user creating `/users/u1`
4. Shadow field injection `{ ..., "isAdmin": true }` on `/users/u1` create
5. Identity spoofing `{ ..., "ownerId": "u1" }` by user `u2` on `/users/u2/artifacts/a1`
6. Orphaned artifact create when `/users/u1` parent document does not exist
7. Malicious ID poisoning `/users/u1/artifacts/` with 500-char or invalid-char ID
8. `javascript:` URI in `downloadUrl` instead of `https://`
9. Oversized `sizeBytes: 999999999` or negative `sizeBytes: -5`
10. Client-forged `createdAt` timestamp not equal to `request.time`
11. Mutating immutable `ownerId` or `createdAt` during update
12. Updating an artifact whose `status` is already `'deleted'`
