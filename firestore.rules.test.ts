// Security rule test contract covering the Dirty Dozen payloads defined in security_spec.md.
// Intended to be run with @firebase/rules-unit-testing against the Firestore emulator.
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read of /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-user read of /users/u1 by u2 (PII isolation)', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email creating /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field injection (isAdmin: true) on /users/u1 create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Identity spoofing (ownerId: u1) by u2 on artifact create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Orphaned artifact create without parent /users/u1 doc', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'ID poisoning (>128 chars or invalid chars) on artifactId', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Non-HTTPS javascript: URI in downloadUrl', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Out-of-bounds sizeBytes (>25 MB or <=0)', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Client-forged createdAt not equal to request.time', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Mutating immutable ownerId or createdAt on update', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Updating artifact after status reached deleted', expected: 'PERMISSION_DENIED' },
] as const;
