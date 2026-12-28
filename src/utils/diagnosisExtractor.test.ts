import assert from 'node:assert/strict';
import test from 'node:test';
import { extractDiagnosesOffline } from './diagnosisExtractor';
import { correctDiagnosisSpeech } from './speechMedicalCorrector';

test('correctDiagnosisSpeech fixes heavily garbled Russian medical dictation', () => {
  const fixed = correctDiagnosisSpeech('у меня гипиртания фтарой степени и астиахандроз');
  assert.match(fixed, /гипертония/i);
  assert.match(fixed, /второй/i);
  assert.match(fixed, /остеохондроз/i);
});

test('extractDiagnosesOffline recognizes mispronounced hypertension stage II and osteochondrosis', () => {
  const res = extractDiagnosesOffline('гипиртания фтарой стипени и астиахандроз');
  const codes = res.diagnoses.map((d) => d.icd_code);
  assert.ok(codes.includes('I10'), 'expected I10 hypertension');
  assert.ok(codes.includes('M42'), 'expected M42 osteochondrosis');
  const htn = res.diagnoses.find((d) => d.icd_code === 'I10');
  assert.equal(htn?.name, 'Артериальная гипертензия II ст.');
});

test('extractDiagnosesOffline recognizes garbled diabetes, asthma, gastritis, pyelonephritis, and cholecystitis', () => {
  const res = extractDiagnosesOffline(
    'сахарны деабет, бронхиальна асма, гастрет, пилонефрит и халицистит с панкреатидом',
  );
  const codes = new Set(res.diagnoses.map((d) => d.icd_code));
  assert.ok(codes.has('E11'), 'expected E11 diabetes');
  assert.ok(codes.has('J45'), 'expected J45 asthma');
  assert.ok(codes.has('K29'), 'expected K29 gastritis');
  assert.ok(codes.has('N18'), 'expected N18 pyelonephritis');
  assert.ok(codes.has('K81'), 'expected K81 cholecystitis');
  assert.ok(codes.has('K86'), 'expected K86 pancreatitis');
});

test('extractDiagnosesOffline handles hypothyroidism, gout, arrhythmia and allergy together', () => {
  const res = extractDiagnosesOffline(
    'врач эндокринолог поставил гипатириоз, подакра и аретмия, аллергия на пенициллин',
  );
  const codes = new Set(res.diagnoses.map((d) => d.icd_code));
  assert.ok(codes.has('E03'), 'expected E03 hypothyroidism');
  assert.ok(codes.has('M10'), 'expected M10 gout');
  assert.ok(codes.has('I48'), 'expected I48 arrhythmia');
  assert.ok(res.allergies.some((a) => a.toLowerCase().includes('пенициллин')));
});
