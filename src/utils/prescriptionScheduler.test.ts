import test from 'node:test';
import assert from 'node:assert/strict';
import type { Course, Medication } from '../types/models';
import { buildSmartPrescriptionTimes } from './prescriptionScheduler';

const meds: Medication[] = [
  {
    id: 'm-aml',
    name: 'Амлодипин',
    inn: 'Амлодипин',
    dosage: '5 мг',
    form_type: 'tablet_round',
    color_primary: '#FFFFFF',
    has_score_line: true,
    quantity_current: 20,
    quantity_total: 30,
    unit: 'табл.',
    expiry_date: '2027-12-01',
    indications: 'Давление',
    simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
    created_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'm-eut',
    name: 'Эутирокс',
    inn: 'Левотироксин натрия',
    dosage: '50 мкг',
    form_type: 'tablet_round',
    color_primary: '#FFFFFF',
    has_score_line: true,
    quantity_current: 50,
    quantity_total: 100,
    unit: 'табл.',
    expiry_date: '2027-12-01',
    indications: 'Щитовидная железа',
    simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
    created_at: '2026-01-01T00:00:00Z',
  },
];

const existingCourses: Course[] = [
  {
    id: 'c1',
    medication_id: 'm-aml',
    dose_amount: 1,
    dose_text: '1 табл.',
    meal_relation: 'after_meal',
    times: ['09:00'],
    days_of_week: [1, 2, 3, 4, 5, 6, 7],
    start_date: '2026-12-01',
    is_critical: true,
    is_active: true,
  },
  {
    id: 'c2',
    medication_id: 'm-eut',
    dose_amount: 1,
    dose_text: '1 табл.',
    meal_relation: 'before_meal',
    times: ['07:30'],
    days_of_week: [1, 2, 3, 4, 5, 6, 7],
    start_date: '2026-12-01',
    is_critical: true,
    is_active: true,
  },
];

test('buildSmartPrescriptionTimes separates sorbents/flaxseed by at least 2 hours from pills', () => {
  const res = buildSmartPrescriptionTimes(
    { name: 'Смекта', inn: 'Диосмектит', times: ['09:00'], meal_relation: 'anytime' },
    existingCourses,
    meds,
  );
  assert.notEqual(res.times[0], '09:00');
  assert.ok(res.adjustments.length >= 1);
  const [h, m] = res.times[0].split(':').map(Number);
  const mins = h * 60 + m;
  assert.ok(Math.abs(mins - 9 * 60) >= 120, `Expected >=120 min separation, got ${res.times[0]}`);
});

test('buildSmartPrescriptionTimes separates calcium/iron by 3 hours from L-thyroxine', () => {
  const res = buildSmartPrescriptionTimes(
    { name: 'Кальций D3', inn: 'Кальция карбонат', times: ['08:00'], meal_relation: 'with_meal' },
    existingCourses,
    meds,
  );
  const [h, m] = res.times[0].split(':').map(Number);
  const mins = h * 60 + m;
  assert.ok(Math.abs(mins - (7 * 60 + 30)) >= 180, `Expected >=180 min from 07:30, got ${res.times[0]}`);
  assert.ok(res.adjustments.length >= 1);
});

test('buildSmartPrescriptionTimes keeps non-conflicting medications at their prescribed time', () => {
  const res = buildSmartPrescriptionTimes(
    { name: 'Витамин D3', inn: 'Колекальциферол', times: ['13:00'], meal_relation: 'with_meal' },
    existingCourses,
    meds,
  );
  assert.deepEqual(res.times, ['13:00']);
  assert.equal(res.adjustments.length, 0);
});
