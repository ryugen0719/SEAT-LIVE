/**
 * Security Rules Verification Suite for SEAT LIVE (Phase 0 / Phase 5 TDD)
 * Validates static rule structure and Dirty Dozen security invariants against firestore.rules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');
const activePath = fs.existsSync(rulesPath) ? rulesPath : draftPath;
const rulesSource = fs.readFileSync(activePath, 'utf8');

test('rules use version 2 and start with default-deny catch-all', () => {
  assert.match(rulesSource, /rules_version\s*=\s*'2'/);
  assert.match(rulesSource, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
});

test('all 10 collections from firebase-blueprint.json have explicit match blocks', () => {
  const requiredMatches = [
    'match /classes/{classId}',
    'match /students/{studentId}',
    'match /joinCodes/{code}',
    'match /events/{eventId}',
    'match /participants/{studentId}',
    'match /seats/{seatId}',
    'match /preferences/{prefId}',
    'match /battles/{battleId}',
    'match /choices/{choiceId}',
    'match /assignments/{studentId}',
  ];
  for (const block of requiredMatches) {
    assert.ok(rulesSource.includes(block), `Missing match block: ${block}`);
  }
});

test('Dirty Dozen #1/#2/#12: validation blueprints enforce hasAll, hasOnly, isValidId, and string size bounds', () => {
  assert.match(rulesSource, /function isValidClassroom\(data\)/);
  assert.match(rulesSource, /function isValidSeatEvent\(data\)/);
  assert.match(rulesSource, /function isValidParticipant\(data\)/);
  assert.match(rulesSource, /function isValidPreference\(data\)/);
  assert.match(rulesSource, /function isValidBattleChoice\(data\)/);
  assert.match(rulesSource, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesSource, /id\.size\(\) <= 128/);
});

test('Dirty Dozen #3/#4/#5: teacher actions require verified email and terminal states lock updates', () => {
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /!\(getEvent\(eventId\)\.data\.status in \['COMPLETED', 'CANCELLED'\]\)/);
  assert.match(rulesSource, /!\(existing\(\)\.status in \['SETUP', 'CHECK_IN', 'COMPLETED', 'CANCELLED'\]\)/);
});

test('Dirty Dozen #6/#7/#8: attendance locked after SETUP, absent students hidden, student self-takeover strictly scoped', () => {
  assert.match(rulesSource, /getEvent\(eventId\)\.data\.status == 'SETUP'/);
  assert.match(rulesSource, /resource\.data\.attendance == 'PRESENT'/);
  assert.match(rulesSource, /existing\(\)\.uid == null/);
  assert.match(
    rulesSource,
    /existing\(\)\.uid != null[\s\S]*existing\(\)\.uid != request\.auth\.uid[\s\S]*incoming\(\)\.uid == request\.auth\.uid[\s\S]*incoming\(\)\.participantStatus == 'JOINED'[\s\S]*incoming\(\)\.reconnectRequestedUid == null/,
  );
  // Displaced device must NOT be able to update preferences after another device takes over uid
  assert.doesNotMatch(
    rulesSource,
    /existing\(\)\.uid == request\.auth\.uid && incoming\(\)\.uid == existing\(\)\.uid/,
  );
});

test('Dirty Dozen #9/#10/#11: preferences and battle choices are private and choices are immutable', () => {
  assert.match(rulesSource, /resource\.data\.uid == request\.auth\.uid/);
  assert.match(rulesSource, /match \/choices\/\{choiceId\}[\s\S]*allow update: if false;/);
  assert.match(rulesSource, /match \/choices\/\{choiceId\}[\s\S]*allow delete: if false;/);
});

test('Multi-game validation enforces strict enums and numeric bounds for cardNumber, elapsedMs, memoryScore, chickenTenths, and Rounds 1-5', () => {
  assert.match(rulesSource, /function isValidMiniGameMode\(m\)/);
  assert.match(rulesSource, /function isValidMiniGameType\(t\)/);
  assert.match(rulesSource, /function isValidRoundMiniGames\(rmg\)/);
  assert.match(rulesSource, /'CHICKEN_STOP'/);
  assert.match(rulesSource, /'UNIQUE_CARD'/);
  assert.match(rulesSource, /'QUICK_DRAW'/);
  assert.match(rulesSource, /'ODD_ONE_OUT'/);
  assert.match(rulesSource, /'PREFERENCE_3'/);
  assert.match(rulesSource, /'BATTLE_3'/);
  assert.match(rulesSource, /'PREFERENCE_5'/);
  assert.match(rulesSource, /'BATTLE_5'/);
  assert.match(rulesSource, /data\.cardNumber >= 1 && data\.cardNumber <= 8/);
  assert.match(rulesSource, /data\.elapsedMs >= 50 && data\.elapsedMs <= 60000/);
  assert.match(rulesSource, /data\.memoryScore >= 0 && data\.memoryScore <= 5/);
  assert.match(rulesSource, /data\.chickenTenths >= 0 && data\.chickenTenths <= 1300/);
});

test('SELF_ENTRY rules restrict student self-registration strictly to CHECK_IN + SELF_ENTRY + own UID and allow reconnected device preference updates', () => {
  assert.match(rulesSource, /function isValidRegistrationMode\(m\)/);
  assert.match(rulesSource, /getEvent\(eventId\)\.data\.registrationMode == 'SELF_ENTRY'/);
  assert.match(rulesSource, /incoming\(\)\.uid == request\.auth\.uid/);
  assert.match(rulesSource, /incoming\(\)\.reconnectRequestedUid == null/);
  assert.match(rulesSource, /resource == null \|\| existing\(\)\.attendance == 'PRESENT'/);
  assert.match(rulesSource, /affectedKeys\(\)\.hasOnly\(\['seatId', 'uid', 'submittedAt'\]\)/);
});
