import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailySchedule,
  calculateAdherencePercent,
  calculateStockForecast,
  checkDoubleIntakeRisk,
  computePrnStockDeduction,
  computeSnoozedTime,
  crossCheckPrescriptionWithPharmacy,
  getCourseDayProgress,
  getExpiryInfo,
  getPeriodForTime,
  getPrnDoseConfig,
} from './scheduleEngine';
import type { Course, IntakeLog, Medication } from '../types/models';

const sampleMed: Medication = {
  id: 'm1',
  name: 'Амлодипин',
  inn: 'Амлодипин (Amlodipine)',
  dosage: '5 мг',
  form_type: 'tablet_round',
  color_primary: '#FFFFFF',
  has_score_line: true,
  quantity_current: 10,
  quantity_total: 30,
  unit: 'табл.',
  expiry_date: '2027-06-01',
  indications: 'давление',
  simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
  created_at: '2026-01-01T00:00:00Z',
};

const sampleCourse: Course = {
  id: 'c1',
  medication_id: 'm1',
  dose_amount: 1,
  dose_text: '1 таблетка',
  meal_relation: 'after_meal',
  times: ['08:00', '20:00'],
  days_of_week: [1, 2, 3, 4, 5, 6, 7],
  start_date: '2026-12-20',
  end_date: '2026-12-29',
  is_critical: true,
  is_active: true,
};

test('getPeriodForTime classifies morning, day, evening, and night', () => {
  assert.equal(getPeriodForTime('08:00'), 'morning');
  assert.equal(getPeriodForTime('13:30'), 'day');
  assert.equal(getPeriodForTime('19:00'), 'evening');
  assert.equal(getPeriodForTime('22:15'), 'night');
});

test('buildDailySchedule builds sorted doses with matching log status', () => {
  const logs: IntakeLog[] = [
    {
      id: 'l1',
      course_id: 'c1',
      medication_id: 'm1',
      scheduled_at: '2026-12-24T08:00',
      taken_at: '2026-12-24T08:05:00Z',
      status: 'taken',
    },
  ];
  const schedule = buildDailySchedule([sampleCourse], [sampleMed], logs, '2026-12-24');
  assert.equal(schedule.length, 2);
  assert.equal(schedule[0].status, 'taken');
  assert.equal(schedule[1].status, 'pending');
});

test('getExpiryInfo classifies ok, expiring_soon, and expired correctly', () => {
  assert.equal(getExpiryInfo('2026-12-10', '2026-12-24', 60).status, 'expired');
  assert.equal(getExpiryInfo('2027-01-20', '2026-12-24', 60).status, 'expiring_soon');
  assert.equal(getExpiryInfo('2028-01-01', '2026-12-24', 60).status, 'ok');
});

test('checkDoubleIntakeRisk flags recently taken dose within protection window', () => {
  const nowMs = Date.parse('2026-12-24T08:10:00Z');
  const log: IntakeLog = {
    id: 'l1',
    course_id: 'c1',
    medication_id: 'm1',
    scheduled_at: '2026-12-24T08:00',
    taken_at: '2026-12-24T08:06:00Z',
    status: 'taken',
  };
  const check = checkDoubleIntakeRisk(log, nowMs);
  assert.equal(check.isRecentTaken, true);
  assert.equal(check.minutesAgo, 4);
});

test('getCourseDayProgress computes day count and percent', () => {
  const prog = getCourseDayProgress(sampleCourse, '2026-12-24');
  assert.equal(prog.currentDay, 5);
  assert.equal(prog.totalDays, 10);
  assert.equal(prog.percent, 50);
});

test('crossCheckPrescriptionWithPharmacy separates available non-expired meds from to-buy items', () => {
  const expiredMed: Medication = {
    ...sampleMed,
    id: 'm2',
    name: 'Ибупрофен',
    inn: 'Ибупрофен',
    expiry_date: '2026-01-01',
  };
  const res = crossCheckPrescriptionWithPharmacy(
    [
      {
        name: 'Норваск',
        inn: 'Amlodipine',
        dosage: '5 мг',
        dose_text: '1 таб.',
        times_per_day: 1,
        suggested_times: ['08:00'],
        meal_relation: 'after_meal',
        duration_days: 30,
        confidence: 0.95,
      },
      {
        name: 'Ибупрофен',
        inn: 'Ибупрофен',
        dosage: '400 мг',
        dose_text: '1 таб.',
        times_per_day: 2,
        suggested_times: ['09:00', '21:00'],
        meal_relation: 'after_meal',
        duration_days: 5,
        confidence: 0.9,
      },
    ],
    [sampleMed, expiredMed],
    '2026-12-24',
  );
  assert.equal(res.available.length, 1);
  assert.equal(res.toBuy.length, 1);
  assert.ok(res.toBuy[0].reason.includes('истёк'));
});

test('calculateAdherencePercent computes taken ratio accurately', () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const logs: IntakeLog[] = [
    { id: '1', course_id: 'c1', medication_id: 'm1', scheduled_at: '2026-12-23T08:00:00Z', status: 'taken' },
    { id: '2', course_id: 'c1', medication_id: 'm1', scheduled_at: '2026-12-23T20:00:00Z', status: 'taken' },
    { id: '3', course_id: 'c1', medication_id: 'm1', scheduled_at: '2026-12-24T08:00:00Z', status: 'taken' },
    { id: '4', course_id: 'c1', medication_id: 'm1', scheduled_at: '2026-12-22T20:00:00Z', status: 'skipped' },
  ];
  assert.equal(calculateAdherencePercent(logs, 7, now), 75);
});

test('calculateStockForecast classifies empty, critical, soon, ok, and unused stock', () => {
  const empty = calculateStockForecast({ id: 'm1', quantity_current: 0, unit: 'табл.' }, [sampleCourse], '2026-12-24');
  assert.equal(empty.urgency, 'empty');
  assert.equal(empty.daysLeft, 0);

  // sampleCourse takes 2 tablets/day (08:00 & 20:00)
  const critical = calculateStockForecast({ id: 'm1', quantity_current: 4, unit: 'табл.' }, [sampleCourse], '2026-12-24');
  assert.equal(critical.urgency, 'critical');
  assert.equal(critical.daysLeft, 2);

  const soon = calculateStockForecast({ id: 'm1', quantity_current: 10, unit: 'табл.' }, [sampleCourse], '2026-12-24');
  assert.equal(soon.urgency, 'soon');
  assert.equal(soon.daysLeft, 5);

  const ok = calculateStockForecast({ id: 'm1', quantity_current: 30, unit: 'табл.' }, [sampleCourse], '2026-12-24');
  assert.equal(ok.urgency, 'ok');
  assert.equal(ok.daysLeft, 15);

  const unused = calculateStockForecast({ id: 'm-other', quantity_current: 12, unit: 'табл.' }, [sampleCourse], '2026-12-24');
  assert.equal(unused.urgency, 'unused');
  assert.equal(unused.daysLeft, null);
});

test('computeSnoozedTime adds 15 min to future scheduled time and chains repeated snoozes', () => {
  // Now is 04:30, dose is scheduled for 18:00 -> should snooze to 18:15 (NOT 04:45!)
  const earlyMorning = new Date(2026, 11, 29, 4, 30, 0);
  assert.equal(computeSnoozedTime('18:00', undefined, earlyMorning, 15), '18:15');
  // Clicking snooze again -> 18:30
  assert.equal(computeSnoozedTime('18:00', '18:15', earlyMorning, 15), '18:30');
  // Past scheduled time (08:00 when now is 10:10) -> now + 15 min = 10:25
  const midMorning = new Date(2026, 11, 29, 10, 10, 0);
  assert.equal(computeSnoozedTime('08:00', undefined, midMorning, 15), '10:25');
});

test('getPrnDoseConfig and computePrnStockDeduction prevent wiping out a bottle on 1 spray', () => {
  const nazivin: Medication = {
    ...sampleMed,
    id: 'm-naz',
    name: 'Називин',
    form_type: 'spray',
    quantity_current: 1,
    quantity_total: 1,
    unit: 'флак.',
  };
  const sprayCfg = getPrnDoseConfig(nazivin);
  assert.equal(sprayCfg.doseUnit, 'впрыск.');
  assert.equal(sprayCfg.isContainerUnit, true);
  // 1 or 2 sprays must NOT deduct 1 whole bottle!
  assert.equal(computePrnStockDeduction(nazivin, 1), 0);
  assert.equal(computePrnStockDeduction(nazivin, 2), 0);

  // Regular tablets DO deduct the exact tablet count
  const tabCfg = getPrnDoseConfig(sampleMed);
  assert.equal(tabCfg.doseUnit, 'табл.');
  assert.equal(tabCfg.isContainerUnit, false);
  assert.equal(computePrnStockDeduction(sampleMed, 1.5), 1.5);
});
