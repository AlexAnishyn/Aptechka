import type {
  ConditionStatus,
  DiagnosisExtractionResult,
  ExtractedDiagnosisCandidate,
  HealthDiaryEntry,
  MedicalCondition,
  Medication,
  Prescription,
} from '../types/models';
import {
  correctDiagnosisSpeech,
  levenshteinDistance,
  phoneticNormalizeRu,
} from './speechMedicalCorrector';

interface ConditionRule {
  canonicalName: string;
  icdCode: string;
  defaultStatus: ConditionStatus;
  patterns: RegExp[];
  fuzzyRoots?: string[];
}

const RUSSIAN_CONDITION_CATALOG: ConditionRule[] = [
  {
    canonicalName: 'Артериальная гипертензия (гипертония)',
    icdCode: 'I10',
    defaultStatus: 'chronic',
    patterns: [
      /гипертони/i,
      /гипертензи/i,
      /повышенн[а-яёa-z]*\s+давлен/i,
      /(?:^|[^а-яёa-z])аг(?:$|[^а-яёa-z])/i,
      /(?:^|[^а-яёa-z])гб(?:$|[^а-яёa-z])/i,
    ],
    fuzzyRoots: ['гипертония', 'гипертензия'],
  },
  {
    canonicalName: 'Ишемическая болезнь сердца (ИБС)',
    icdCode: 'I25',
    defaultStatus: 'chronic',
    patterns: [
      /ишемическ[а-яёa-z]*\s+болезн/i,
      /(?:^|[^а-яёa-z])ибс(?:$|[^а-яёa-z])/i,
      /стенокарди/i,
    ],
    fuzzyRoots: ['стенокардия', 'ишемическая'],
  },
  {
    canonicalName: 'Аритмия / фибрилляция предсердий',
    icdCode: 'I48',
    defaultStatus: 'chronic',
    patterns: [/аритми/i, /фибрилляц/i, /мерцательн/i, /тахикарди/i],
    fuzzyRoots: ['аритмия', 'тахикардия', 'фибрилляция'],
  },
  {
    canonicalName: 'Дислипидемия (повышенный холестерин / атеросклероз)',
    icdCode: 'E78',
    defaultStatus: 'chronic',
    patterns: [/холестерин/i, /дислипидеми/i, /атеросклероз/i],
    fuzzyRoots: ['холестерин', 'дислипидемия', 'атеросклероз'],
  },
  {
    canonicalName: 'Сахарный диабет 1 типа',
    icdCode: 'E10',
    defaultStatus: 'chronic',
    patterns: [/диабет\s*(1|i|первого)\s*тип/i, /сд\s*1\b/i, /инсулинозависим/i],
  },
  {
    canonicalName: 'Сахарный диабет 2 типа',
    icdCode: 'E11',
    defaultStatus: 'chronic',
    patterns: [
      /диабет\s*(2|ii|второго)/i,
      /сд\s*2/i,
      /сахарн[а-яёa-z]*\s+диабет/i,
      /(?:^|[^а-яёa-z])диабет(?![а-яёa-z]*\s*(1|i|первого))/i,
      /повышенн[а-яёa-z]*\s+сахар/i,
    ],
    fuzzyRoots: ['диабет'],
  },
  {
    canonicalName: 'Хронический гастрит / ГЭРБ',
    icdCode: 'K29',
    defaultStatus: 'chronic',
    patterns: [
      /гастрит/i,
      /гэ?рб/i,
      /рефлюкс/i,
      /эзофагит/i,
      /повышенн[а-яёa-z]*\s+кислотн/i,
    ],
    fuzzyRoots: ['гастрит', 'рефлюкс', 'эзофагит'],
  },
  {
    canonicalName: 'Язвенная болезнь желудка / ДПК',
    icdCode: 'K25',
    defaultStatus: 'chronic',
    patterns: [/язв[а-яёa-z]*\s+(?:желуд|двенадцатиперст|дпк)/i, /язвенн[а-яёa-z]*\s+болезн/i],
  },
  {
    canonicalName: 'Хронический панкреатит',
    icdCode: 'K86',
    defaultStatus: 'chronic',
    patterns: [/панкреатит/i, /поджелудочн/i],
    fuzzyRoots: ['панкреатит'],
  },
  {
    canonicalName: 'Хронический холецистит / ЖКБ',
    icdCode: 'K81',
    defaultStatus: 'chronic',
    patterns: [/холецистит/i, /желчнокамен/i, /(?:^|[^а-яёa-z])жкб(?:$|[^а-яёa-z])/i, /камни\s+в\s+желчн/i],
    fuzzyRoots: ['холецистит'],
  },
  {
    canonicalName: 'Гипотиреоз (щитовидная железа)',
    icdCode: 'E03',
    defaultStatus: 'chronic',
    patterns: [/гипотиреоз/i, /тиреоидит/i, /щитовидн/i],
    fuzzyRoots: ['гипотиреоз', 'тиреоидит'],
  },
  {
    canonicalName: 'Гипертиреоз / тиреотоксикоз',
    icdCode: 'E05',
    defaultStatus: 'chronic',
    patterns: [/гипертиреоз/i, /тиреотоксикоз/i],
    fuzzyRoots: ['гипертиреоз'],
  },
  {
    canonicalName: 'Остеохондроз позвоночника',
    icdCode: 'M42',
    defaultStatus: 'chronic',
    patterns: [/остеохондроз/i, /дорсопати/i, /грыж[а-яёa-z]*\s+позвоноч/i, /протрузи/i],
    fuzzyRoots: ['остеохондроз', 'дорсопатия'],
  },
  {
    canonicalName: 'Остеоартроз / артрит суставов',
    icdCode: 'M19',
    defaultStatus: 'chronic',
    patterns: [/артроз/i, /артрит/i, /гонартроз/i, /коксартроз/i],
    fuzzyRoots: ['остеоартроз', 'гонартроз', 'артроз', 'артрит'],
  },
  {
    canonicalName: 'Подагра',
    icdCode: 'M10',
    defaultStatus: 'chronic',
    patterns: [/подагр/i, /повышенн[а-яёa-z]*\s+мочев[а-яёa-z]*\s+кислот/i],
    fuzzyRoots: ['подагра'],
  },
  {
    canonicalName: 'Остеопороз',
    icdCode: 'M81',
    defaultStatus: 'chronic',
    patterns: [/остеопороз/i],
    fuzzyRoots: ['остеопороз'],
  },
  {
    canonicalName: 'Бронхиальная астма',
    icdCode: 'J45',
    defaultStatus: 'chronic',
    patterns: [/астм/i],
    fuzzyRoots: ['астма'],
  },
  {
    canonicalName: 'ХОБЛ (хроническая обструктивная болезнь лёгких)',
    icdCode: 'J44',
    defaultStatus: 'chronic',
    patterns: [/(?:^|[^а-яёa-z])хобл(?:$|[^а-яёa-z])/i, /обструктивн[а-яёa-z]*\s+болезн/i],
  },
  {
    canonicalName: 'Пневмония (воспаление лёгких)',
    icdCode: 'J18',
    defaultStatus: 'active',
    patterns: [/пневмони/i, /воспалени[а-яёa-z]*\s+л[её]гк/i],
    fuzzyRoots: ['пневмония'],
  },
  {
    canonicalName: 'Бронхит / синусит / ОРВИ',
    icdCode: 'J20',
    defaultStatus: 'active',
    patterns: [/бронхит/i, /орви/i, /трахеит/i, /ларингит/i, /синусит/i, /гайморит/i, /тонзиллит/i, /фарингит/i],
    fuzzyRoots: ['бронхит', 'гайморит', 'синусит', 'тонзиллит'],
  },
  {
    canonicalName: 'Варикозная болезнь / венозная недостаточность',
    icdCode: 'I83',
    defaultStatus: 'chronic',
    patterns: [/варикоз/i, /венозн[а-яёa-z]*\s+недостаточн/i, /тромбофлебит/i],
    fuzzyRoots: ['варикоз', 'тромбофлебит'],
  },
  {
    canonicalName: 'Хроническая болезнь почек / пиелонефрит',
    icdCode: 'N18',
    defaultStatus: 'chronic',
    patterns: [/пиелонефрит/i, /хбп/i, /мочекаменн/i, /нефрит/i],
    fuzzyRoots: ['пиелонефрит', 'мочекаменная'],
  },
  {
    canonicalName: 'Цистит',
    icdCode: 'N30',
    defaultStatus: 'active',
    patterns: [/цистит/i],
    fuzzyRoots: ['цистит'],
  },
  {
    canonicalName: 'Мигрень / головная боль напряжения',
    icdCode: 'G43',
    defaultStatus: 'chronic',
    patterns: [/мигрен/i, /хроническ[а-яёa-z]*\s+головн[а-яёa-z]*\s+бол/i],
    fuzzyRoots: ['мигрень'],
  },
  {
    canonicalName: 'Невралгия / радикулит',
    icdCode: 'M54',
    defaultStatus: 'active',
    patterns: [/невралги/i, /радикулит/i, /ишиас/i],
    fuzzyRoots: ['невралгия', 'радикулит'],
  },
  {
    canonicalName: 'Глаукома / катаракта',
    icdCode: 'H40',
    defaultStatus: 'chronic',
    patterns: [/глауком/i, /катаракт/i],
    fuzzyRoots: ['глаукома', 'катаракта'],
  },
  {
    canonicalName: 'Железодефицитная анемия',
    icdCode: 'D50',
    defaultStatus: 'active',
    patterns: [/анеми/i, /низк[а-яёa-z]*\s+гемоглобин/i, /дефицит[а-яёa-z]*\s+желез/i],
    fuzzyRoots: ['анемия'],
  },
  {
    canonicalName: 'Аллергический дерматит / псориаз / экзема',
    icdCode: 'L20',
    defaultStatus: 'chronic',
    patterns: [/дерматит/i, /псориаз/i, /экзем/i, /поллиноз/i],
    fuzzyRoots: ['дерматит', 'псориаз', 'поллиноз'],
  },
  {
    canonicalName: 'Нарушение сна (бессонница)',
    icdCode: 'G47',
    defaultStatus: 'active',
    patterns: [/бессонниц/i, /нарушени[а-яёa-z]*\s+сна/i, /инсомни/i],
    fuzzyRoots: ['бессонница'],
  },
];

const STAGE_EXTRACT_REGEX = /(?:(\d)\s*(?:ст\.?|степени)|([IІ]{1,3})\s*(?:ст\.?|степени)|первой степени|второй степени|третьей степени)/i;

function normalizeStageSuffix(text: string): string {
  const m = text.match(STAGE_EXTRACT_REGEX);
  if (!m) return '';
  const full = m[0].toLowerCase();
  if (full.includes('перв') || m[1] === '1' || m[2] === 'I' || m[2] === 'І') return ' I ст.';
  if (full.includes('втор') || m[1] === '2' || m[2] === 'II' || m[2] === 'ІІ') return ' II ст.';
  if (full.includes('трет') || m[1] === '3' || m[2] === 'III' || m[2] === 'ІІІ') return ' III ст.';
  return '';
}

function detectStatusOverride(text: string, fallback: ConditionStatus): ConditionStatus {
  if (/в\s+ремиссии|ремиссия/i.test(text)) return 'remission';
  if (/перенес[её]н|в\s+прошлом|вылечен/i.test(text)) return 'past';
  if (/остр(?:ый|ая|ое)|обострение/i.test(text)) return 'active';
  if (/хроническ/i.test(text)) return 'chronic';
  return fallback;
}

function extractAllergiesFromText(text: string): string[] {
  const allergies: string[] = [];
  const regex = /(?:аллерги[яюи]\s+на|непереносимость)\s+([а-яёa-z0-9\s-]{3,45})/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[1]
      .split(/[,.;]|(?:\s+и\s+(?:поставил|назначил|диагноз|врач))/i)[0]
      .trim();
    if (raw.length >= 3) {
      const cleaned = raw.charAt(0).toUpperCase() + raw.slice(1);
      if (!allergies.some((a) => a.toLowerCase() === cleaned.toLowerCase())) {
        allergies.push(cleaned);
      }
    }
  }
  return allergies;
}

function extractDoctorFromText(text: string): string | undefined {
  const m = text.match(
    /(?:врач[\s-]+|доктор\s+)?(кардиолог|терапевт|эндокринолог|гастроэнтеролог|невролог|офтальмолог|пульмонолог|хирург|ревматолог)(?:\s+([А-ЯЁ][а-яё]+\s+[А-ЯЁ]\.[А-ЯЁ]\.))?/i,
  );
  if (!m) return undefined;
  const spec = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
  return m[2] ? `${spec} ${m[2]}` : spec;
}

function findFuzzyRootIndex(words: Array<{ raw: string; phon: string; start: number }>, roots?: string[]): number {
  if (!roots || roots.length === 0) return -1;
  for (const root of roots) {
    const rootPhon = phoneticNormalizeRu(root);
    if (rootPhon.length < 4) continue;
    const maxDist = rootPhon.length >= 9 ? 2 : 1;
    for (const w of words) {
      if (w.phon.length < 4 || Math.abs(w.phon.length - rootPhon.length) > 3) continue;
      if (w.phon[0] !== rootPhon[0] && rootPhon.length < 7) continue;
      const dist = levenshteinDistance(w.phon, rootPhon);
      if (dist <= maxDist) {
        return w.start;
      }
    }
  }
  return -1;
}

/**
 * 100% offline Russian medical diagnosis & allergy extractor with phonetic fuzzy normalization.
 * Accurately decodes even mispronounced/garbled voice dictation, discharge notes, and prescription remarks.
 */
export function extractDiagnosesOffline(rawText: string): DiagnosisExtractionResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { diagnoses: [], allergies: [] };
  }

  // First normalize common speech-recognition / mispronunciation distortions
  const text = correctDiagnosisSpeech(trimmed);

  const words: Array<{ raw: string; phon: string; start: number }> = [];
  const wordRe = /[А-Яа-яЁёA-Za-z-]+/g;
  let wm: RegExpExecArray | null;
  while ((wm = wordRe.exec(text)) !== null) {
    words.push({
      raw: wm[0],
      phon: phoneticNormalizeRu(wm[0]),
      start: wm.index,
    });
  }

  const found: ExtractedDiagnosisCandidate[] = [];
  const seenCodes = new Set<string>();

  for (const rule of RUSSIAN_CONDITION_CATALOG) {
    if (seenCodes.has(rule.icdCode)) continue;

    let matchIndex = -1;
    let matchedFuzzy = false;

    for (const pat of rule.patterns) {
      const m = text.match(pat);
      if (m) {
        matchIndex = m.index ?? 0;
        break;
      }
    }

    if (matchIndex < 0) {
      const fuzzyIdx = findFuzzyRootIndex(words, rule.fuzzyRoots);
      if (fuzzyIdx >= 0) {
        matchIndex = fuzzyIdx;
        matchedFuzzy = true;
      }
    }

    if (matchIndex >= 0) {
      // Avoid adding Type 2 diabetes if Type 1 was already explicitly matched
      if (rule.icdCode === 'E11' && seenCodes.has('E10')) continue;
      seenCodes.add(rule.icdCode);

      const windowStr = text.slice(Math.max(0, matchIndex - 24), Math.min(text.length, matchIndex + 54));
      const stage = rule.icdCode === 'I10' ? normalizeStageSuffix(windowStr) : '';
      const name = stage ? `Артериальная гипертензия${stage}` : rule.canonicalName;

      found.push({
        name,
        icd_code: rule.icdCode,
        status: detectStatusOverride(windowStr, rule.defaultStatus),
        notes: trimmed.length <= 160 ? trimmed : undefined,
        confidence: matchedFuzzy ? 0.88 : 0.94,
      });
    }
  }

  // Fallback: explicit "диагноз: ..." phrase if no catalog rule matched
  if (found.length === 0) {
    const diagMatch = text.match(/диагноз[:\s-]+([^.;\n]{4,90})/i);
    if (diagMatch) {
      const candidate = diagMatch[1].trim();
      found.push({
        name: candidate.charAt(0).toUpperCase() + candidate.slice(1),
        status: detectStatusOverride(text, 'active'),
        confidence: 0.78,
      });
    }
  }

  const allergies = extractAllergiesFromText(text);
  const doctorInfo = extractDoctorFromText(text);

  return {
    diagnoses: found,
    allergies,
    doctor_info: doctorInfo,
    summary:
      found.length > 0
        ? `Найдено диагнозов: ${found.length}${allergies.length > 0 ? `, аллергий: ${allergies.length}` : ''}.`
        : 'Известных диагнозов автоматически не найдено — вы можете добавить запись вручную.',
  };
}

/**
 * Deduplicates candidate diagnoses against already saved MedicalConditions for a family member.
 */
export function filterNewDiagnosisCandidates(
  candidates: ExtractedDiagnosisCandidate[],
  existing: MedicalCondition[],
): ExtractedDiagnosisCandidate[] {
  const existingCodes = new Set(
    existing.map((c) => (c.icd_code || '').trim().toUpperCase()).filter(Boolean),
  );
  const existingNames = existing.map((c) => c.name.toLowerCase());

  return candidates.filter((cand) => {
    if (cand.icd_code && existingCodes.has(cand.icd_code.trim().toUpperCase())) {
      return false;
    }
    const lower = cand.name.toLowerCase();
    const firstWord = lower.split(/[\s(/]/)[0];
    return !existingNames.some(
      (en) => en === lower || (firstWord.length >= 6 && en.includes(firstWord)),
    );
  });
}

/**
 * Scans a family member's prescriptions, chronic text, diary notes, and active course medications
 * to suggest diagnoses missing from their structured Medical Card.
 */
export function suggestDiagnosesFromMemberHistory(params: {
  existingConditions: MedicalCondition[];
  chronicText?: string;
  prescriptions: Prescription[];
  diaryEntries: HealthDiaryEntry[];
  activeMedications: Medication[];
}): ExtractedDiagnosisCandidate[] {
  const combinedText = [
    params.chronicText || '',
    ...params.prescriptions.map((p) => `${p.title} ${p.notes} ${p.doctor_info}`),
    ...params.diaryEntries.slice(0, 20).map((d) => d.note),
    ...params.activeMedications.map((m) => `${m.indications} ${m.simple_guide.purpose}`),
  ]
    .filter(Boolean)
    .join('. ');

  const extracted = extractDiagnosesOffline(combinedText);
  return filterNewDiagnosisCandidates(extracted.diagnoses, params.existingConditions);
}

export const DEMO_DOCTOR_CONCLUSION_RESULT: DiagnosisExtractionResult = {
  doctor_info: 'Смирнова Е.В., врач-кардиолог, КДЦ №4',
  date_issued: '2026-12-22',
  summary: 'Выписка после консультации кардиолога: подтверждена гипертония II ст., дислипидемия и гастрит в ремиссии.',
  diagnoses: [
    {
      name: 'Артериальная гипертензия II ст.',
      icd_code: 'I10',
      status: 'chronic',
      notes: 'Целевое АД ниже 135/85 мм рт. ст., ежедневный приём базовой терапии.',
      confidence: 0.96,
    },
    {
      name: 'Дислипидемия (повышенный холестерин)',
      icd_code: 'E78',
      status: 'chronic',
      notes: 'Контроль липидограммы через 3 месяца.',
      confidence: 0.93,
    },
    {
      name: 'Хронический гастрит (ремиссия)',
      icd_code: 'K29',
      status: 'remission',
      notes: 'Щадящая диета, осторожность с препаратами НПВС.',
      confidence: 0.89,
    },
  ],
  allergies: ['Пенициллин'],
};
