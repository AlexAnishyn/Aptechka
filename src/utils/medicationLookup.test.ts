import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  lookupMedicationOffline,
  normalizeAvailableForms,
  parseScheduleVoiceInput,
} from './medicationLookup';

describe('medicationLookup — autonomous form detection, available forms, and meaning search', () => {
  it('detects Nurofen/Ibuprofen primary form and offers multiple available market forms', () => {
    const res = lookupMedicationOffline('Нурофен');
    assert.equal(res.category, 'medication');
    assert.equal(res.form_type, 'tablet_oval');
    assert.equal(res.matched_by_meaning, false);
    assert.ok(res.available_forms.length >= 3, 'Expected at least 3 available forms for Нурофен');
    assert.ok(res.available_forms.includes('tablet_oval'));
    assert.ok(res.available_forms.includes('capsule'));
    assert.ok(res.available_forms.includes('syrup'));
    assert.equal(res.unit, 'табл.');
  });

  it('recognizes Анальгин and Креатин accurately in offline pharmacopoeia', () => {
    const analgin = lookupMedicationOffline('Анальгин');
    assert.equal(analgin.category, 'medication');
    assert.equal(analgin.name, 'Анальгин');
    assert.ok(analgin.inn.toLowerCase().includes('метамизол'));
    assert.equal(analgin.dosage, '500 мг');
    assert.equal(analgin.form_type, 'tablet_round');

    const creatine = lookupMedicationOffline('Креатин');
    assert.equal(creatine.name.toLowerCase().includes('креатин'), true);
    assert.ok(creatine.dosage.includes('5 г') || creatine.dosage_options.includes('5 г'));
    assert.ok(creatine.available_forms.includes('sachet'));
  });

  it('detects natural remedies (Чай с мёдом) with herbal/infusion available forms and preparation note', () => {
    const res = lookupMedicationOffline('Чай с мёдом и лимоном');
    assert.equal(res.category, 'natural_remedy');
    assert.equal(res.form_type, 'infusion');
    assert.ok(res.available_forms.includes('infusion'));
    assert.ok(res.available_forms.includes('herbs'));
    assert.ok(res.preparation_note && res.preparation_note.length > 10);
  });

  it('resolves meaning/symptom queries ("от кашля", "от головы", "для сна") autonomously', () => {
    const cough = lookupMedicationOffline('от кашля');
    assert.equal(cough.matched_by_meaning, true);
    assert.equal(cough.form_type, 'syrup');
    assert.ok(cough.available_forms.includes('syrup'));
    assert.ok(cough.available_forms.includes('tablet_round'));

    const head = lookupMedicationOffline('от головы');
    assert.equal(head.matched_by_meaning, true);
    assert.equal(head.category, 'medication');
    assert.ok(head.name.toLowerCase().includes('ибупрофен'));
    assert.ok(head.available_forms.length >= 2);

    const sleep = lookupMedicationOffline('для сна');
    assert.equal(sleep.matched_by_meaning, true);
    assert.equal(sleep.category, 'natural_remedy');
    assert.equal(sleep.form_type, 'infusion');
    assert.ok(sleep.available_forms.includes('drops'));
  });

  it('normalizes available_forms always starting with primary form_type and filtering invalid values', () => {
    const forms = normalizeAvailableForms('spray', ['invalid_form', 'drops', 'spray'], 'medication');
    assert.equal(forms[0], 'spray');
    assert.ok(forms.includes('drops'));
    assert.ok(!forms.includes('invalid_form' as never));
  });

  it('parses spoken Russian schedule phrases with name, dosage, times, and meal relation', () => {
    const parsed = parseScheduleVoiceInput('Креатин 5 г утром в 8:30 и вечером в 20:00 после еды');
    assert.ok(parsed.name.toLowerCase().includes('креатин'));
    assert.equal(parsed.dosage, '5 г');
    assert.deepEqual(parsed.times, ['08:30', '20:00']);
    assert.equal(parsed.mealRelation, 'after_meal');
  });
});
