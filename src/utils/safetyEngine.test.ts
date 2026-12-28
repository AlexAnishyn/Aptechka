import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectRedFlags,
  evaluateFullScheduleSafety,
  evaluateMedicationSafety,
  normalizeInnKey,
} from './safetyEngine';

test('normalizeInnKey maps Russian and Latin brand/INN names to canonical key', () => {
  assert.equal(normalizeInnKey('Нурофен (Ибупрофен)'), 'ibuprofen');
  assert.equal(normalizeInnKey('Ibuprofen'), 'ibuprofen');
  assert.equal(normalizeInnKey('Амлодипин (Amlodipine)'), 'amlodipine');
});

test('evaluateMedicationSafety detects INN duplicates across different brands', () => {
  const alerts = evaluateMedicationSafety([
    { name: 'Нурофен Экспресс', inn: 'Ибупрофен (Ibuprofen)' },
    { name: 'Ибупрофен Форте', inn: 'Ibuprofen' },
  ]);
  const dup = alerts.find((a) => a.category === 'inn_duplicate');
  assert.ok(dup, 'Expected INN duplicate alert');
  assert.equal(dup.severity, 'critical');
});

test('evaluateMedicationSafety detects NSAID + Aspirin interaction and grapefruit food rule', () => {
  const alerts = evaluateMedicationSafety([
    { name: 'Кардиомагнил', inn: 'Ацетилсалициловая кислота (Aspirin)' },
    { name: 'Ибупрофен', inn: 'Ибупрофен (Ibuprofen)' },
    { name: 'Амлодипин', inn: 'Амлодипин (Amlodipine)' },
  ]);
  assert.ok(
    alerts.some((a) => a.category === 'interaction' && a.severity === 'critical'),
    'Expected critical interaction between ibuprofen and aspirin',
  );
  assert.ok(
    alerts.some((a) => a.category === 'food_alcohol' && a.title.includes('грейпфрут')),
    'Expected grapefruit warning for amlodipine',
  );
});

test('detectRedFlags catches chest pain, breathing distress, stroke symptoms, and BP >= 180/110', () => {
  const chest = detectRedFlags('У меня сильная боль в груди и трудно дышать');
  assert.equal(chest.isEmergency, true);
  assert.ok(chest.reasons.length >= 2);

  const highBp = detectRedFlags('Измерила давление 190/115, кружится голова');
  assert.equal(highBp.isEmergency, true);

  const normalBp = detectRedFlags('Давление 128/80, чувствую себя хорошо');
  assert.equal(normalBp.isEmergency, false);
});

test('evaluateMedicationSafety detects natural remedy interactions (flaxseed, garlic, St. Johns wort)', () => {
  const flaxAlerts = evaluateMedicationSafety([
    { name: 'Семена льна', inn: 'Семена льна (Flaxseed)' },
    { name: 'Амлодипин', inn: 'Амлодипин (Amlodipine)' },
  ]);
  assert.ok(
    flaxAlerts.some((a) => a.id === 'flaxseed-absorption' && a.severity === 'warning'),
    'Expected flaxseed absorption interval warning with Amlodipine',
  );

  const garlicAlerts = evaluateMedicationSafety([
    { name: 'Чеснок', inn: 'Чеснок (Garlic)' },
    { name: 'Кардиомагнил', inn: 'Ацетилсалициловая кислота (Aspirin)' },
  ]);
  assert.ok(
    garlicAlerts.some((a) => a.id === 'garlic-blood-thinners' && a.severity === 'warning'),
    'Expected garlic + aspirin blood-thinning warning',
  );

  const stJohnsAlerts = evaluateMedicationSafety([
    { name: 'Зверобой', inn: 'Зверобой продырявленный' },
    { name: 'Аторвастатин', inn: 'Аторвастатин (Atorvastatin)' },
  ]);
  assert.ok(
    stJohnsAlerts.some((a) => a.id === 'st-johns-wort-meds' && a.severity === 'critical'),
    'Expected critical St. Johns wort + Atorvastatin interaction',
  );
});

test('evaluateFullScheduleSafety checks time-spacing, tea with honey tips, diagnoses, and allergies', () => {
  // 1. Tea with honey scheduled at 08:30 right next to Amlodipine at 08:30 + Diabetes diagnosis
  const alerts = evaluateFullScheduleSafety({
    entries: [
      {
        medication: { name: 'Амлодипин', inn: 'Амлодипин (Amlodipine)', category: 'medication' },
        times: ['08:30'],
      },
      {
        medication: { name: 'Чай с мёдом', inn: 'Чай + Мёд (Tea + Honey)', category: 'natural_remedy' },
        times: ['08:30', '17:00'],
      },
    ],
    conditions: [{ name: 'Сахарный диабет 2 типа', icd_code: 'E11', status: 'chronic' }],
    member: { allergies: 'Нет', chronic_conditions: '' },
  });

  assert.ok(
    alerts.some((a) => a.id.startsWith('timing-tea-') && a.severity === 'warning'),
    'Expected time-spacing warning when tea with honey coincides with medication',
  );
  assert.ok(
    alerts.some((a) => a.id.startsWith('diag-diabetes-honey-') && a.severity === 'warning'),
    'Expected diabetes glucose warning for honey',
  );
  assert.ok(
    alerts.some((a) => a.id.startsWith('tip-tea-honey-') && a.severity === 'info'),
    'Expected practical care tip for tea with honey',
  );

  // 2. Honey allergy in profile -> critical alert
  const allergyAlerts = evaluateFullScheduleSafety({
    entries: [
      {
        medication: { name: 'Чай с мёдом', inn: 'Чай + Мёд', category: 'natural_remedy' },
        times: ['10:00'],
      },
    ],
    member: { allergies: 'Аллергия на мёд и пыльцу', chronic_conditions: '' },
  });
  assert.ok(
    allergyAlerts.some((a) => a.id.startsWith('allergy-honey-') && a.severity === 'critical'),
    'Expected critical allergy alert when member is allergic to honey',
  );

  // 3. Flaxseed at 08:00 too close to Amlodipine at 08:30 (30 min gap < 90 min)
  const flaxTiming = evaluateFullScheduleSafety({
    entries: [
      {
        medication: { name: 'Амлодипин', inn: 'Amlodipine', category: 'medication' },
        times: ['08:30'],
      },
      {
        medication: { name: 'Семена льна', inn: 'Flaxseed', category: 'natural_remedy' },
        times: ['08:00'],
      },
    ],
  });
  assert.ok(
    flaxTiming.some((a) => a.id.startsWith('timing-flax-') && a.description.includes('30 мин')),
    'Expected exact 30 min spacing conflict for flaxseed and Amlodipine',
  );
});

test('evaluateFullScheduleSafety uses single-profile lifestyle_notes and age for personalized advice', () => {
  const alerts = evaluateFullScheduleSafety({
    entries: [
      {
        medication: { name: 'Эутирокс', inn: 'Левотироксин (Levothyroxine)', category: 'medication' },
        times: ['07:30'],
      },
      {
        medication: { name: 'Ибупрофен', inn: 'Ибупрофен (Ibuprofen)', category: 'medication' },
        times: ['14:00'],
      },
    ],
    member: {
      birth_year: 1955,
      sex: 'female',
      allergies: 'Нет',
      chronic_conditions: '',
      lifestyle_notes: 'Каждое утро пью крепкий кофе',
    },
  });

  assert.ok(
    alerts.some((a) => a.id.startsWith('profile-coffee-')),
    'Expected coffee absorption spacing alert from lifestyle_notes',
  );
  assert.ok(
    alerts.some((a) => a.id === 'profile-age-nsaid'),
    'Expected 65+ NSAID caution alert from birth_year',
  );
});

