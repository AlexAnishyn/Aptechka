import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAutoBackupFileName, formatBackupBytes } from './autoBackup';

test('buildAutoBackupFileName creates dated and timestamped JSON filename', () => {
  const name = buildAutoBackupFileName(new Date('2026-12-27T10:00:00Z'));
  assert.match(name, /^aptechka-backup-2026-12-27_\d{2}-\d{2}\.json$/);
});

test('formatBackupBytes formats bytes, kilobytes, and megabytes cleanly in Russian', () => {
  assert.equal(formatBackupBytes(0), '0 Б');
  assert.equal(formatBackupBytes(512), '512 Б');
  assert.equal(formatBackupBytes(4096), '4.0 КБ');
  assert.equal(formatBackupBytes(2 * 1024 * 1024), '2.00 МБ');
});
