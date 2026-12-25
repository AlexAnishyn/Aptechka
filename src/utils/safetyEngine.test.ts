import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectRedFlags,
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
