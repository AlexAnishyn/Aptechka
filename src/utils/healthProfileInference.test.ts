import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Course, FamilyMember, HealthDiaryEntry, MedicalCondition, Medication } from '../types/models';
import {
  buildScheduleInferenceSignature,
  getConditionDismissKey,
  inferHealthProfileOffline,
} from './healthProfileInference';

const BASE_MEMBER: FamilyMember = {
  id: 'member-self',
  name: 'Иван',
  relation: 'self',
  birth_year: 1962,
  chronic_conditions: '',
  allergies: '',
  lifestyle_notes: 'Пью кофе утром',
  avatar_color: '#2B7A62',
  created_at: '2026-01-01T00:00:00Z',
};

function makeMed(overrides: Partial<Medication>): Medication {
  return {
    id: 'med-1',
    name: 'Аторвастатин',
    inn: 'Аторвастатин (Atorvastatin)',
    dosage: '20 мг',
    form_type: 'tablet_oval',
    color_primary: '#F5D76E',
    has_score_line: false,
    quantity_current: 20,
    quantity_total: 30,
    unit: 'табл.',
    expiry_date: '2027-12-01',
    indications: 'Холестерин',
    simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeCourse(medId: string, id = 'course-1'): Course {
  return {
    id,
    member_id: 'member-self',
    medication_id: medId,
    dose_amount: 1,
    dose_text: '1 таблетка',
    meal_relation: 'after_meal',
    times: ['21:00'],
    days_of_week: [1, 2, 3, 4, 5, 6, 7],
    start_date: '2026-01-01',
    is_critical: true,
    is_active: true,
  };
}

describe('healthProfileInference — careful automatic enrichment from active schedules', () => {
  it('infers clinically supported health areas from active medication courses', () => {
    const meds: Medication[] = [
      makeMed({ id: 'm-statin', name: 'Аторвастатин', inn: 'Atorvastatin' }),
      makeMed({ id: 'm-ppi', name: 'Омепразол', inn: 'Omeprazole', form_type: 'capsule' }),
      makeMed({ id: 'm-metf', name: 'Метформин', inn: 'Metformin' }),
    ];
    const courses: Course[] = [
      makeCourse('m-statin', 'c1'),
      makeCourse('m-ppi', 'c2'),
      makeCourse('m-metf', 'c3'),
    ];

    const res = inferHealthProfileOffline({
      courses,
      medications: meds,
      diaryEntries: [],
      existingConditions: [],
      dismissedKeys: [],
      member: BASE_MEMBER,
    });

    const icds = res.newConditions.map((c) => c.icd_code);
    assert.ok(icds.includes('E78'), 'Expected dyslipidemia E78 from Atorvastatin');
    assert.ok(icds.includes('K29'), 'Expected gastric protection K29 from Omeprazole');
    assert.ok(icds.includes('E11'), 'Expected glucose control E11 from Metformin');
    assert.ok(res.newConditions.every((c) => c.inferred_from.length > 0));
    const forbidden = /\bИИ\b|алгоритм|нейросет/i;
    assert.ok(
      res.newConditions.every((c) => !forbidden.test(c.notes) && !forbidden.test(c.name)),
      'User-facing condition text must never mention AI or algorithms',
    );
    assert.ok(
      !forbidden.test(res.careFocusSummary || ''),
      'careFocusSummary must never mention AI or algorithms',
    );
  });

  it('never re-adds a condition whose key was dismissed by the user or already exists', () => {
    const meds = [
      makeMed({ id: 'm-statin', name: 'Аторвастатин', inn: 'Atorvastatin' }),
      makeMed({ id: 'm-aml', name: 'Амлодипин', inn: 'Amlodipine' }),
    ];
    const courses = [makeCourse('m-statin', 'c1'), makeCourse('m-aml', 'c2')];
    const existing: MedicalCondition[] = [
      {
        id: 'cond-1',
        member_id: 'member-self',
        name: 'Гипертония II степени',
        icd_code: 'I10',
        status: 'chronic',
        source: 'manual',
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    const dismissedKeys = [getConditionDismissKey({ name: 'Контроль холестерина', icd_code: 'E78' })];

    const res = inferHealthProfileOffline({
      courses,
      medications: meds,
      diaryEntries: [],
      existingConditions: existing,
      dismissedKeys,
      member: BASE_MEMBER,
    });

    assert.equal(res.newConditions.length, 0);
  });

  it('enriches lifestyle notes carefully for scheduled natural remedies and flags repeated elevated BP readings', () => {
    const meds = [
      makeMed({
        id: 'm-tea',
        name: 'Чай с мёдом',
        inn: 'Натуральный напиток',
        category: 'natural_remedy',
        form_type: 'infusion',
      }),
    ];
    const courses = [makeCourse('m-tea', 'c-tea')];
    const diary: HealthDiaryEntry[] = [
      { id: 'd1', type: 'bp', value_primary: 148, value_secondary: 94, note: '', recorded_at: '2026-12-28T08:00:00Z' },
      { id: 'd2', type: 'bp', value_primary: 144, value_secondary: 92, note: '', recorded_at: '2026-12-27T08:00:00Z' },
    ];

    const res = inferHealthProfileOffline({
      courses,
      medications: meds,
      diaryEntries: diary,
      existingConditions: [],
      dismissedKeys: [],
      member: BASE_MEMBER,
    });

    assert.ok(res.lifestyleNoteAddition?.includes('Чай с мёдом'));
    assert.ok(res.newConditions.some((c) => c.icd_code === 'I10'));

    const sig1 = buildScheduleInferenceSignature(courses, meds, diary);
    const sig2 = buildScheduleInferenceSignature(courses, meds, diary);
    assert.equal(sig1, sig2);
  });
});
