# Security Specification — Nuqtat Liqa (نقطة لقاء)

## 1. Data Invariants
1. **Default-Deny Baseline:** Every Firestore path defaults to `false`; only explicitly matched collections with verified schemas are accessible.
2. **PII Split Isolation:** Contact identifiers (`email`, `phone`) live exclusively in `/users/{userId}/private/{docId}` and are readable/writable only by `request.auth.uid == userId` or a verified admin.
3. **Single-Topic & Capacity Enforcement:** Every meetup document enforces `singleTopic.size() >= 3 && singleTopic.size() <= 90`, `maxCapacity >= 4 && maxCapacity <= 50`, and `durationMinutes >= 30 && durationMinutes <= 180`.
4. **Master Gate Relational Sync:** An RSVP under `/meetups/{meetupId}/rsvps/{rsvpUserId}` cannot be created if the parent `/meetups/{meetupId}` does not exist or has terminal status (`completed` / `cancelled`), and `rsvpUserId` must equal `request.auth.uid`.
5. **Terminal State Locking:** Meetups marked `completed` or `cancelled` cannot be modified by non-admins.
6. **Immutable Ownership & Timestamps:** `hostId`/`userId`/`createdAt` cannot be modified after creation, and `createdAt`/`updatedAt` must match server `request.time`.
7. **Owner-Scoped List Enforcement:** `calmNotifications` and `users/{userId}/private` `list` queries strictly check `resource.data.userId == request.auth.uid`.
8. **Verified Identity:** Standard writes require `request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Shadow Field Injection on Profile:** `{ "displayName": "أمين", ..., "isAdmin": true }` -> Rejected by `keys().hasOnly(...)`.
2. **Unverified Email Admin Spoof:** Token `{ email: "solkanolk54@gmail.com", email_verified: false }` trying admin update -> Rejected by `email_verified == true`.
3. **PII Cross-User Read:** User B calling `get(/users/userA/private/info)` -> Rejected by `isOwner(userA)`.
4. **Oversized ID Poisoning:** Creating `/meetups/${'a'.repeat(500)}` -> Rejected by `isValidId(meetupId)` (`size() <= 128`).
5. **Single-Topic > 90 Chars:** Creating meetup with `singleTopic` of 91 chars -> Rejected by `isValidMeetup()`.
6. **Out-of-Bounds Capacity (< 4 or > 50):** Creating meetup with `maxCapacity: 2` or `maxCapacity: 100` -> Rejected by `isValidMeetup()`.
7. **Spoofed Host Identity:** User A creating meetup with `hostId: "userB"` -> Rejected by `data.hostId == request.auth.uid`.
8. **Orphaned RSVP:** Creating `/meetups/nonexistent/rsvps/userA` -> Rejected by Master Gate `get(/databases/.../meetups/nonexistent)`.
9. **Impersonated RSVP:** User A writing `/meetups/m1/rsvps/userB` -> Rejected by `isOwner(rsvpUserId) && data.userId == request.auth.uid`.
10. **Terminal State Mutation:** Host attempting to update `singleTopic` after meetup `status == 'completed'` -> Rejected by terminal lock.
11. **Client Timestamp Tampering:** Creating meetup with backdated `createdAt` instead of `request.time` -> Rejected by `data.createdAt == request.time`.
12. **Unscoped Notification Scraping:** User A listing `/calmNotifications` without `where('userId', '==', uid)` -> Rejected by `resource.data.userId == request.auth.uid`.
