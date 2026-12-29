import test from 'node:test';
import assert from 'node:assert/strict';
import type { HealthDiaryEntry } from '../types/models';
import {
  aggregateVitalsByPeriod,
  buildLineSeriesCoords,
  extractVitalValues,
  parseSpokenVitals,
} from './vitalsChart';

const sampleEntries: HealthDiaryEntry[] = [
  {
    id: 'e1',
    type: 'bp',
    value_primary: 130,
    value_secondary: 84,
    pulse: 72,
    spo2: 98,
    note: 'Утро',
    recorded_at: '2026-12-20T09:00:00Z',
  },
  {
    id: 'e2',
    type: 'bp',
    value_primary: 122,
    value_secondary: 78,
    pulse: 68,
    spo2: 99,
    note: 'Вечер',
    recorded_at: '2026-12-20T20:00:00Z',
  },
  {
    id: 'e3',
    type: 'bp',
    value_primary: 125,
    value_secondary: 80,
    pulse: 70,
    note: 'Днём',
    recorded_at: '2026-12-27T10:00:00Z',
  },
  {
    id: 'e4',
    type: 'spo2',
    value_primary: 97,
    note: 'Пульсоксиметр',
    recorded_at: '2026-11-15T10:00:00Z',
  },
];

test('extractVitalValues extracts BP, pulse, and SpO2 accurately', () => {
  const bp = extractVitalValues(sampleEntries[0]);
  assert.equal(bp.systolic, 130);
  assert.equal(bp.diastolic, 84);
  assert.equal(bp.pulse, 72);
  assert.equal(bp.spo2, 98);

  const ox = extractVitalValues(sampleEntries[3]);
  assert.equal(ox.systolic, undefined);
  assert.equal(ox.spo2, 97);
});

test('aggregateVitalsByPeriod averages same-day entries and supports day/week/month/year periods', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const byDay = aggregateVitalsByPeriod(sampleEntries, 'day', now);
  assert.equal(byDay.length, 2);
  assert.equal(byDay[0].systolic, 126); // avg(130, 122)
  assert.equal(byDay[0].diastolic, 81); // avg(84, 78)
  assert.equal(byDay[0].pulse, 70); // avg(72, 68)
  assert.equal(byDay[0].spo2, 99); // round(98.5)

  const byWeek = aggregateVitalsByPeriod(sampleEntries, 'week', now);
  assert.ok(byWeek.length >= 2);

  const byMonth = aggregateVitalsByPeriod(sampleEntries, 'month', now);
  assert.equal(byMonth.length, 2); // Nov + Dec

  const byYear = aggregateVitalsByPeriod(sampleEntries, 'year', now);
  assert.equal(byYear.length, 1);
  assert.equal(byYear[0].label, '2026');
});

test('buildLineSeriesCoords maps values into SVG viewport coordinates cleanly', () => {
  const now = new Date('2026-12-28T12:00:00Z');
  const buckets = aggregateVitalsByPeriod(sampleEntries, 'day', now);
  const coords = buildLineSeriesCoords(buckets, (b) => b.systolic, {
    width: 300,
    height: 150,
    padLeft: 20,
    padRight: 20,
    padTop: 10,
    padBottom: 20,
    minVal: 80,
    maxVal: 180,
  });
  assert.equal(coords.length, 2);
  assert.equal(coords[0].x, 20);
  assert.equal(coords[1].x, 280);
  assert.ok(coords[0].y >= 10 && coords[0].y <= 130);
});

test('parseSpokenVitals parses Russian voice phrases for BP, pulse, and SpO2', () => {
  const res = parseSpokenVitals('Давление 128 на 82, пульс 74, кислород 98');
  assert.equal(res.systolic, 128);
  assert.equal(res.diastolic, 82);
  assert.equal(res.pulse, 74);
  assert.equal(res.spo2, 98);
});
