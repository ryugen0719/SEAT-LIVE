# SEAT LIVE Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Teacher-Student Role Separation**: Only authenticated, email-verified teachers (`request.auth.token.email_verified == true`) can create classrooms, create events, advance event status, edit attendance (strictly during `SETUP`), resolve battles, or write final seat assignments.
2. **Attendance Lock**: Once an event transitions out of `SETUP`, attendance (`PRESENT` / `ABSENT`) cannot be modified.
3. **Absent Student Privacy**: Student clients can NEVER read participant documents where `attendance == 'ABSENT'`.
4. **Duplicate Join Prevention**: A student can claim a `PRESENT` participant slot only when `existing().uid == null` and the event is not `COMPLETED` or `CANCELLED`. If another device tries to claim an already-bound student, it may only submit a `RECONNECT_REQUESTED` request (setting `reconnectRequestedUid == request.auth.uid`), which requires explicit host teacher approval.
5. **Private Preferences**: `events/{eventId}/preferences/{prefId}` documents can only be read by the event host (`hostUid`) or the submitting student (`resource.data.uid == request.auth.uid`), and written only during `PREFERENCE_1` (round 1) or `PREFERENCE_2` (round 2) by a bound `PRESENT` participant.
6. **Private & Immutable RPS Choices**: `events/{eventId}/battles/{battleId}/choices/{choiceId}` documents can only be read by the event host or submitter (`resource.data.uid == request.auth.uid`), can only be created once (`allow update, delete: if false`), and only during `BATTLE_1` / `BATTLE_2`.
7. **Terminal Event Immutability**: Once `events/{eventId}.status` becomes `COMPLETED` or `CANCELLED`, the event and all of its subcollections become strictly read-only.
8. **Zero Shadow Fields & Strict Size Bounds**: Every document enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, `isValidId()` on path variables, `.size()` bounds on every string/list, and `request.time` on timestamps.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Shadow Field Injection on Classroom Create**: `{ name: "2年3組", teacherUid: uid, ..., isAdmin: true }`
2. **Identity Spoofing on Classroom Create**: `{ name: "2年3組", teacherUid: "other-teacher-uid", ... }`
3. **Unverified Teacher Event Creation**: Email-unverified or anonymous user attempts to create `/events/{eventId}`.
4. **Student Mutating Event Status**: Bound student attempts `update` on `/events/{eventId}` setting `status: "COMPLETED"`.
5. **Post-Completion Tampering**: Host teacher attempts to update `/events/{eventId}` or `/events/{eventId}/assignments/{s1}` after `status == "COMPLETED"`.
6. **Attendance Modification After Lock**: Host teacher attempts to change `attendance: "ABSENT"` on `/events/{eventId}/participants/{s1}` while event status is `PREFERENCE_1`.
7. **Absent Student Privacy Leak**: Student attempts `get` or `list` on `/events/{eventId}/participants/{absentStudentId}` where `attendance == "ABSENT"`.
8. **Duplicate Student Hijack**: Second student device attempts to overwrite `uid` of an already-joined participant without teacher approval.
9. **Snooping Another Student's Preference**: Student B attempts `get` or `list` on Student A's `/events/{eventId}/preferences/{studentA_1}`.
10. **Late Preference Modification**: Student attempts to write a round 1 preference while event status is `BATTLE_1`.
11. **Changing Submitted RPS Hand**: Student attempts `update` on `/events/{eventId}/battles/{b1}/choices/{c1}` to switch `ROCK` to `PAPER`.
12. **Resource Poisoning via Oversized ID or String**: Attacker attempts to create a document with a 200-char ID or 100KB `displayName`.
