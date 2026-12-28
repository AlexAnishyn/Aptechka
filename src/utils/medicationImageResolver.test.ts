import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiStyleMedicationPackSvgDataUrl,
  matchCatalogMedicationPhoto,
} from './medicationImageResolver';

test('matchCatalogMedicationPhoto resolves known Russian & Latin medications to real studio images', () => {
  assert.equal(matchCatalogMedicationPhoto('Амлодипин', 'Amlodipine'), '/assets/meds/amlodipine.jpg');
  assert.equal(matchCatalogMedicationPhoto('Кардиомагнил', ''), '/assets/meds/cardiomagnyl.jpg');
  assert.equal(matchCatalogMedicationPhoto('Омез', 'Omeprazole'), '/assets/meds/omeprazole.jpg');
  assert.equal(matchCatalogMedicationPhoto('Називин Сенситив', ''), '/assets/meds/nazivin.jpg');
  assert.equal(matchCatalogMedicationPhoto('РедкийСиропТест', 'Unknown'), null);
});

test('buildAiStyleMedicationPackSvgDataUrl produces valid SVG data URLs for all form types', () => {
  const tablet = buildAiStyleMedicationPackSvgDataUrl({
    name: 'Магне B6',
    dosage: '470 мг',
    inn: 'Магний + B6',
    formType: 'tablet_round',
  });
  const syrup = buildAiStyleMedicationPackSvgDataUrl({
    name: 'Доктор Мом',
    dosage: '5 мл',
    formType: 'syrup',
  });
  const natural = buildAiStyleMedicationPackSvgDataUrl({
    name: 'Семена льна',
    dosage: '1 ст. л.',
    formType: 'herbs',
  });

  assert.ok(tablet.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(decodeURIComponent(tablet).includes('Магне B6'));
  assert.ok(decodeURIComponent(syrup).includes('amberBottle'));
  assert.ok(decodeURIComponent(natural).includes('kraftGrad'));
});
