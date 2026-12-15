import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Firestore rules enforce Eight Pillars invariants across all blueprint collections', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf-8');

  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /match \/admins\/\{userId\}/);
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /match \/private\/\{docId\}/);
  assert.match(rules, /match \/workspaces\/\{userId\}/);
  assert.match(rules, /match \/shared_operations\/\{workspaceId\}/);
  assert.match(rules, /function isValidSharedOperations\(data, workspaceId\)/);
  assert.match(rules, /workspaceId == 'dkt_ethiopia_main'/);
  assert.match(rules, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly/);
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);
});
