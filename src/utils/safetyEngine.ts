import type { Medication, SafetyAlert } from '../types/models';

const INN_SYNONYMS: Record<string, string> = {
  амлодипин: 'amlodipine',
  amlodipine: 'amlodipine',
  ибупрофен: 'ibuprofen',
  ibuprofen: 'ibuprofen',
  нурофен: 'ibuprofen',
  парацетамол: 'paracetamol',
  paracetamol: 'paracetamol',
  acetaminophen: 'paracetamol',
  ацетилсалициловая: 'aspirin',
  аспирин: 'aspirin',
  aspirin: 'aspirin',
  кардиомагнил: 'aspirin',
  аторвастатин: 'atorvastatin',
  atorvastatin: 'atorvastatin',
  розувастатин: 'rosuvastatin',
  rosuvastatin: 'rosuvastatin',
  метформин: 'metformin',
  metformin: 'metformin',
  бисопролол: 'bisoprolol',
  bisoprolol: 'bisoprolol',
  конкор: 'bisoprolol',
  амоксициллин: 'amoxicillin',
  amoxicillin: 'amoxicillin',
  омепразол: 'omeprazole',
  omeprazole: 'omeprazole',
  лозартан: 'losartan',
  losartan: 'losartan',
  эналаприл: 'enalapril',
  enalapril: 'enalapril',
  спиронолактон: 'spironolactone',
  spironolactone: 'spironolactone',
  бутамират: 'butamirate',
  butamirate: 'butamirate',
  левотироксин: 'levothyroxine',
  levothyroxine: 'levothyroxine',
  варфарин: 'warfarin',
  warfarin: 'warfarin',
  клопидогрел: 'clopidogrel',
  clopidogrel: 'clopidogrel',
};

export function normalizeInnKey(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[()[\],.;:/+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const tokens = cleaned.split(' ');
  const matched: string[] = [];
  for (const token of tokens) {
    if (INN_SYNONYMS[token]) {
      const canonical = INN_SYNONYMS[token];
      if (!matched.includes(canonical)) matched.push(canonical);
    }
  }
  if (matched.length > 0) {
    return matched.sort().join('+');
  }
  return tokens[0];
}

interface InteractionRule {
  id: string;
  a: string[];
  b: string[];
  severity: 'critical' | 'warning';
  title: string;
  description: string;
}

const DRUG_INTERACTIONS: InteractionRule[] = [
  {
    id: 'nsaid-aspirin',
    a: ['ibuprofen'],
    b: ['aspirin', 'warfarin', 'clopidogrel'],
    severity: 'critical',
    title: 'Риск для желудка и снижение защиты сердца',
    description:
      'Ибупрофен при совместном приёме с ацетилсалициловой кислотой (Кардиомагнил, Аспирин) или антикоагулянтами повышает риск раздражения слизистой желудка и может ослаблять кардиопротективное действие аспирина. Обсудите безопасную замену с врачом.',
  },
  {
    id: 'ace-potassium',
    a: ['enalapril', 'losartan'],
    b: ['spironolactone'],
    severity: 'warning',
    title: 'Контроль уровня калия в крови',
    description:
      'Сочетание препаратов от давления (эналаприл/лозартан) со спиронолактоном может повышать уровень калия. Врач обычно назначает периодический контроль биохимии крови.',
  },
  {
    id: 'beta-ccb',
    a: ['bisoprolol'],
    b: ['amlodipine'],
    severity: 'warning',
    title: 'Усиление снижения давления и пульса',
    description:
      'Бисопролол и амлодипин часто назначают вместе, но важно регулярно измерять давление и пульс, чтобы избежать чрезмерного снижения давления или головокружения при вставании.',
  },
];

interface FoodAlcoholRule {
  inns: string[];
  title: string;
  description: string;
}

const FOOD_ALCOHOL_RULES: FoodAlcoholRule[] = [
  {
    inns: ['amlodipine', 'atorvastatin', 'rosuvastatin'],
    title: 'Осторожно с грейпфрутом и помело',
    description:
      'Грейпфрутовый сок замедляет выведение амлодипина и статинов, что может усилить побочные эффекты и резко снизить давление. Запивайте таблетки только чистой водой.',
  },
  {
    inns: ['metformin', 'paracetamol', 'amoxicillin', 'ibuprofen'],
    title: 'Несовместимо с алкоголем',
    description:
      'Алкоголь в сочетании с метформином, парацетамолом, антибиотиками или обезболивающими значительно повышает нагрузку на печень и желудок. Полностью исключите алкоголь на время приёма.',
  },
  {
    inns: ['levothyroxine'],
    title: 'Перерыв между таблеткой и кофе или молоком',
    description:
      'Кофе, молоко и препараты кальция/железа ухудшают всасывание левотироксина. Выдерживайте не менее 30–60 минут до завтрака и кофе.',
  },
];

export function evaluateMedicationSafety(
  medications: Array<Pick<Medication, 'name' | 'inn'>>,
): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  const seenIds = new Set<string>();

  // 1. INN Duplicate Detection
  const innGroups = new Map<string, string[]>();
  for (const med of medications) {
    const key = normalizeInnKey(med.inn || med.name);
    if (!key) continue;
    const list = innGroups.get(key) || [];
    if (!list.includes(med.name)) {
      list.push(med.name);
    }
    innGroups.set(key, list);
  }

  for (const [innKey, names] of innGroups.entries()) {
    if (names.length > 1) {
      const id = `dup-${innKey}`;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        alerts.push({
          id,
          severity: 'critical',
          category: 'inn_duplicate',
          title: 'Обнаружено совпадение по действующему веществу (МНН)',
          description: `Препараты «${names.join('» и «')}» содержат одно и то же действующее вещество. Одновременный приём без назначения врача может привести к передозировке.`,
          medications: names,
        });
      }
    }
  }

  // Build normalized lookup
  const entries = medications.map((m) => ({
    name: m.name,
    keys: normalizeInnKey(m.inn || m.name).split('+').filter(Boolean),
  }));

  // 2. Drug + Drug Interactions
  for (const rule of DRUG_INTERACTIONS) {
    const matchA = entries.find((e) => e.keys.some((k) => rule.a.includes(k)));
    const matchB = entries.find((e) => e.keys.some((k) => rule.b.includes(k)));
    if (matchA && matchB && matchA.name !== matchB.name) {
      if (!seenIds.has(rule.id)) {
        seenIds.add(rule.id);
        alerts.push({
          id: rule.id,
          severity: rule.severity,
          category: 'interaction',
          title: rule.title,
          description: rule.description,
          medications: [matchA.name, matchB.name],
        });
      }
    }
  }

  // 3. Drug + Food / Alcohol
  for (const foodRule of FOOD_ALCOHOL_RULES) {
    const matchedMeds = entries
      .filter((e) => e.keys.some((k) => foodRule.inns.includes(k)))
      .map((e) => e.name);
    if (matchedMeds.length > 0) {
      const id = `food-${foodRule.inns[0]}`;
      if (!seenIds.has(id)) {
        seenIds.add(id);
        alerts.push({
          id,
          severity: 'warning',
          category: 'food_alcohol',
          title: foodRule.title,
          description: foodRule.description,
          medications: Array.from(new Set(matchedMeds)),
        });
      }
    }
  }

  return alerts;
}

const RED_FLAG_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /(боль|давит|сдавлива|жжет|жжёт|сжимает|колет).{0,25}(груд|сердц)/i,
    reason: 'боль или сдавливание в области груди',
  },
  {
    pattern: /(онемел|онемени|перекосил|слабост).{0,25}(лиц|рук|ног|реч|язык)/i,
    reason: 'признаки онемения лица, руки или нарушения речи',
  },
  {
    pattern: /(затруднен|трудно|не могу|тяжело).{0,20}(дыш|вдох|дых)|задыха|удушь/i,
    reason: 'затруднённое дыхание или удушье',
  },
  {
    pattern: /(отек|отёк|опух).{0,20}(лиц|горл|язык|губ|гортан)/i,
    reason: 'отёк лица, губ или горла (риск тяжёлой аллергии)',
  },
  {
    pattern: /(потер[яи].{0,15}сознан|обморок|отключаюс)/i,
    reason: 'потеря сознания или предобморочное состояние',
  },
];

export interface RedFlagDetection {
  isEmergency: boolean;
  reasons: string[];
}

export function detectRedFlags(text: string): RedFlagDetection {
  const reasons: string[] = [];
  const normalized = text.trim();
  if (!normalized) {
    return { isEmergency: false, reasons: [] };
  }

  for (const item of RED_FLAG_PATTERNS) {
    if (item.pattern.test(normalized)) {
      reasons.push(item.reason);
    }
  }

  // Check blood pressure numbers >= 180/110 (e.g. "185/110", "190 на 100", "давление 185")
  const bpPairMatch = normalized.match(/\b(\d{3})\s*(?:\/|на|-)\s*(\d{2,3})\b/i);
  if (bpPairMatch) {
    const sys = Number(bpPairMatch[1]);
    const dia = Number(bpPairMatch[2]);
    if (sys >= 180 || dia >= 110) {
      reasons.push(`резкое повышение артериального давления (${sys}/${dia} мм рт. ст.)`);
    }
  } else {
    const singleHighBp = normalized.match(/(?:давлен\w*|ад)\D{0,12}(\d{3})\b/i);
    if (singleHighBp && Number(singleHighBp[1]) >= 180) {
      reasons.push(`очень высокое артериальное давление (${singleHighBp[1]} мм рт. ст.)`);
    }
  }

  // Check low blood oxygen saturation (SpO2 < 92%)
  const spo2Match = normalized.match(/(?:кислород[а-яё]*|сатурац[а-яё]*|spo2)\D{0,10}(\d{2,3})/i);
  if (spo2Match) {
    const spo2 = Number(spo2Match[1]);
    if (spo2 >= 50 && spo2 < 92) {
      reasons.push(`низкий уровень кислорода в крови (SpO2 ${spo2}%)`);
    }
  }

  return {
    isEmergency: reasons.length > 0,
    reasons,
  };
}
