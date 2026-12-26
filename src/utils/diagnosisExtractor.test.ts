import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDiagnosesOffline,
  filterNewDiagnosisCandidates,
  suggestDiagnosesFromMemberHistory,
} from './diagnosisExtractor';
import type { MedicalCondition } from '../types/models';

test('extractDiagnosesOffline parses dictated Russian diagnoses, stages, ICD-10, doctor and allergies', () => {
  const text =
    'Кардиолог Петров С.А. поставил гипертонию второй степени, хронический гастрит в ремиссии и повышенный холестерин, аллергия на пенициллин и йод';
  const res = extractDiagnosesOffline(text);

  assert.ok(res.diagnoses.some((d) => d.icd_code === 'I10' && d.name.includes('II ст.')));
  assert.ok(res.diagnoses.some((d) => d.icd_code === 'K29' && d.status === 'remission'));
  assert.ok(res.diagnoses.some((d) => d.icd_code === 'E78'));
  assert.ok(res.allergies.some((a) => a.toLowerCase().includes('пенициллин')));
  assert.equal(res.doctor_info, 'Кардиолог Петров С.А.');
});

test('extractDiagnosesOffline handles explicit custom diagnosis phrase fallback', () => {
  const res = extractDiagnosesOffline('Диагноз: нейроциркуляторная дистония.');
  assert.equal(res.diagnoses.length, 1);
  assert.equal(res.diagnoses[0].name, 'Нейроциркуляторная дистония');
});

test('extractDiagnosesOffline matches Russian accusative declensions and Cyrillic abbreviations', () => {
  const res = extractDiagnosesOffline(
    'Кардиолог поставил ишемическую болезнь сердца и остеохондроз, аллергия на йод',
  );
  assert.ok(res.diagnoses.some((d) => d.icd_code === 'I25'));
  assert.ok(res.diagnoses.some((d) => d.icd_code === 'M42'));
  assert.ok(res.allergies.some((a) => a.toLowerCase().includes('йод')));

  const abbr = extractDiagnosesOffline('У пациента АГ и ИБС');
  assert.ok(abbr.diagnoses.some((d) => d.icd_code === 'I10'));
  assert.ok(abbr.diagnoses.some((d) => d.icd_code === 'I25'));
});

test('filterNewDiagnosisCandidates prevents duplicate ICD codes or names', () => {
  const existing: MedicalCondition[] = [
    {
      id: 'c1',
      member_id: 'm1',
      name: 'Артериальная гипертензия II ст.',
      icd_code: 'I10',
      status: 'chronic',
      source: 'manual',
      created_at: '2026-12-01T00:00:00Z',
    },
  ];
  const candidates = extractDiagnosesOffline('Гипертония, диабет 2 типа и остеохондроз').diagnoses;
  const filtered = filterNewDiagnosisCandidates(candidates, existing);

  assert.ok(!filtered.some((c) => c.icd_code === 'I10'));
  assert.ok(filtered.some((c) => c.icd_code === 'E11'));
  assert.ok(filtered.some((c) => c.icd_code === 'M42'));
});

test('suggestDiagnosesFromMemberHistory finds conditions from prescriptions and medications', () => {
  const suggestions = suggestDiagnosesFromMemberHistory({
    existingConditions: [],
    chronicText: '',
    prescriptions: [
      {
        id: 'rx1',
        title: 'Острый бронхит',
        doctor_info: 'Терапевт',
        date_issued: '2026-12-20',
        image_path: '',
        notes: 'Лечение бронхита',
        created_at: '2026-12-20T00:00:00Z',
      },
    ],
    diaryEntries: [],
    activeMedications: [],
  });

  assert.ok(suggestions.some((s) => s.icd_code === 'J20'));
});
