import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Security Rule Contract Verification against security_spec.md ("Dirty Dozen").
 * Verifies that every structural invariant, blueprint check, PII split,
 * and terminal-state lock is explicitly present in firestore.rules.
 */
test('firestore.rules enforces all Eight Pillars and Dirty Dozen invariants', () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');

  // Pillar 0: Default-deny safety net
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));

  // Pillar 1 & 3: ID Poisoning & Master Gate
  assert.ok(rules.includes('function isValidId(id)'));
  assert.ok(rules.includes('get(/databases/$(database)/documents/meetups/$(meetupId))'));

  // Pillar 2: Validation Blueprints & 90-char / 4..50 capacity enforcement
  assert.ok(rules.includes('data.singleTopic.size() <= 90'));
  assert.ok(rules.includes('data.maxCapacity >= 4 && data.maxCapacity <= 50'));
  assert.ok(rules.includes('data.durationMinutes >= 30 && data.durationMinutes <= 180'));

  // Pillar 4 & 5: Verified email & strict key / array bounds
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes('affectedKeys().hasOnly('));
  assert.ok(rules.includes('data.keys().hasOnly('));

  // Pillar 6: PII Split isolation
  assert.ok(rules.includes('match /private/{docId}'));

  // Pillar 7 & 8: Terminal locking + server timestamps + owner-scoped list queries
  assert.ok(rules.includes("!(existing().status in ['completed', 'cancelled'])"));
  assert.ok(rules.includes('request.time'));
  assert.ok(rules.includes('resource.data.userId == request.auth.uid'));

  // Expanded classic + focus meetup formats
  for (const fmt of ['coffee_focus', 'evening_coffee', 'tech_talk', 'build_dev', 'sports_activity']) {
    assert.ok(rules.includes(fmt), `Expected format ${fmt} in firestore.rules`);
  }
});
