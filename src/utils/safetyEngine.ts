import type { Course, FamilyMember, MedicalCondition, Medication, SafetyAlert } from '../types/models';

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
  инсулин: 'diabetes_med',
  гликлазид: 'diabetes_med',
  диабетон: 'diabetes_med',
  insulin: 'diabetes_med',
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
  эутирокс: 'levothyroxine',
  levothyroxine: 'levothyroxine',
  варфарин: 'warfarin',
  warfarin: 'warfarin',
  клопидогрел: 'clopidogrel',
  clopidogrel: 'clopidogrel',
  железо: 'iron',
  сорбифер: 'iron',
  феррум: 'iron',
  мальтофер: 'iron',
  iron: 'iron',
  кальций: 'calcium',
  calcium: 'calcium',
  // Natural / folk remedies, drinks & lifestyle habits
  лён: 'flaxseed',
  лен: 'flaxseed',
  льна: 'flaxseed',
  льняное: 'flaxseed',
  льняные: 'flaxseed',
  flaxseed: 'flaxseed',
  чеснок: 'garlic',
  чесночное: 'garlic',
  garlic: 'garlic',
  зверобой: 'st_johns_wort',
  зверобоя: 'st_johns_wort',
  hypericum: 'st_johns_wort',
  солодка: 'licorice',
  солодки: 'licorice',
  licorice: 'licorice',
  боярышник: 'hawthorn',
  боярышника: 'hawthorn',
  hawthorn: 'hawthorn',
  пустырник: 'motherwort',
  пустырника: 'motherwort',
  motherwort: 'motherwort',
  валериана: 'valerian',
  валерианы: 'valerian',
  valerian: 'valerian',
  имбирь: 'ginger',
  имбиря: 'ginger',
  имбирём: 'ginger',
  имбирем: 'ginger',
  ginger: 'ginger',
  чай: 'tea',
  чая: 'tea',
  чаю: 'tea',
  чаём: 'tea',
  чаем: 'tea',
  tea: 'tea',
  мёд: 'honey',
  мед: 'honey',
  мёдом: 'honey',
  медом: 'honey',
  мёда: 'honey',
  меда: 'honey',
  honey: 'honey',
  кофе: 'coffee',
  coffee: 'coffee',
  лимон: 'lemon',
  лимоном: 'lemon',
  лимона: 'lemon',
  lemon: 'lemon',
  ромашка: 'chamomile',
  ромашки: 'chamomile',
  chamomile: 'chamomile',
  шиповник: 'rosehip',
  шиповника: 'rosehip',
  rosehip: 'rosehip',
  малина: 'raspberry_linden',
  малиной: 'raspberry_linden',
  малины: 'raspberry_linden',
  липа: 'raspberry_linden',
  липовый: 'raspberry_linden',
  грейпфрут: 'grapefruit',
  грейпфрутовый: 'grapefruit',
  помело: 'grapefruit',
  grapefruit: 'grapefruit',
  молоко: 'dairy',
  молоком: 'dairy',
  кефир: 'dairy',
  йогурт: 'dairy',
  milk: 'dairy',
  куркума: 'turmeric',
  куркумой: 'turmeric',
  turmeric: 'turmeric',
  клюква: 'cranberry',
  клюквы: 'cranberry',
  cranberry: 'cranberry',
  облепиха: 'seabuckthorn',
  облепиховое: 'seabuckthorn',
  облепихи: 'seabuckthorn',
};

const NATURAL_KEYS = new Set([
  'flaxseed',
  'garlic',
  'st_johns_wort',
  'licorice',
  'hawthorn',
  'motherwort',
  'valerian',
  'ginger',
  'tea',
  'honey',
  'coffee',
  'lemon',
  'chamomile',
  'rosehip',
  'raspberry_linden',
  'grapefruit',
  'dairy',
  'turmeric',
  'cranberry',
  'seabuckthorn',
]);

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

export function extractKeysFromItem(item: Pick<Medication, 'name' | 'inn'>): string[] {
  const combined = `${item.name || ''} ${item.inn || ''}`;
  const keyStr = normalizeInnKey(combined);
  return keyStr ? keyStr.split('+').filter(Boolean) : [];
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
  {
    id: 'st-johns-wort-meds',
    a: ['st_johns_wort'],
    b: ['atorvastatin', 'rosuvastatin', 'amlodipine', 'warfarin', 'clopidogrel', 'losartan', 'enalapril'],
    severity: 'critical',
    title: 'Зверобой ослабляет действие лекарств',
    description:
      'Зверобой ускоряет распад статинов, препаратов от давления и антикоагулянтов в печени, из-за чего их лечебный эффект может заметно снизиться. Обязательно обсудите с врачом перед приёмом.',
  },
  {
    id: 'grapefruit-schedule-meds',
    a: ['grapefruit'],
    b: ['amlodipine', 'atorvastatin', 'rosuvastatin'],
    severity: 'critical',
    title: 'Грейпфрут несовместим с вашим курсом',
    description:
      'Грейпфрут и помело блокируют расщепление амлодипина и статинов, повышая риск побочных эффектов и резкого падения давления. Исключите их из расписания на время приёма этих препаратов.',
  },
  {
    id: 'garlic-blood-thinners',
    a: ['garlic'],
    b: ['aspirin', 'warfarin', 'clopidogrel'],
    severity: 'warning',
    title: 'Чеснок усиливает разжижение крови',
    description:
      'Регулярный приём чеснока вместе с Кардиомагнилом, аспирином или антикоагулянтами может усилить разжижение крови и раздражать желудок. Принимайте строго с едой и следите за появлением синяков.',
  },
  {
    id: 'flaxseed-absorption',
    a: ['flaxseed'],
    b: [
      'amlodipine',
      'atorvastatin',
      'rosuvastatin',
      'omeprazole',
      'bisoprolol',
      'losartan',
      'enalapril',
      'metformin',
      'levothyroxine',
      'aspirin',
      'warfarin',
      'clopidogrel',
      'iron',
    ],
    severity: 'warning',
    title: 'Семена льна: нужен перерыв с таблетками 1,5–2 часа',
    description:
      'Слизь семян льна обволакивает желудок и может уменьшать всасывание лекарств. Принимайте семена льна минимум за 1,5–2 часа до или после таблеток и запивайте достаточным количеством воды.',
  },
  {
    id: 'tea-iron-thyroid',
    a: ['tea', 'coffee'],
    b: ['iron', 'levothyroxine'],
    severity: 'warning',
    title: 'Чай и кофе мешают усвоению лекарств',
    description:
      'Танины чая и кофеин сильно снижают всасывание препаратов железа и левотироксина. Запивайте таблетки только чистой водой и пейте чай минимум через 1–2 часа.',
  },
  {
    id: 'honey-diabetes-meds',
    a: ['honey'],
    b: ['metformin', 'diabetes_med'],
    severity: 'warning',
    title: 'Мёд на фоне терапии от сахара',
    description:
      'Мёд содержит быстрые углеводы и может повышать уровень глюкозы крови, снижая эффективность диеты при приёме метформина или инсулина. Ограничьтесь 1 ч. л. после еды и контролируйте сахар.',
  },
  {
    id: 'raspberry-aspirin',
    a: ['raspberry_linden'],
    b: ['aspirin', 'warfarin', 'clopidogrel'],
    severity: 'warning',
    title: 'Малина и липа содержат природные салицилаты',
    description:
      'Большое количество чая с малиной или липой вместе с Кардиомагнилом/аспирином может усиливать раздражение желудка и разжижение крови. Соблюдайте умеренность.',
  },
  {
    id: 'turmeric-cranberry-blood-thinners',
    a: ['turmeric', 'cranberry'],
    b: ['warfarin', 'aspirin', 'clopidogrel'],
    severity: 'warning',
    title: 'Куркума и клюква + препараты для разжижения крови',
    description:
      'Регулярное употребление куркумы или концентрированной клюквы может усиливать действие антикоагулянтов и аспирина. Обсудите с врачом при регулярном приёме.',
  },
  {
    id: 'dairy-absorption',
    a: ['dairy'],
    b: ['iron', 'levothyroxine', 'amoxicillin'],
    severity: 'warning',
    title: 'Молочные продукты снижают усвоение препаратов',
    description:
      'Кальций в молоке и кефире связывает железо, левотироксин и часть антибиотиков. Делайте перерыв 1,5–2 часа.',
  },
  {
    id: 'licorice-bp',
    a: ['licorice'],
    b: ['amlodipine', 'losartan', 'enalapril', 'bisoprolol', 'spironolactone'],
    severity: 'warning',
    title: 'Солодка может повышать давление',
    description:
      'Корень солодки задерживает жидкость и может ослаблять действие препаратов от гипертонии. Контролируйте артериальное давление.',
  },
  {
    id: 'sedative-herbs-bp',
    a: ['hawthorn', 'motherwort', 'valerian'],
    b: ['bisoprolol', 'amlodipine', 'losartan', 'enalapril'],
    severity: 'warning',
    title: 'Растительные средства + препараты от давления',
    description:
      'Боярышник, пустырник и валериана могут дополнительно снижать давление и пульс или вызывать сонливость на фоне базовой терапии. Измеряйте давление и пульс.',
  },
  {
    id: 'ginger-blood-thinners',
    a: ['ginger'],
    b: ['aspirin', 'warfarin', 'clopidogrel'],
    severity: 'warning',
    title: 'Имбирь и препараты для разжижения крови',
    description:
      'Большие дозы имбиря в сочетании с аспирином или антикоагулянтами могут слегка усиливать кровоточивость и раздражать слизистую желудка.',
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

  // 1. INN Duplicate Detection (only for pharmaceutical INN, skip natural habits like two teas)
  const innGroups = new Map<string, string[]>();
  for (const med of medications) {
    const keys = extractKeysFromItem(med);
    if (keys.length === 0) continue;
    if (keys.every((k) => NATURAL_KEYS.has(k))) continue;
    const key = keys.join('+');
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
    keys: extractKeysFromItem(m),
  }));

  // 2. Drug + Drug & Natural Remedy + Drug Interactions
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

  // 3. Drug + Food / Alcohol general reminders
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

function parseMinutes(hhmm: string): number | null {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function circularMinuteDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1440 - diff);
}

export interface ScheduleSafetyEntry {
  medication: Pick<Medication, 'name' | 'inn' | 'category' | 'preparation_note'>;
  times: string[];
  meal_relation?: Course['meal_relation'];
}

export function evaluateFullScheduleSafety(params: {
  entries: ScheduleSafetyEntry[];
  conditions?: Array<Pick<MedicalCondition, 'name' | 'icd_code' | 'status'>>;
  member?: Partial<Pick<FamilyMember, 'allergies' | 'chronic_conditions' | 'birth_year' | 'sex' | 'lifestyle_notes'>>;
}): SafetyAlert[] {
  const { entries, conditions = [], member } = params;
  if (entries.length === 0) return [];

  const baseAlerts = evaluateMedicationSafety(entries.map((e) => e.medication));
  const alerts: SafetyAlert[] = [...baseAlerts];
  const seenIds = new Set(alerts.map((a) => a.id));

  const pushUnique = (alert: SafetyAlert) => {
    if (!seenIds.has(alert.id)) {
      seenIds.add(alert.id);
      alerts.push(alert);
    }
  };

  const enriched = entries.map((entry) => {
    const keys = extractKeysFromItem(entry.medication);
    const isNatural =
      entry.medication.category === 'natural_remedy' ||
      (keys.length > 0 && keys.every((k) => NATURAL_KEYS.has(k)));
    return { ...entry, keys, isNatural };
  });

  const naturalEntries = enriched.filter((e) => e.isNatural);
  const drugEntries = enriched.filter((e) => !e.isNatural);

  // 1. Exact Schedule Time-Spacing Checks (Natural Remedy / Drink vs. Pharmacy Medications)
  for (const nat of naturalEntries) {
    const hasFlax = nat.keys.includes('flaxseed');
    const hasTeaOrCoffee = nat.keys.includes('tea') || nat.keys.includes('coffee');
    const hasDairy = nat.keys.includes('dairy');

    for (const drug of drugEntries) {
      for (const tNat of nat.times) {
        const mNat = parseMinutes(tNat);
        if (mNat === null) continue;
        for (const tDrug of drug.times) {
          const mDrug = parseMinutes(tDrug);
          if (mDrug === null) continue;
          const diff = circularMinuteDiff(mNat, mDrug);

          if (hasFlax && diff < 90) {
            pushUnique({
              id: `timing-flax-${drug.medication.name}`,
              severity: 'warning',
              category: 'schedule_advice',
              title: `${nat.medication.name} (${tNat}) слишком близко к «${drug.medication.name}» (${tDrug})`,
              description: `Разница всего ${diff} мин. Слизь семян льна обволакивает желудок и снижает усвоение таблеток — сдвиньте приём минимум на 1,5–2 часа.`,
              medications: [nat.medication.name, drug.medication.name],
            });
          } else if (hasTeaOrCoffee && diff <= 40) {
            const isStrict = drug.keys.includes('iron') || drug.keys.includes('levothyroxine');
            pushUnique({
              id: `timing-tea-${drug.medication.name}`,
              severity: 'warning',
              category: 'schedule_advice',
              title: `${nat.medication.name} (${tNat}) рядом с «${drug.medication.name}» (${tDrug})`,
              description: isStrict
                ? `Разница ${diff} мин. Танины чая и кофе сильно мешают всасыванию «${drug.medication.name}» — разнесите их минимум на 1–2 часа и запивайте таблетку только чистой водой.`
                : `Разница ${diff} мин. Запивайте «${drug.medication.name}» чистой водой, а ${nat.medication.name.toLowerCase()} лучше выпить через 30–40 минут, чтобы таблетка полностью усвоилась.`,
              medications: [nat.medication.name, drug.medication.name],
            });
          } else if (
            hasDairy &&
            diff < 90 &&
            (drug.keys.includes('iron') || drug.keys.includes('levothyroxine') || drug.keys.includes('amoxicillin'))
          ) {
            pushUnique({
              id: `timing-dairy-${drug.medication.name}`,
              severity: 'warning',
              category: 'schedule_advice',
              title: `${nat.medication.name} (${tNat}) слишком близко к «${drug.medication.name}» (${tDrug})`,
              description: `Разница ${diff} мин. Кальций из молочных продуктов снижает усвоение «${drug.medication.name}» — сделайте перерыв 1,5–2 часа.`,
              medications: [nat.medication.name, drug.medication.name],
            });
          }
        }
      }
    }
  }

  // 2. Medical Card Diagnoses & Allergies Cross-Check
  const diagHaystack = [
    ...conditions.filter((c) => c.status !== 'past').map((c) => `${c.name} ${c.icd_code || ''}`),
    member?.chronic_conditions || '',
  ]
    .join(' ')
    .toLowerCase();
  const allergyHaystack = (member?.allergies || '').toLowerCase();

  const hasDiabetes = /диабет|гиперглик|предиабет|\be10\b|\be11\b/i.test(diagHaystack);
  const hasGastritis = /гастрит|язв|гэрб|рефлюкс|изжог|\bk25\b|\bk26\b|\bk29\b|\bk21\b/i.test(diagHaystack);
  const hasHypertension = /гипертон|гипертенз|давлен|аритм|\bi10\b|\bi11\b/i.test(diagHaystack);

  for (const nat of naturalEntries) {
    const name = nat.medication.name;
    const keys = nat.keys;

    // Allergies (critical!)
    if (keys.includes('honey') && /мёд|мед|пыльц|пчел|пчёл|прополис/i.test(allergyHaystack)) {
      pushUnique({
        id: `allergy-honey-${name}`,
        severity: 'critical',
        category: 'schedule_advice',
        title: `Отмечена аллергия: осторожно с «${name}»`,
        description: `В разделе «Здоровье» указана аллергия (${member?.allergies}). Мёд и продукты пчеловодства могут вызвать реакцию — уберите их из расписания или проконсультируйтесь с врачом.`,
        medications: [name],
      });
    }
    if (keys.includes('chamomile') && /ромашк|амброз|полын|пыльц|трав/i.test(allergyHaystack)) {
      pushUnique({
        id: `allergy-chamomile-${name}`,
        severity: 'critical',
        category: 'schedule_advice',
        title: `Аллергия на травы/пыльцу: проверьте «${name}»`,
        description: `В разделе «Здоровье» указана аллергия (${member?.allergies}). Ромашка относится к семейству астровых и может давать перекрёстную реакцию.`,
        medications: [name],
      });
    }
    if ((keys.includes('lemon') || keys.includes('grapefruit')) && /цитрус|лимон|апельсин/i.test(allergyHaystack)) {
      pushUnique({
        id: `allergy-citrus-${name}`,
        severity: 'critical',
        category: 'schedule_advice',
        title: `Аллергия на цитрусовые: осторожно с «${name}»`,
        description: `В профиле указана аллергия (${member?.allergies}). Избегайте цитрусовых в ежедневном расписании.`,
        medications: [name],
      });
    }

    // Diagnoses
    if (keys.includes('honey') && hasDiabetes) {
      pushUnique({
        id: `diag-diabetes-honey-${name}`,
        severity: 'warning',
        category: 'schedule_advice',
        title: `${name} при повышенном сахаре / диабете`,
        description:
          'В разделе «Здоровье» указан диабет. Мёд быстро повышает уровень сахара в крови — ограничивайтесь не более 1 ч. л. после основного приёма пищи или замените на несладкий травяной чай.',
        medications: [name],
      });
    }

    if (
      hasGastritis &&
      (keys.includes('garlic') || keys.includes('ginger') || keys.includes('lemon') || keys.includes('rosehip') || keys.includes('cranberry'))
    ) {
      pushUnique({
        id: `diag-gastritis-${name}`,
        severity: 'warning',
        category: 'schedule_advice',
        title: `${name}: берегите желудок`,
        description:
          'В разделе «Здоровье» отмечен гастрит. Острые и кислые натуральные средства могут раздражать слизистую желудка — принимайте строго после еды и прекратите при появлении изжоги.',
        medications: [name],
      });
    }

    if (hasHypertension && (keys.includes('coffee') || keys.includes('licorice'))) {
      pushUnique({
        id: `diag-bp-${name}`,
        severity: 'warning',
        category: 'schedule_advice',
        title: `${name} при повышенном давлении`,
        description:
          'При склонности к повышенному давлению крепкий кофе и солодка могут вызывать скачки давления и учащать пульс. Следите за показателями тонометра.',
        medications: [name],
      });
    }

    // 3. Practical Care & Preparation Advice (info) for common daily natural habits
    if (keys.includes('honey') && keys.includes('tea')) {
      const freqNote =
        nat.times.length >= 2
          ? `У вас запланировано ${nat.times.length} приёма в день (${nat.times.join(', ')}): не кладите более 1 ч. л. мёда на чашку.`
          : 'Кладите 1 ч. л. мёда в тёплый чай (40–50 °C), а не в кипяток — так сохраняются полезные свойства.';
      pushUnique({
        id: `tip-tea-honey-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}» в вашем графике`,
        description: `${freqNote} Добавляйте мёд в тёплый (не кипящий) чай и запивайте таблетки чистой водой за 30–40 минут до чаепития.`,
        medications: [name],
      });
    } else if (keys.includes('honey')) {
      pushUnique({
        id: `tip-honey-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}»`,
        description:
          'Не растворяйте мёд в кипятке (выше 60 °C) и учитывайте его как добавленный сахар — обычно достаточно 1–2 ч. л. в день.',
        medications: [name],
      });
    } else if (keys.includes('tea')) {
      pushUnique({
        id: `tip-tea-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}»`,
        description:
          'Не запивайте таблетки чаем — танины могут ослаблять всасывание лекарств. Делайте паузу 30–40 минут и избегайте крепкого чая на ночь.',
        medications: [name],
      });
    } else if (keys.includes('chamomile')) {
      pushUnique({
        id: `tip-chamomile-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}»`,
        description:
          'Тёплый отвар ромашки хорошо подходит вечером после еды и обычно мягко сочетается с базовой терапией. Пейте отдельно от таблеток (перерыв 30 мин).',
        medications: [name],
      });
    } else if (keys.includes('rosehip')) {
      pushUnique({
        id: `tip-rosehip-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}»`,
        description:
          'Настой шиповника богат витамином C: пейте его после еды и ополаскивайте рот водой для защиты зубной эмали.',
        medications: [name],
      });
    } else if (keys.includes('seabuckthorn')) {
      pushUnique({
        id: `tip-seabuckthorn-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Совет по «${name}»`,
        description:
          'Облепиховое масло мягко обволакивает слизистую: делайте перерыв 1 час с таблетками, чтобы масло не замедлило их всасывание.',
        medications: [name],
      });
    } else if (
      !alerts.some((a) => (a.medications ?? []).includes(name) && (a.severity === 'critical' || a.severity === 'warning'))
    ) {
      pushUnique({
        id: `tip-generic-natural-${name}`,
        severity: 'info',
        category: 'schedule_advice',
        title: `Народное средство «${name}» учтено в графике`,
        description:
          'Запивайте аптечные таблетки только чистой водой и соблюдайте перерыв 30–60 минут с травами, настоями и домашними средствами. Если появятся необычные симптомы, обсудите сочетание с врачом.',
        medications: [name],
      });
    }
  }

  // 4. Profile Lifestyle & Age-Aware Practical Tips
  const lifestyle = (member?.lifestyle_notes || '').toLowerCase();
  if (lifestyle && /кофе|кофеин|эспрессо|капучино/i.test(lifestyle)) {
    const coffeeSensitive = drugEntries.find(
      (d) =>
        d.keys.includes('levothyroxine') ||
        d.keys.includes('iron') ||
        d.keys.includes('calcium'),
    );
    if (coffeeSensitive) {
      pushUnique({
        id: `profile-coffee-${coffeeSensitive.medication.name}`,
        severity: 'warning',
        category: 'schedule_advice',
        title: `Учтено из профиля: кофе и «${coffeeSensitive.medication.name}»`,
        description: `В вашем профиле отмечена привычка пить кофе. Кофеин снижает усвоение «${coffeeSensitive.medication.name}» — делайте перерыв минимум 45–60 минут и запивайте таблетку чистой водой.`,
        medications: [coffeeSensitive.medication.name],
      });
    }
  }

  if (member?.birth_year) {
    const age = new Date().getFullYear() - member.birth_year;
    const hasNsaid = drugEntries.some(
      (d) => d.keys.includes('ibuprofen') || d.keys.includes('diclofenac') || d.keys.includes('ketoprofen'),
    );
    if (age >= 65 && hasNsaid) {
      pushUnique({
        id: 'profile-age-nsaid',
        severity: 'warning',
        category: 'schedule_advice',
        title: 'Бережный приём обезболивающих (с учётом возраста)',
        description:
          'С учётом вашего возраста из профиля обезболивающие группы НПВС лучше принимать минимальным курсом строго после еды и под контролем давления и самочувствия желудка.',
      });
    }
  }

  // Sort: critical -> interaction/schedule warnings -> info tips -> generic food_alcohol reminders
  const priorityScore = (a: SafetyAlert): number => {
    if (a.severity === 'critical') return 0;
    if (a.severity === 'warning' && a.category !== 'food_alcohol') return 1;
    if (a.severity === 'info') return 2;
    return 3;
  };

  return alerts.sort((a, b) => priorityScore(a) - priorityScore(b));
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
