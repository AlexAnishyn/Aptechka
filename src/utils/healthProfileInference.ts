import type {
  ConditionStatus,
  Course,
  FamilyMember,
  HealthDiaryEntry,
  MedicalCondition,
  Medication,
  Prescription,
} from '../types/models';

export interface InferredConditionCandidate {
  name: string;
  icd_code?: string;
  status: ConditionStatus;
  notes: string;
  inferred_from: string;
  confidence: number;
}

export interface HealthProfileInferenceResult {
  newConditions: InferredConditionCandidate[];
  lifestyleNoteAddition?: string;
  careFocusSummary?: string;
  usedOffline: boolean;
}

interface ClinicalRule {
  match: RegExp;
  name: string;
  icd_code: string;
  status: ConditionStatus;
  buildNote: (drugName: string) => string;
}

const MEDICATION_CLINICAL_RULES: ClinicalRule[] = [
  {
    match: /амлодипин|лозартан|лориста|эналаприл|периндоприл|престариум|валсартан|телмисартан|индапамид|каптоприл|капотен|моксонидин|физиотенз|amlodipin|losartan|enalapril|perindopril|valsartan|indapamide/i,
    name: 'Контроль артериального давления (гипертензия)',
    icd_code: 'I10',
    status: 'chronic',
    buildNote: (drug) =>
      `По регулярному курсу «${drug}». Рекомендуется контролировать давление и уточнить формулировку у врача.`,
  },
  {
    match: /бисопролол|конкор|метопролол|беталок|небиволол|небилет|коронал|bisoprolol|metoprolol|nebivolol/i,
    name: 'Контроль пульса и сердечного ритма',
    icd_code: 'I49',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается частота пульса и совместимость препаратов.`,
  },
  {
    match: /аторвастатин|розувастатин|липримар|крестор|симвастатин|мертенил|торвакард|atorvastatin|rosuvastatin|simvastatin/i,
    name: 'Контроль холестерина (дислипидемия)',
    icd_code: 'E78',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитываются взаимодействия статинов (например, с грейпфрутом и другими препаратами).`,
  },
  {
    match: /омепразол|омез|пантопразол|нольпаза|рабепразол|париет|эзомепразол|нексиум|фамотидин|omeprazole|pantoprazole|rabeprazole|esomeprazole/i,
    name: 'Чувствительный желудок (гастрит / защита слизистой)',
    icd_code: 'K29',
    status: 'active',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается чувствительность желудка при проверке совместимости лекарств.`,
  },
  {
    match: /кардиомагнил|тромбо\s*асс|аспирин\s*кардио|клопидогрел|плавикс|ксарелто|ривароксабан|эликвис|апиксабан|варфарин|clopidogrel|rivaroxaban|apixaban|warfarin/i,
    name: 'Сердечно-сосудистая профилактика (антиагрегантная / антикоагулянтная терапия)',
    icd_code: 'I25',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Важно для проверки совместимости с обезболивающими и травами.`,
  },
  {
    match: /метформин|глюкофаж|сиофор|гликлазид|диабетон|форсига|джардинс|инсулин|metformin|gliclazide|dapagliflozin|empagliflozin/i,
    name: 'Контроль уровня сахара крови (сахарный диабет 2 типа)',
    icd_code: 'E11',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается влияние сладких сиропов, мёда и режима питания.`,
  },
  {
    match: /эутирокс|л-тироксин|l-тироксин|левотироксин|levothyroxine/i,
    name: 'Поддержка щитовидной железы (гипотиреоз)',
    icd_code: 'E03',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается утренний интервал натощак с железом, кальцием и кофе.`,
  },
  {
    match: /сальбутамол|беродуал|симбикорт|пульмикорт|спирива|серетид|будесонид|salbutamol|budesonide|formoterol/i,
    name: 'Поддержка дыхания (бронхиальная астма / ХОБЛ)',
    icd_code: 'J45',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Важно для подбора безопасных сердечных и обезболивающих средств.`,
  },
  {
    match: /аллопуринол|фебуксостат|аденурик|allopurinol|febuxostat/i,
    name: 'Контроль мочевой кислоты (подагра)',
    icd_code: 'M10',
    status: 'chronic',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается питьевой режим и совместимость препаратов.`,
  },
  {
    match: /цетиризин|зиртек|зодак|лоратадин|кларитин|дезлоратадин|эриус|супрастин|cetirizine|loratadine/i,
    name: 'Склонность к аллергическим реакциям',
    icd_code: 'T78',
    status: 'active',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается осторожность с травяными сборами и продуктами пчеловодства.`,
  },
  {
    match: /урсосан|урсофальк|гептрал|эссенциале|ursodeoxycholic/i,
    name: 'Поддержка печени и желчевыводящих путей',
    icd_code: 'K81',
    status: 'active',
    buildNote: (drug) =>
      `По курсу «${drug}». Учитывается нагрузка препаратов на печень.`,
  },
];

export function normalizeConditionKeyText(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();
}

/**
 * Stable dismissal / deduplication key for an inferred or existing medical condition.
 */
export function getConditionDismissKey(cond: { name: string; icd_code?: string }): string {
  const icd = (cond.icd_code || '').trim().toUpperCase().split('.')[0];
  if (icd && /^[A-Z]\d{2}$/.test(icd)) {
    return `icd:${icd}`;
  }
  const norm = normalizeConditionKeyText(cond.name).slice(0, 32);
  return `name:${norm}`;
}

function isConditionAlreadyPresent(
  candidate: { name: string; icd_code?: string },
  existing: MedicalCondition[],
  chronicText: string,
): boolean {
  const candIcd = (candidate.icd_code || '').trim().toUpperCase().split('.')[0];
  const candNorm = normalizeConditionKeyText(candidate.name);

  for (const item of existing) {
    const exIcd = (item.icd_code || '').trim().toUpperCase().split('.')[0];
    if (candIcd && exIcd && candIcd === exIcd) return true;
    const exNorm = normalizeConditionKeyText(item.name);
    if (exNorm === candNorm) return true;
    // Semantic keyword overlap check (e.g. "гипертония" vs "гипертензия", "гастрит", "холестерин", "диабет")
    const sharedGroups = [
      /гипертон|гипертенз|давлен/,
      /холестерин|дислипидем|атеросклер/,
      /гастрит|язва|гэрб|желуд|изжог/,
      /диабет|сахар|глюкоз/,
      /астм|хобл|бронх/,
      /гипотиреоз|щитовид/,
      /аритм|тахикард|пульс/,
      /ибс|стенокард|тромб|сердечно-сосуд/,
      /подагр|мочев.*кислот/,
      /аллерг/,
    ];
    for (const rx of sharedGroups) {
      if (rx.test(candNorm) && rx.test(exNorm)) return true;
    }
  }

  const normChronic = normalizeConditionKeyText(chronicText || '');
  if (normChronic) {
    const sharedGroups = [
      /гипертон|гипертенз/,
      /холестерин|дислипидем/,
      /гастрит|язва|гэрб/,
      /диабет/,
      /астм|хобл/,
      /гипотиреоз|щитовид/,
    ];
    for (const rx of sharedGroups) {
      if (rx.test(candNorm) && rx.test(normChronic)) return true;
    }
  }

  return false;
}

/**
 * Deterministic signature so automatic health profile sync only runs when schedules/meds/vitals change.
 */
export function buildScheduleInferenceSignature(
  courses: Course[],
  medications: Medication[],
  diaryEntries: HealthDiaryEntry[],
): string {
  const activeCourseParts = courses
    .filter((c) => c.is_active)
    .map((c) => {
      const med = medications.find((m) => m.id === c.medication_id);
      return `${c.id}:${med?.name || ''}:${med?.inn || ''}:${med?.category || ''}:${c.times.join(',')}`;
    })
    .sort()
    .join('|');

  const recentBp = diaryEntries
    .filter((d) => d.type === 'bp')
    .slice(0, 6)
    .map((d) => `${d.value_primary}/${d.value_secondary || 0}`)
    .join(',');

  return `${activeCourseParts}__bp:${recentBp}`;
}

export function filterAndDeduplicateCandidates(params: {
  candidates: InferredConditionCandidate[];
  existingConditions: MedicalCondition[];
  dismissedKeys: string[];
  chronicConditionsText?: string;
}): InferredConditionCandidate[] {
  const dismissedSet = new Set(params.dismissedKeys);
  const seenKeys = new Set<string>();
  const accepted: InferredConditionCandidate[] = [];

  for (const cand of params.candidates) {
    if (!cand.name || !cand.name.trim()) continue;
    const key = getConditionDismissKey(cand);
    if (dismissedSet.has(key) || seenKeys.has(key)) continue;
    if (isConditionAlreadyPresent(cand, params.existingConditions, params.chronicConditionsText || '')) {
      continue;
    }
    seenKeys.add(key);
    accepted.push(cand);
  }

  return accepted;
}

/**
 * 100% offline clinical inference from active schedules, medications, and diary trends.
 * Carefully infers well-established therapy areas without fabricating baseless diagnoses.
 */
export function inferHealthProfileOffline(params: {
  courses: Course[];
  medications: Medication[];
  prescriptions?: Prescription[];
  diaryEntries: HealthDiaryEntry[];
  existingConditions: MedicalCondition[];
  dismissedKeys: string[];
  member?: FamilyMember;
}): HealthProfileInferenceResult {
  const activeCourses = params.courses.filter((c) => c.is_active);
  const rawCandidates: InferredConditionCandidate[] = [];
  const naturalRemedyNames: string[] = [];

  for (const course of activeCourses) {
    const med = params.medications.find((m) => m.id === course.medication_id);
    if (!med) continue;

    if (med.category === 'natural_remedy') {
      if (!naturalRemedyNames.includes(med.name)) {
        naturalRemedyNames.push(med.name);
      }
      continue;
    }

    const searchText = `${med.name} ${med.inn} ${med.indications}`.toLowerCase();
    for (const rule of MEDICATION_CLINICAL_RULES) {
      if (rule.match.test(searchText)) {
        rawCandidates.push({
          name: rule.name,
          icd_code: rule.icd_code,
          status: rule.status,
          notes: rule.buildNote(med.name),
          inferred_from: `${med.name}${med.dosage ? ` ${med.dosage}` : ''}`,
          confidence: 0.88,
        });
      }
    }
  }

  // Careful blood pressure trend check from diary (requires >= 2 readings >= 140/90)
  const elevatedBpReadings = params.diaryEntries
    .filter((d) => d.type === 'bp')
    .slice(0, 6)
    .filter((d) => d.value_primary >= 140 || (d.value_secondary ?? 0) >= 90);

  if (elevatedBpReadings.length >= 2) {
    const latest = elevatedBpReadings[0];
    rawCandidates.push({
      name: 'Повышенное артериальное давление (по дневнику)',
      icd_code: 'I10',
      status: 'active',
      notes: `В дневнике зафиксированы повторные показатели выше 140/90 (например, ${latest.value_primary}/${latest.value_secondary ?? '—'}). Обсудите динамику с врачом.`,
      inferred_from: 'Дневник давления',
      confidence: 0.82,
    });
  }

  const newConditions = filterAndDeduplicateCandidates({
    candidates: rawCandidates,
    existingConditions: params.existingConditions,
    dismissedKeys: params.dismissedKeys,
    chronicConditionsText: params.member?.chronic_conditions,
  });

  // Gentle lifestyle_notes enrichment for scheduled natural remedies
  let lifestyleNoteAddition: string | undefined;
  if (naturalRemedyNames.length > 0) {
    const existingLifestyle = (params.member?.lifestyle_notes || '').toLowerCase();
    const missing = naturalRemedyNames.filter(
      (remedy) => !existingLifestyle.includes(remedy.toLowerCase()),
    );
    if (missing.length > 0) {
      lifestyleNoteAddition = `Регулярно в расписании: ${missing.join(', ')}`;
    }
  }

  const pluralRu = (n: number, one: string, few: string, many: string) => {
    const abs = Math.abs(n) % 100;
    const rem = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (rem === 1) return one;
    if (rem >= 2 && rem <= 4) return few;
    return many;
  };

  const totalAreas = params.existingConditions.length + newConditions.length;
  const careFocusSummary =
    totalAreas > 0
      ? `На контроле: ${totalAreas} ${pluralRu(totalAreas, 'направление', 'направления', 'направлений')} здоровья и ${activeCourses.length} ${pluralRu(activeCourses.length, 'активный курс', 'активных курса', 'активных курсов')}.`
      : undefined;

  return {
    newConditions,
    lifestyleNoteAddition,
    careFocusSummary,
    usedOffline: true,
  };
}
