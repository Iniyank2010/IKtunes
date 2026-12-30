# IKtunes Firestore Security Specification

## 1. Data Invariants
- All user records live under `/users/{userId}` and are strictly private to that authenticated, email-verified user (`request.auth.uid == userId && request.auth.token.email_verified == true`).
- `ownerId` and `uid` fields must always match both the path wildcard `userId` and `request.auth.uid`, and cannot be changed on update.
- `trackId` in `/favourites/{trackId}` and `/recent/{trackId}` must match the document ID path variable and regex `^[a-zA-Z0-9_\-]+$`.
- Playlists enforce strict key allowlists (`hasAll`/`hasOnly`), bounded title (`1..60`), description (`0..180`), hex color (`^#[0-9a-fA-F]{6}$`), and bounded `trackIds` (`<= 100`, element 0 must be a string when non-empty).
- Timestamps (`createdAt`, `updatedAt`, `addedAt`, `playedAt`) must strictly equal `request.time`.
- `createdAt` on playlists is immutable across updates.
- List queries enforce `resource.data.ownerId == request.auth.uid` alongside path ownership.
- Default-deny catch-all closes all unlisted paths.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read to `/users/u1/playlists/p1` -> DENIED
2. Cross-user read by `u2` to `/users/u1/playlists/p1` -> DENIED
3. Unverified email write (`email_verified: false`) to `/users/u1/favourites/trk-01` -> DENIED
4. Identity spoofing: `u1` creates playlist with `ownerId: "u2"` -> DENIED
5. Shadow field injection: `u1` creates playlist with extra `{ isAdmin: true }` -> DENIED
6. Path/ID poisoning: `u1` creates playlist with 200-char ID or spaces -> DENIED
7. Type/size poisoning: `u1` updates playlist `name` to a 200-char string or number -> DENIED
8. Unbounded array poisoning: `u1` writes `trackIds` with 150 entries -> DENIED
9. Array element type poisoning: `u1` writes `trackIds: [123]` -> DENIED
10. Timestamp tampering: `u1` creates playlist with client date instead of `request.time` -> DENIED
11. Immutable field mutation: `u1` modifies `createdAt` or `ownerId` on update -> DENIED
12. Blank/unscoped cross-user list query on `/users/u1/recent` by `u2` -> DENIED
