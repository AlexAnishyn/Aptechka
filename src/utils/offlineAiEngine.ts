import type { AptetchkaDatabase, FamilyMember, Medication } from '../types/models';
import { evaluateFullScheduleSafety, evaluateMedicationSafety } from './safetyEngine';
import { buildDailySchedule, getExpiryInfo, toIsoDate } from './scheduleEngine';
import { correctMedicalSpeech } from './speechMedicalCorrector';

const HYPOTHETICAL_NATURAL_MATCHERS: Array<{
  patterns: RegExp[];
  name: string;
  inn: string;
}> = [
  { patterns: [/чай.{0,12}(мёд|мед)|мёд.{0,12}ча[йяюе]/i], name: 'Чай с мёдом', inn: 'Чай + Мёд (Tea + Honey)' },
  { patterns: [/(семен\w*\s+льна|льнян\w*|\bл[её]н\b|\bльна\b)/i], name: 'Семена льна', inn: 'Семена льна (Flaxseed)' },
  { patterns: [/чеснок/i], name: 'Чеснок', inn: 'Чеснок (Garlic)' },
  { patterns: [/зверобо/i], name: 'Зверобой', inn: 'Зверобой (St. Johns Wort)' },
  { patterns: [/имбир/i], name: 'Имбирь', inn: 'Имбирь (Ginger)' },
  { patterns: [/ромашк/i], name: 'Отвар ромашки', inn: 'Ромашка (Chamomile)' },
  { patterns: [/шиповник/i], name: 'Отвар шиповника', inn: 'Шиповник (Rosehip)' },
  { patterns: [/пустырник|валериан|боярышник/i], name: 'Успокоительный сбор', inn: 'Пустырник (Motherwort)' },
  { patterns: [/солодк/i], name: 'Корень солодки', inn: 'Солодка (Licorice)' },
  { patterns: [/малин|липов|лип[ауы]/i], name: 'Чай с малиной / липой', inn: 'Малина + Чай' },
  { patterns: [/облепих/i], name: 'Облепиховое масло', inn: 'Облепиха' },
  { patterns: [/куркум/i], name: 'Куркума', inn: 'Куркума (Turmeric)' },
  { patterns: [/клюкв/i], name: 'Клюква / морс', inn: 'Клюква (Cranberry)' },
  { patterns: [/\bм[её]д[ауо]?м?\b/i], name: 'Мёд', inn: 'Мёд (Honey)' },
  { patterns: [/лимон/i], name: 'Чай с лимоном', inn: 'Лимон + Чай' },
];

interface OfflineDrugReference {
  names: string[];
  inn: string;
  group: string;
  purpose: string;
  foodRule: string;
  avoid: string;
  seeDoctor: string;
}

export const OFFLINE_DRUG_ENCYCLOPEDIA: OfflineDrugReference[] = [
  {
    names: ['амлодипин', 'норваск', 'амлодак'],
    inn: 'Амлодипин (Amlodipine)',
    group: 'От давления (блокатор кальциевых каналов)',
    purpose: 'Плавно расширяет сосуды и удерживает давление в норме 24 часа.',
    foodRule: 'Принимают 1 раз в сутки, независимо от еды, запивая чистой водой.',
    avoid: 'Нельзя сочетать с грейпфрутом и грейпфрутовым соком.',
    seeDoctor: 'При выраженных отёках голеней или давлении ниже 100/60.',
  },
  {
    names: ['кардиомагнил', 'аспирин кардио', 'тромбо асс', 'ацетилсалициловая'],
    inn: 'Ацетилсалициловая кислота (Aspirin)',
    group: 'Защита сердца и сосудов (антиагрегант)',
    purpose: 'Снижает риск образования тромбов в сосудах сердца и мозга.',
    foodRule: 'Лучше после ужина, запивая стаканом воды.',
    avoid: 'Осторожно с ибупрофеном и другими обезболивающими НПВС, а также с алкоголем.',
    seeDoctor: 'При болях в желудке, тёмном стуле или беспричинных синяках.',
  },
  {
    names: ['бисопролол', 'конкор', 'коронал'],
    inn: 'Бисопролол (Bisoprolol)',
    group: 'От давления и учащённого пульса (бета-блокатор)',
    purpose: 'Замедляет частый пульс, снижает давление и нагрузку на сердце.',
    foodRule: 'Утром 1 раз в день, до или во время завтрака.',
    avoid: 'Нельзя резко бросать приём — дозу снижают только постепенно с врачом.',
    seeDoctor: 'Если пульс стал реже 50 ударов в минуту или появилась сильная одышка.',
  },
  {
    names: ['аторвастатин', 'липримар', 'розувастатин', 'крестор'],
    inn: 'Статины (Atorvastatin / Rosuvastatin)',
    group: 'Снижение холестерина',
    purpose: 'Снижает уровень «плохого» холестерина и защищает сосуды от бляшек.',
    foodRule: '1 раз в день (аторвастатин обычно вечером), еда почти не влияет.',
    avoid: 'Избегайте грейпфрутового сока и избытка алкоголя.',
    seeDoctor: 'При необычной ломоте или слабости в мышцах.',
  },
  {
    names: ['омепразол', 'омез', 'нольпаза', 'пантопразол'],
    inn: 'Омепразол (Omeprazole)',
    group: 'Защита желудка от изжоги и кислоты',
    purpose: 'Снижает кислотность желудка, помогает при изжоге и защищает слизистую.',
    foodRule: 'Утром за 30 минут до завтрака, глотать капсулу целиком.',
    avoid: 'Не разжёвывайте капсулу и не запивайте горячим чаем.',
    seeDoctor: 'Если изжога сохраняется дольше 14 дней.',
  },
  {
    names: ['парацетамол', 'панадол', 'эффералган'],
    inn: 'Парацетамол (Paracetamol)',
    group: 'Жаропонижающее и обезболивающее',
    purpose: 'Снижает температуру и уменьшает головную, зубную или мышечную боль.',
    foodRule: 'После еды, запивая водой. Перерыв между приёмами не меньше 4 часов.',
    avoid: 'Полностью исключите алкоголь и не смешивайте с порошками от простуды (риск двойной дозы).',
    seeDoctor: 'Если температура выше 38,5 °C держится более 3 дней.',
  },
  {
    names: ['ибупрофен', 'нурофен', 'миг'],
    inn: 'Ибупрофен (Ibuprofen)',
    group: 'Обезболивающее и противовоспалительное (НПВС)',
    purpose: 'Облегчает боль в голове, суставах, спине и снижает жар.',
    foodRule: 'Строго после еды для защиты желудка.',
    avoid: 'Конфликтует с Кардиомагнилом/Аспирином и раздражает желудок при частом приёме.',
    seeDoctor: 'При боли в животе, отёках или скачке давления.',
  },
  {
    names: ['метформин', 'глюкофаж', 'сиофор'],
    inn: 'Метформин (Metformin)',
    group: 'Контроль сахара крови',
    purpose: 'Помогает снизить и стабилизировать уровень глюкозы в крови.',
    foodRule: 'Во время или сразу после еды, чтобы уменьшить дискомфорт в животе.',
    avoid: 'Нельзя сочетать с алкоголем (риск лактоацидоза).',
    seeDoctor: 'При сильной слабости, тошноте или резком снижении сахара.',
  },
  {
    names: ['лозартан', 'лориста', 'козаар', 'эналаприл', 'энап'],
    inn: 'Лозартан / Эналаприл (Losartan / Enalapril)',
    group: 'Базовая терапия давления',
    purpose: 'Поддерживает ровное давление и защищает почки и сердце.',
    foodRule: 'Ежедневно в одно и то же время, независимо от еды.',
    avoid: 'Осторожно с калийсберегающими мочегонными (спиронолактон) и заменами соли с калием.',
    seeDoctor: 'При появлении отёка губ/лица или сильного сухого кашля.',
  },
  {
    names: ['но-шпа', 'дротаверин'],
    inn: 'Дротаверин (Drotaverine)',
    group: 'Спазмолитик',
    purpose: 'Снимает спазмы гладких мышц в животе и кишечнике.',
    foodRule: 'Запивать водой, независимо от еды.',
    avoid: 'Не маскируйте обезболивающими острую резкую боль в животе.',
    seeDoctor: 'При острой нестихающей боли в животе или температуре.',
  },
  {
    names: ['смекта', 'полисорб', 'энтеросгель'],
    inn: 'Сорбенты (Диосмектит / Кремния диоксид)',
    group: 'Помощь при расстройстве желудка и отравлении',
    purpose: 'Связывает токсины и помогает при диарее или вздутии.',
    foodRule: 'Разводить водой; пить отдельно от других лекарств.',
    avoid: 'Делайте перерыв не менее 1,5–2 часов между сорбентом и любыми другими таблетками, иначе они не подействуют.',
    seeDoctor: 'При высокой температуре, сильной слабости или признаках обезвоживания.',
  },
  {
    names: ['левотироксин', 'эутирокс', 'l-тироксин'],
    inn: 'Левотироксин натрия (Levothyroxine)',
    group: 'Поддержка щитовидной железы',
    purpose: 'Восполняет гормон щитовидной железы и поддерживает обмен веществ.',
    foodRule: 'Строго утром натощак за 30–60 минут до завтрака и кофе, только чистой водой.',
    avoid: 'Не запивайте кофе, молоком и не пейте вместе с кальцием или железом.',
    seeDoctor: 'При учащённом сердцебиении, дрожи или бессоннице.',
  },
];

const SYMPTOM_SYNONYMS: Array<{ keys: string[]; label: string; searchTerms: string[] }> = [
  {
    keys: ['голов', 'башк', 'мигрен', 'виск'],
    label: 'головной боли',
    searchTerms: ['голов', 'боль', 'парацетамол', 'ибупрофен', 'цитрамон'],
  },
  {
    keys: ['температур', 'жар', 'знобит', 'лихорад', 'простуд'],
    label: 'температуры и простуды',
    searchTerms: ['температур', 'жар', 'простуд', 'парацетамол', 'ибупрофен', 'насморк'],
  },
  {
    keys: ['давлен', 'гипертон', 'тонометр'],
    label: 'контроля давления',
    searchTerms: ['давлен', 'гипертон', 'амлодипин', 'бисопролол', 'лозартан', 'эналаприл'],
  },
  {
    keys: ['живот', 'желуд', 'изжог', 'тошн', 'отравлен', 'диаре'],
    label: 'желудка и изжоги',
    searchTerms: ['живот', 'желуд', 'изжог', 'омепразол', 'смекта', 'но-шпа'],
  },
  {
    keys: ['нос', 'насморк', 'заложен'],
    label: 'заложенности носа',
    searchTerms: ['нос', 'насморк', 'спрей', 'називин'],
  },
  {
    keys: ['кашел', 'кашл', 'горл'],
    label: 'кашля',
    searchTerms: ['кашел', 'синекод', 'горл'],
  },
];

export function answerOfflineAssistant(
  rawQuestion: string,
  db: AptetchkaDatabase,
  activeMember: FamilyMember | undefined,
): { answer: string; hasWarning: boolean } {
  const corrected = correctMedicalSpeech(
    rawQuestion,
    db.medications.map((m) => m.name),
  );
  const q = corrected.toLowerCase();
  const today = toIsoDate(new Date());
  const memberId = activeMember?.id || db.active_member_id;

  const memberCourses = db.courses.filter(
    (c) => c.is_active && (!c.member_id || c.member_id === memberId),
  );
  const scheduleEntries = memberCourses
    .map((c) => {
      const med = db.medications.find((m) => m.id === c.medication_id);
      if (!med) return null;
      return { course: c, medication: med };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const activeMeds = scheduleEntries.map((e) => e.medication);
  const memberConditions = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  );

  const alerts = evaluateFullScheduleSafety({
    entries: scheduleEntries.map((e) => ({
      medication: e.medication,
      times: e.course.times,
      meal_relation: e.course.meal_relation,
    })),
    conditions: memberConditions,
    member: activeMember,
  });
  const memberName = activeMember?.name || db.profile.name || 'вы';

  // 0. Live today's schedule status ("сколько осталось принять / выпить", "что осталось на сегодня")
  if (
    /(осталось|остается|ближайш|следующ|сколько).*(принять|выпить|пить|прием|сегодня|вечером|утром|днем|ночью)/.test(
      q,
    ) &&
    !/аптечк|аптек|упаковк|запас/.test(q)
  ) {
    const memberLogs = db.intake_logs.filter((l) => !l.member_id || l.member_id === memberId);
    const todaySchedule = buildDailySchedule(memberCourses, db.medications, memberLogs, today);
    const pending = todaySchedule.filter((d) => d.status !== 'taken');
    const takenCount = todaySchedule.length - pending.length;
    if (todaySchedule.length === 0) {
      return {
        answer: 'На сегодня приёмов в расписании не запланировано.',
        hasWarning: false,
      };
    }
    if (pending.length === 0) {
      return {
        answer: `На сегодня всё выполнено: выпито ${takenCount} из ${todaySchedule.length}. Невыпитых приёмов не осталось.`,
        hasWarning: false,
      };
    }
    const list = pending
      .map((d) => `• ${d.log?.snoozed_until || d.time} — ${d.medication.name} (${d.course.dose_text})`)
      .join('\n');
    return {
      answer: `Сегодня выпито ${takenCount} из ${todaySchedule.length}. Осталось принять (${pending.length}):\n${list}`,
      hasWarning: false,
    };
  }

  // 1. Specific drug lookup in local Russian encyclopedia
  const matchedEncyclopedia = OFFLINE_DRUG_ENCYCLOPEDIA.find((entry) =>
    entry.names.some((n) => q.includes(n)),
  );
  if (matchedEncyclopedia && !q.includes('совместим') && !q.includes('график') && !q.includes('расписан')) {
    const inStock = db.medications.find(
      (m) =>
        m.in_pharmacy !== false &&
        matchedEncyclopedia.names.some(
          (n) => m.name.toLowerCase().includes(n) || m.inn.toLowerCase().includes(n),
        ),
    );
    const stockNote = inStock
      ? `В вашей домашней аптечке: ${inStock.name} (${inStock.dosage}), остаток ${inStock.quantity_current} ${inStock.unit}, годен до ${inStock.expiry_date}.`
      : 'В домашней аптечке этот препарат сейчас не записан.';

    // Check if adding this drug conflicts with active courses
    const hypotheticalAlerts = evaluateMedicationSafety([
      ...activeMeds,
      { name: matchedEncyclopedia.names[0], inn: matchedEncyclopedia.inn },
    ]);
    const extraConflict = hypotheticalAlerts.find((a) => a.severity === 'critical');

    const parts = [
      `${matchedEncyclopedia.inn} — ${matchedEncyclopedia.group}.`,
      `• Для чего: ${matchedEncyclopedia.purpose}`,
      `• Как принимать: ${matchedEncyclopedia.foodRule}`,
      `• Чего избегать: ${matchedEncyclopedia.avoid}`,
      `• Когда к врачу: ${matchedEncyclopedia.seeDoctor}`,
      stockNote,
    ];
    if (extraConflict) {
      parts.push(`Внимание по вашим курсам: ${extraConflict.title} — ${extraConflict.description}`);
    }
    return {
      answer: parts.join('\n\n'),
      hasWarning: Boolean(extraConflict),
    };
  }

  // 2. Specific natural remedy / drink question (e.g. "Можно ли мне чай с мёдом?", "Можно ли зверобой?")
  const mentionedNatural = HYPOTHETICAL_NATURAL_MATCHERS.find((m) =>
    m.patterns.some((re) => re.test(q)),
  );
  if (
    mentionedNatural &&
    !q.includes('график') &&
    !q.includes('расписан') &&
    !q.includes('разобра')
  ) {
    const alreadyInSchedule = scheduleEntries.some(
      (e) =>
        e.medication.name.toLowerCase().includes(mentionedNatural.name.toLowerCase()) ||
        e.medication.inn.toLowerCase().includes(mentionedNatural.name.toLowerCase()),
    );
    const testEntries = alreadyInSchedule
      ? scheduleEntries.map((e) => ({
          medication: e.medication,
          times: e.course.times,
          meal_relation: e.course.meal_relation,
        }))
      : [
          ...scheduleEntries.map((e) => ({
            medication: e.medication,
            times: e.course.times,
            meal_relation: e.course.meal_relation,
          })),
          {
            medication: {
              name: mentionedNatural.name,
              inn: mentionedNatural.inn,
              category: 'natural_remedy' as const,
            },
            times: ['09:30', '17:00'],
          },
        ];

    const fullChecked = evaluateFullScheduleSafety({
      entries: testEntries,
      conditions: memberConditions,
      member: activeMember,
    });
    const relevant = fullChecked.filter(
      (a) =>
        (a.medications ?? []).some((m) =>
          m.toLowerCase().includes(mentionedNatural.name.toLowerCase().split(' ')[0]),
        ) || a.category === 'schedule_advice',
    );
    const hasRisk = relevant.some((a) => a.severity === 'critical' || a.severity === 'warning');
    const medNames = scheduleEntries
      .filter((e) => e.medication.category !== 'natural_remedy')
      .map((e) => `${e.medication.name} (${e.course.times.join(', ')})`)
      .join(', ');

    const lines = relevant.map((a) => `• ${a.title}: ${a.description}`).join('\n');
    const header = alreadyInSchedule
      ? `«${mentionedNatural.name}» уже учтено в вашем расписании (${memberName}).`
      : `Проверка «${mentionedNatural.name}» с вашим текущим графиком (${memberName})${medNames ? `: ${medNames}` : ''}.`;

    return {
      answer: `${header}\n\n${
        lines ||
        `Явных конфликтов с вашими текущими курсами не выявлено. Запивайте таблетки чистой водой и соблюдайте перерыв 30–60 минут с «${mentionedNatural.name}».`
      }\n\nСовет: вы можете добавить «${mentionedNatural.name}» прямо в расписание во вкладке «Курсы → Народное средство / напиток», чтобы приложение учитывало точное время приёма.`,
      hasWarning: hasRisk,
    };
  }

  // 3. Full schedule + natural remedies + compatibility review
  if (
    q.includes('совместим') ||
    q.includes('провер') ||
    q.includes('конфликт') ||
    q.includes('вместе') ||
    q.includes('график') ||
    q.includes('расписан') ||
    q.includes('разобра') ||
    q.includes('народн') ||
    q.includes('трав') ||
    q.includes('совет')
  ) {
    if (scheduleEntries.length === 0) {
      return {
        answer: `У профиля «${memberName}» сейчас нет активных курсов. Добавьте лекарства или народные средства (например, чай с мёдом, семена льна, травяной отвар) во вкладке «Курсы», и я разберу весь график с учётом ваших особенностей здоровья.`,
        hasWarning: false,
      };
    }

    const drugsText = scheduleEntries
      .filter((e) => e.medication.category !== 'natural_remedy')
      .map((e) => `${e.medication.name} (${e.course.times.join(', ')})`)
      .join(', ');
    const naturalsText = scheduleEntries
      .filter((e) => e.medication.category === 'natural_remedy')
      .map((e) => `${e.medication.name} (${e.course.times.join(', ')})`)
      .join(', ');

    const summaryParts = [
      `Разбор графика для «${memberName}»:`,
      drugsText ? `• Лекарства: ${drugsText}` : '',
      naturalsText
        ? `• Народные средства и напитки: ${naturalsText}`
        : '• Народные средства и напитки в расписании пока не добавлены (вы можете добавить, например, чай с мёдом или травы во вкладке «Курсы»).',
    ].filter(Boolean);

    if (alerts.length === 0) {
      return {
        answer: `${summaryParts.join('\n')}\n\nДублирования веществ (МНН) и конфликтов по времени не выявлено. Запивайте таблетки только чистой водой и не меняйте дозировку без врача.`,
        hasWarning: false,
      };
    }
    const lines = alerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
    const hasRisk = alerts.some((a) => a.severity === 'critical' || a.severity === 'warning');
    return {
      answer: `${summaryParts.join('\n')}\n\nРекомендации и на что обратить внимание:\n${lines}\n\nНе отменяйте назначенные препараты самостоятельно — при вопросах обсудите этот список с врачом.`,
      hasWarning: hasRisk,
    };
  }

  // 4. Food / coffee / grapefruit / alcohol
  if (
    q.includes('кофе') ||
    q.includes('грейпфрут') ||
    q.includes('чай') ||
    q.includes('алкогол') ||
    q.includes('вино') ||
    q.includes('ед')
  ) {
    const foodAlerts = alerts.filter(
      (a) => a.category === 'food_alcohol' || a.category === 'schedule_advice',
    );
    if (foodAlerts.length > 0) {
      const notes = foodAlerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
      return {
        answer: `По текущему курсу (${memberName}) есть важные рекомендации по питанию, напиткам и режиму:\n\n${notes}\n\nБезопасное правило: запивайте лекарства чистой водой и делайте паузу 30–40 минут перед чаем или кофе.`,
        hasWarning: foodAlerts.some((a) => a.severity === 'critical' || a.severity === 'warning'),
      };
    }
    return {
      answer:
        'Для надёжного действия лекарств запивайте их чистой водой комнатной температуры. Кофе, крепкий чай, грейпфрутовый сок и алкоголь лучше не совмещать с приёмом таблеток — выдерживайте минимум 30–40 минут до чая/кофе и полностью исключите алкоголь на время курсов.',
      hasWarning: false,
    };
  }

  // 5. Symptom -> Home Pharmacy search (smart fuzzy match, actual pharmacy inventory only)
  const matchedSymptom = SYMPTOM_SYNONYMS.find((s) => s.keys.some((k) => q.includes(k)));
  if (matchedSymptom || q.includes('аптечк') || q.includes('что выпить') || q.includes('болит')) {
    const searchTerms = matchedSymptom ? matchedSymptom.searchTerms : q.split(/\s+/).filter((w) => w.length >= 4);
    const matches = db.medications.filter((m) => {
      if (m.in_pharmacy === false) return false;
      const exp = getExpiryInfo(m.expiry_date, today);
      if (exp.status === 'expired' || m.quantity_current <= 0) return false;
      const hay = `${m.name} ${m.inn} ${m.indications} ${m.simple_guide.purpose}`.toLowerCase();
      return searchTerms.some((term) => hay.includes(term));
    });

    if (matches.length > 0) {
      const lines = matches
        .slice(0, 3)
        .map(
          (m) =>
            `• ${m.name} (${m.dosage}) — осталось ${m.quantity_current} ${m.unit}. ${m.simple_guide.purpose} ${m.simple_guide.with_food}`,
        )
        .join('\n');
      const allergyNote = activeMember?.allergies
        ? `\nУчтите ваши аллергии из профиля: ${activeMember.allergies}.`
        : '';
      return {
        answer: `Офлайн-поиск в вашей аптечке${matchedSymptom ? ` (для ${matchedSymptom.label})` : ''} нашёл действующие препараты:\n\n${lines}${allergyNote}\n\nЕсли симптом необычный или сильный, обязательно измерьте давление/температуру и свяжитесь с врачом.`,
        hasWarning: false,
      };
    }
    return {
      answer: `В вашей домашней аптечке сейчас нет подходящего препарата с неистёкшим сроком годности${
        matchedSymptom ? ` для ${matchedSymptom.label}` : ''
      }. Посмотрите просроченные позиции во вкладке «Аптечка» и уточните замену у врача или фармацевта.`,
      hasWarning: false,
    };
  }

  // 5. Personal Health Profile / Conditions summary
  if (
    q.includes('диагноз') ||
    q.includes('медкарт') ||
    q.includes('здоров') ||
    q.includes('профил') ||
    q.includes('обо мне') ||
    q.includes('болезн') ||
    q.includes('заболеван')
  ) {
    const memberConditions = (db.medical_conditions || []).filter(
      (c) => !c.member_id || c.member_id === memberId,
    );
    const pYear = activeMember?.birth_year ?? db.profile.birth_year;
    const pAge = pYear ? new Date().getFullYear() - pYear : null;
    const sexLabel =
      activeMember?.sex === 'female'
        ? 'женский'
        : activeMember?.sex === 'male'
          ? 'мужской'
          : '';
    const bmi =
      activeMember?.height_cm && activeMember?.weight_kg && activeMember.height_cm > 50
        ? (activeMember.weight_kg / Math.pow(activeMember.height_cm / 100, 2)).toFixed(1)
        : null;

    const baseFacts = [
      pYear ? `Возраст: ~${pAge} лет (${pYear} г.р.)` : '',
      sexLabel ? `Пол: ${sexLabel}` : '',
      activeMember?.height_cm && activeMember?.weight_kg
        ? `Рост/вес: ${activeMember.height_cm} см / ${activeMember.weight_kg} кг${bmi ? ` (ИМТ ${bmi})` : ''}`
        : '',
      activeMember?.blood_type ? `Группа крови: ${activeMember.blood_type}` : '',
      `Аллергии: ${activeMember?.allergies || 'не указаны'}`,
      activeMember?.lifestyle_notes ? `Образ жизни и заметки: ${activeMember.lifestyle_notes}` : '',
    ]
      .filter(Boolean)
      .join('\n• ');

    if (memberConditions.length > 0) {
      const list = memberConditions
        .map(
          (c) =>
            `• ${c.name}${c.icd_code ? ` (МКБ-10: ${c.icd_code})` : ''}${c.doctor_info ? ` — ${c.doctor_info}` : ''}`,
        )
        .join('\n');
      return {
        answer: `Ваш профиль (${memberName}):\n• ${baseFacts}\n\nОсобенности здоровья и наблюдения:\n${list}\n\nВсё это учитывается при проверке графика и советах. Обновить данные можно во вкладке «Здоровье».`,
        hasWarning: false,
      };
    }
    return {
      answer: `Ваш профиль (${memberName}):\n• ${baseFacts}\n\nОсобенности здоровья пока не добавлены. Откройте вкладку «Здоровье», чтобы дополнить профиль, надиктовать наблюдения голосом или загрузить фото выписки.`,
      hasWarning: false,
    };
  }

  // 6. Prescription explanation
  if (q.includes('рецепт') || q.includes('объясн')) {
    const rx = db.prescriptions[0];
    if (rx) {
      return {
        answer: `Последнее сохранённое назначение: «${rx.title}» (${rx.doctor_info}, дата ${rx.date_issued}).\n\nРекомендации врача: ${rx.notes || 'без дополнительных заметок'}.\n\nВы можете открыть оригинал бланка во вкладке «Курсы → Сохранённые назначения» или отсканировать новый.`,
        hasWarning: false,
      };
    }
  }

  const condCount = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  ).length;
  const greetingPrefix = activeMember?.name ? `${activeMember.name}, я` : 'Я';

  return {
    answer: `${greetingPrefix} работаю в автономном режиме и учитываю ваш профиль (активных курсов: ${activeMeds.length}, записей в разделе «Здоровье»: ${condCount}, препаратов в аптечке: ${db.medications.filter((m) => m.in_pharmacy !== false).length}).\n\nВы можете спросить:\n• про конкретное лекарство или народное средство (например, «можно ли пить чай с мёдом?» или «как пить Омепразол»);\n• разобрать ваш график с лекарствами и народными средствами;\n• что есть в аптечке от головной боли, давления, температуры или изжоги;\n• какие данные и особенности записаны в вашем профиле.`,
    hasWarning: alerts.some((a) => a.severity === 'critical'),
  };
}
