import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../data/seedData';
import { buildSharedSnapshotForRelative, generateInviteCode } from './relativeShare';

test('generateInviteCode produces uppercase APT-XXXX-XXXX format', () => {
  const code = generateInviteCode();
  assert.match(code, /^APT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('buildSharedSnapshotForRelative strictly strips disallowed sections', () => {
  const db = createSeedDatabase(false);
  const snapshot = buildSharedSnapshotForRelative(db, {
    id: 'share-1',
    name: 'Елена',
    relation: 'дочь',
    invite_code: 'APT-TEST-1234',
    permissions: {
      schedule: 'view',
      pharmacy: 'none',
      courses: 'none',
      health: 'none',
    },
    created_at: new Date().toISOString(),
  });

  // Schedule allowed -> courses & logs included, health stripped
  assert.ok(Array.isArray(snapshot.courses));
  assert.ok(Array.isArray(snapshot.intake_logs));
  assert.equal(snapshot.profile, undefined);
  assert.equal(snapshot.health_diary, undefined);
  assert.equal(snapshot.medical_conditions, undefined);

  // Full pharmacy stock hidden (only course-referenced meds with zeroed stock)
  assert.ok(snapshot.medications && snapshot.medications.every((m) => m.quantity_current === 0));
  assert.ok(!snapshot.medications?.some((m) => m.id === 'med-paracetamol'));
});

test('buildSharedSnapshotForRelative includes full health & pharmacy when granted', () => {
  const db = createSeedDatabase(false);
  const snapshot = buildSharedSnapshotForRelative(db, {
    id: 'share-2',
    name: 'Дмитрий',
    relation: 'сын',
    invite_code: 'APT-FULL-9999',
    permissions: {
      schedule: 'edit',
      pharmacy: 'view',
      courses: 'edit',
      health: 'view',
    },
    created_at: new Date().toISOString(),
  });

  assert.ok(snapshot.profile?.name);
  assert.ok(Array.isArray(snapshot.health_diary));
  assert.ok(Array.isArray(snapshot.medical_conditions));
  assert.equal(snapshot.medications?.length, db.medications.length);
  assert.ok(snapshot.medications?.some((m) => m.id === 'med-paracetamol' && m.quantity_current > 0));
});
