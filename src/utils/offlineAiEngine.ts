import type { AptetchkaDatabase, FamilyMember, Medication } from '../types/models';
import { evaluateMedicationSafety } from './safetyEngine';
import { getExpiryInfo, toIsoDate } from './scheduleEngine';
import { correctMedicalSpeech } from './speechMedicalCorrector';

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
  const activeMeds = memberCourses
    .map((c) => db.medications.find((m) => m.id === c.medication_id))
    .filter((m): m is Medication => Boolean(m));

  const alerts = evaluateMedicationSafety(activeMeds);
  const memberName = activeMember?.name || db.profile.name || 'вы';

  // 1. Specific drug lookup in local Russian encyclopedia
  const matchedEncyclopedia = OFFLINE_DRUG_ENCYCLOPEDIA.find((entry) =>
    entry.names.some((n) => q.includes(n)),
  );
  if (matchedEncyclopedia && !q.includes('совместим')) {
    const inStock = db.medications.find((m) =>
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

  // 2. Compatibility / interaction check
  if (q.includes('совместим') || q.includes('провер') || q.includes('конфликт') || q.includes('вместе')) {
    if (activeMeds.length === 0) {
      return {
        answer: `У профиля «${memberName}» сейчас нет активных курсов. Добавьте назначения во вкладке «Рецепты», и я офлайн проверю все препараты на дубли по МНН и совместимость.`,
        hasWarning: false,
      };
    }
    const listText = activeMeds.map((m) => `${m.name} (${m.inn})`).join(', ');
    if (alerts.length === 0) {
      return {
        answer: `Офлайн-проверка курсов (${memberName}): ${listText}.\n\nДублирования действующих веществ (МНН) и критических конфликтов не выявлено. Запивайте таблетки только чистой водой и не меняйте дозировку без врача.`,
        hasWarning: false,
      };
    }
    const lines = alerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
    return {
      answer: `Офлайн-проверка активных курсов (${memberName}): ${listText}.\n\nОбратите внимание:\n${lines}\n\nНе отменяйте назначенные препараты самостоятельно — обсудите этот список с лечащим врачом.`,
      hasWarning: true,
    };
  }

  // 3. Food / coffee / grapefruit / alcohol
  if (
    q.includes('кофе') ||
    q.includes('грейпфрут') ||
    q.includes('чай') ||
    q.includes('алкогол') ||
    q.includes('вино') ||
    q.includes('ед')
  ) {
    const foodAlerts = alerts.filter((a) => a.category === 'food_alcohol');
    if (foodAlerts.length > 0) {
      const notes = foodAlerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
      return {
        answer: `По текущему курсу (${memberName}) есть важные ограничения по питанию и напиткам:\n\n${notes}\n\nБезопасное правило: запивайте лекарства чистой водой и делайте паузу 30–40 минут перед кофе или крепким чаем.`,
        hasWarning: true,
      };
    }
    return {
      answer:
        'Для надёжного действия лекарств запивайте их чистой водой комнатной температуры. Кофе, грейпфрутовый сок и алкоголь лучше не совмещать с приёмом таблеток — выдерживайте минимум 30–40 минут до кофе и полностью исключите алкоголь на время курсов.',
      hasWarning: false,
    };
  }

  // 4. Symptom -> Home Pharmacy search (smart fuzzy match)
  const matchedSymptom = SYMPTOM_SYNONYMS.find((s) => s.keys.some((k) => q.includes(k)));
  if (matchedSymptom || q.includes('аптечк') || q.includes('что выпить') || q.includes('болит')) {
    const searchTerms = matchedSymptom ? matchedSymptom.searchTerms : q.split(/\s+/).filter((w) => w.length >= 4);
    const matches = db.medications.filter((m) => {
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

  // 5. Medical Card / Diagnoses summary
  if (q.includes('диагноз') || q.includes('медкарт') || q.includes('болезн') || q.includes('заболеван')) {
    const memberConditions = (db.medical_conditions || []).filter(
      (c) => !c.member_id || c.member_id === memberId,
    );
    if (memberConditions.length > 0) {
      const list = memberConditions
        .map((c) => `• ${c.name}${c.icd_code ? ` (МКБ-10: ${c.icd_code})` : ''}${c.doctor_info ? ` — ${c.doctor_info}` : ''}`)
        .join('\n');
      return {
        answer: `В Медкарте профиля «${memberName}» записаны диагнозы:\n\n${list}\n\nГруппа крови: ${activeMember?.blood_type || 'не указана'}. Аллергии: ${activeMember?.allergies || 'не указаны'}.\nВы можете надиктовать новый диагноз или сфотографировать выписку во вкладке «Медкарта».`,
        hasWarning: false,
      };
    }
    return {
      answer: `В Медкарте профиля «${memberName}» диагнозы пока не занесены. Откройте вкладку «Медкарта», чтобы добавить болезни вручную, надиктовать голосом или загрузить фото выписки от врача.`,
      hasWarning: false,
    };
  }

  // 6. Prescription explanation
  if (q.includes('рецепт') || q.includes('объясн')) {
    const rx = db.prescriptions[0];
    if (rx) {
      return {
        answer: `Последний сохранённый рецепт: «${rx.title}» (${rx.doctor_info}, дата ${rx.date_issued}).\n\nРекомендации врача: ${rx.notes || 'без дополнительных заметок'}.\n\nВы можете открыть оригинал бланка во вкладке «Рецепты → Архив рецептов» или отсканировать новый рецепт.`,
        hasWarning: false,
      };
    }
  }

  const condCount = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  ).length;

  return {
    answer: `Работаю в автономном офлайн-режиме для профиля «${memberName}» (активных курсов: ${activeMeds.length}, диагнозов в Медкарте: ${condCount}, препаратов в аптечке: ${db.medications.length}).\n\nВы можете спросить:\n• про конкретное лекарство (например, «как пить Омепразол» или «что за препарат Бисопролол»);\n• про совместимость ваших текущих курсов;\n• что есть в аптечке от головной боли, давления, температуры или изжоги;\n• какие диагнозы записаны в вашей Медкарте.`,
    hasWarning: alerts.some((a) => a.severity === 'critical'),
  };
}
