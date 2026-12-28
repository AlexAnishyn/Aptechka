import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDoseTextForForm, lookupMedicationOffline } from './medicationLookup';

test('lookupMedicationOffline recognizes known pharmacy medications with exact dosages & units', () => {
  const magne = lookupMedicationOffline('Магне B6');
  assert.equal(magne.form_type, 'tablet_oval');
  assert.equal(magne.unit, 'табл.');
  assert.ok(magne.dosage_options.length >= 2);
  assert.equal(magne.category, 'medication');
  assert.ok(magne.simple_guide.with_food.length > 10);

  const vitD = lookupMedicationOffline('Аквадетрим');
  assert.equal(vitD.form_type, 'drops');
  assert.equal(vitD.unit, 'кап.');
  assert.equal(vitD.default_dose_amount, 4);
});

test('lookupMedicationOffline infers syrup, spray, drops, ointment, and natural remedies from name keywords', () => {
  const syrup = lookupMedicationOffline('Сироп Доктор Мом');
  assert.equal(syrup.form_type, 'syrup');
  assert.equal(syrup.unit, 'мл');
  assert.equal(syrup.default_dose_amount, 5);

  const spray = lookupMedicationOffline('Спрей Аквалор');
  assert.equal(spray.form_type, 'spray');
  assert.equal(spray.unit, 'доз');

  const tea = lookupMedicationOffline('Чай с мёдом и лимоном');
  assert.equal(tea.form_type, 'infusion');
  assert.equal(tea.category, 'natural_remedy');
  assert.equal(tea.unit, 'стак.');
});

test('lookupMedicationOffline extracts explicit dosage typed in medication name', () => {
  const custom = lookupMedicationOffline('Лозартан 100 мг');
  assert.equal(custom.dosage, '100 мг');
  assert.ok(custom.dosage_options.includes('100 мг'));
});

test('formatDoseTextForForm adapts wording to medication form', () => {
  assert.equal(formatDoseTextForForm(1, 'tablet_round', '5 мг'), '1 таблетка (5 мг)');
  assert.equal(formatDoseTextForForm(0.5, 'tablet_round', '50 мг'), '0,5 таблеток (50 мг)');
  assert.equal(formatDoseTextForForm(5, 'syrup', '5 мл'), '5 мл');
  assert.equal(formatDoseTextForForm(15, 'drops'), '15 капель');
});
