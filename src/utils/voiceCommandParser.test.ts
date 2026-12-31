import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTodayVoiceCommand } from './voiceCommandParser';
import type { Course, Medication, ScheduledDoseItem } from '../types/models';

const sampleMed: Medication = {
  id: 'm-aml',
  name: 'Амлодипин',
  inn: 'Амлодипин (Amlodipine)',
  dosage: '5 мг',
  form_type: 'tablet_round',
  color_primary: '#FFFFFF',
  has_score_line: true,
  quantity_current: 20,
  quantity_total: 30,
  unit: 'табл.',
  expiry_date: '2028-06-01',
  indications: 'давление',
  simple_guide: { purpose: '', with_food: '', avoid: '', see_doctor: '' },
  created_at: '2026-01-01T00:00:00Z',
};

const sampleCourse: Course = {
  id: 'c-aml',
  medication_id: 'm-aml',
  dose_amount: 1,
  dose_text: '1 таблетка',
  meal_relation: 'after_meal',
  times: ['08:30'],
  days_of_week: [1, 2, 3, 4, 5, 6, 7],
  start_date: '2026-12-01',
  is_critical: true,
  is_active: true,
};

const todaySchedule: ScheduledDoseItem[] = [
  {
    key: 'c-aml__2026-12-26__08:30',
    course: sampleCourse,
    medication: sampleMed,
    time: '08:30',
    scheduled_at: '2026-12-26T08:30',
    period: 'morning',
    status: 'pending',
  },
];

test('parseTodayVoiceCommand handles taking a whole period', () => {
  const cmd = parseTodayVoiceCommand('Выпил утренние таблетки', todaySchedule);
  assert.deepEqual(cmd, { kind: 'take_period', period: 'morning', label: 'утренние' });
});

test('parseTodayVoiceCommand handles taking a named medication', () => {
  const cmd = parseTodayVoiceCommand('Принял Амлодипин', todaySchedule);
  assert.deepEqual(cmd, {
    kind: 'take_medication',
    medicationName: 'Амлодипин',
    doseKey: 'c-aml__2026-12-26__08:30',
  });
});

test('parseTodayVoiceCommand handles logging blood pressure and SpO2', () => {
  const bpCmd = parseTodayVoiceCommand('Давление 130 на 80, пульс 70', todaySchedule);
  assert.equal(bpCmd.kind, 'log_vital');
  if (bpCmd.kind === 'log_vital') {
    assert.equal(bpCmd.vital.type, 'bp');
    assert.equal(bpCmd.vital.value_primary, 130);
    assert.equal(bpCmd.vital.value_secondary, 80);
    assert.equal(bpCmd.vital.pulse, 70);
  }

  const spo2Cmd = parseTodayVoiceCommand('Кислород 98', todaySchedule);
  assert.equal(spo2Cmd.kind, 'log_vital');
  if (spo2Cmd.kind === 'log_vital') {
    assert.equal(spo2Cmd.vital.type, 'spo2');
    assert.equal(spo2Cmd.vital.value_primary, 98);
  }
});

test('parseTodayVoiceCommand handles schedule queries, stock, navigation, and universal assistant questions', () => {
  const query = parseTodayVoiceCommand('Что пить вечером?', todaySchedule);
  assert.deepEqual(query, { kind: 'query_schedule', period: 'evening' });

  const stockAll = parseTodayVoiceCommand('Сколько осталось лекарств?', todaySchedule);
  assert.deepEqual(stockAll, { kind: 'query_stock', medicationQuery: undefined });

  const stockSpecific = parseTodayVoiceCommand('Сколько осталось Амлодипина?', todaySchedule);
  assert.equal(stockSpecific.kind, 'query_stock');
  if (stockSpecific.kind === 'query_stock') {
    assert.ok(stockSpecific.medicationQuery?.includes('амлодипин'));
  }

  const nav = parseTodayVoiceCommand('Открой аптечку', todaySchedule);
  assert.equal(nav.kind, 'navigate');
  if (nav.kind === 'navigate') {
    assert.equal(nav.target, 'pharmacy');
  }

  const assistant = parseTodayVoiceCommand('Можно ли пить кофе с моими лекарствами?', todaySchedule);
  assert.equal(assistant.kind, 'ask_assistant');
});

test('parseTodayVoiceCommand matches natural remedies like Семена льна and Чеснок', () => {
  const naturalSchedule: ScheduledDoseItem[] = [
    ...todaySchedule,
    {
      key: 'c-flax__2026-12-26__08:00',
      course: { ...sampleCourse, id: 'c-flax', medication_id: 'm-flax' },
      medication: {
        ...sampleMed,
        id: 'm-flax',
        name: 'Семена льна',
        inn: 'Семена льна (Flaxseed)',
        form_type: 'herbs',
        category: 'natural_remedy',
      },
      time: '08:00',
      scheduled_at: '2026-12-26T08:00',
      period: 'morning',
      status: 'pending',
    },
    {
      key: 'c-garlic__2026-12-26__19:00',
      course: { ...sampleCourse, id: 'c-garlic', medication_id: 'm-garlic' },
      medication: {
        ...sampleMed,
        id: 'm-garlic',
        name: 'Чеснок',
        inn: 'Чеснок (Garlic)',
        form_type: 'food_remedy',
        category: 'natural_remedy',
      },
      time: '19:00',
      scheduled_at: '2026-12-26T19:00',
      period: 'evening',
      status: 'pending',
    },
  ];

  const flaxCmd = parseTodayVoiceCommand('Выпил лён', naturalSchedule);
  assert.deepEqual(flaxCmd, {
    kind: 'take_medication',
    medicationName: 'Семена льна',
    doseKey: 'c-flax__2026-12-26__08:00',
  });

  const garlicCmd = parseTodayVoiceCommand('Съел чеснок', naturalSchedule);
  assert.deepEqual(garlicCmd, {
    kind: 'take_medication',
    medicationName: 'Чеснок',
    doseKey: 'c-garlic__2026-12-26__19:00',
  });
});

test('parseTodayVoiceCommand routes remaining-intake questions to query_schedule, NOT stock', () => {
  assert.deepEqual(parseTodayVoiceCommand('Сколько осталось принять?', todaySchedule), {
    kind: 'query_schedule',
    period: undefined,
  });

  assert.deepEqual(parseTodayVoiceCommand('Сколько осталось выпить сегодня', todaySchedule), {
    kind: 'query_schedule',
    period: undefined,
  });

  assert.deepEqual(parseTodayVoiceCommand('Сколько таблеток осталось принять вечером?', todaySchedule), {
    kind: 'query_schedule',
    period: 'evening',
  });

  assert.deepEqual(parseTodayVoiceCommand('Что осталось выпить на сегодня?', todaySchedule), {
    kind: 'query_schedule',
    period: undefined,
  });
});

test('parseTodayVoiceCommand handles snooze commands and routes symptoms & general questions to assistant', () => {
  const snooze = parseTodayVoiceCommand('Отложи Амлодипин на 15 минут', todaySchedule);
  assert.deepEqual(snooze, {
    kind: 'snooze_medication',
    medicationName: 'Амлодипин',
    doseKey: 'c-aml__2026-12-26__08:30',
  });

  const symptomQ = parseTodayVoiceCommand('Что выпить от головной боли?', todaySchedule);
  assert.equal(symptomQ.kind, 'ask_assistant');

  const generalQ = parseTodayVoiceCommand('Сколько минут варить гречку?', todaySchedule);
  assert.equal(generalQ.kind, 'ask_assistant');
});
