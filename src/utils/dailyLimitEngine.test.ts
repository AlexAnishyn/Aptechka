import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateDailyLimit, parseDosageMg } from './dailyLimitEngine';
import type { IntakeLog, Medication } from '../types/models';

const makeMed = (id: string, name: string, inn: string, dosage: string): Medication => ({
  id,
  name,
  inn,
  dosage,
  form_type: 'tablet_round',
  color_primary: '#FFFFFF',
  has_score_line: true,
  quantity_current: 20,
  quantity_total: 20,
  unit: 'табл.',
  expiry_date: '2028-06-01',
  indications: '',
  simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
  created_at: '2026-01-01T00:00:00Z',
});

test('parseDosageMg extracts mg and converts grams to mg', () => {
  assert.equal(parseDosageMg('500 мг'), 500);
  assert.equal(parseDosageMg('0,5 г'), 500);
  assert.equal(parseDosageMg('75 mg'), 75);
  assert.equal(parseDosageMg('10 000 ЕД'), null);
});

test('evaluateDailyLimit aggregates shared active ingredient across different brands and respects 24h window', () => {
  const nowMs = Date.parse('2026-12-26T18:00:00Z');
  const ibuprofen1 = makeMed('m-ibu', 'Ибупрофен', 'Ибупрофен (Ibuprofen)', '400 мг');
  const nurofen = makeMed('m-nur', 'Нурофен Экспресс', 'Ибупрофен (Ibuprofen)', '400 мг');
  const allMeds = [ibuprofen1, nurofen];

  const logs: IntakeLog[] = [
    {
      id: 'l-old',
      course_id: 'prn',
      medication_id: 'm-ibu',
      scheduled_at: '2026-12-25T10:00:00Z',
      taken_at: '2026-12-25T10:00:00Z', // > 24h ago, must be ignored
      status: 'taken',
    },
    {
      id: 'l-1',
      course_id: 'prn',
      medication_id: 'm-ibu',
      scheduled_at: '2026-12-26T08:00:00Z',
      taken_at: '2026-12-26T08:00:00Z',
      status: 'taken',
    },
    {
      id: 'l-2',
      course_id: 'prn',
      medication_id: 'm-nur',
      scheduled_at: '2026-12-26T14:00:00Z',
      taken_at: '2026-12-26T14:00:00Z',
      status: 'taken',
    },
  ];

  // 2 of 3 doses (800 of 1200 mg) -> caution (1 remaining)
  const caution = evaluateDailyLimit({
    medication: ibuprofen1,
    allMedications: allMeds,
    intakeLogs: logs,
    nowMs,
  });
  assert.equal(caution.takenDoses24h, 2);
  assert.equal(caution.takenMg24h, 800);
  assert.equal(caution.maxDoses24h, 3);
  assert.equal(caution.remainingDoses, 1);
  assert.equal(caution.level, 'caution');

  // Add 3rd dose -> limit_reached (1200 of 1200 mg)
  const limitReached = evaluateDailyLimit({
    medication: ibuprofen1,
    allMedications: allMeds,
    intakeLogs: [
      ...logs,
      {
        id: 'l-3',
        course_id: 'prn',
        medication_id: 'm-nur',
        scheduled_at: '2026-12-26T17:30:00Z',
        taken_at: '2026-12-26T17:30:00Z',
        status: 'taken',
      },
    ],
    nowMs,
  });
  assert.equal(limitReached.takenDoses24h, 3);
  assert.equal(limitReached.takenMg24h, 1200);
  assert.equal(limitReached.remainingDoses, 0);
  assert.equal(limitReached.level, 'limit_reached');
});

test('evaluateDailyLimit reports safe when no recent doses exist', () => {
  const paracetamol = makeMed('m-para', 'Парацетамол', 'Парацетамол (Paracetamol)', '500 мг');
  const status = evaluateDailyLimit({
    medication: paracetamol,
    allMedications: [paracetamol],
    intakeLogs: [],
    nowMs: Date.parse('2026-12-26T18:00:00Z'),
  });
  assert.equal(status.level, 'safe');
  assert.equal(status.takenDoses24h, 0);
  assert.equal(status.maxDoses24h, 8);
  assert.equal(status.maxMg24h, 4000);
});
