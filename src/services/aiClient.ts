import type {
  AptetchkaDatabase,
  BoxScanItem,
  ChatMessage,
  PrescriptionScanResult,
} from '../types/models';
import { DEMO_BOX_SCAN_RESULT, DEMO_PRESCRIPTION_SCAN_RESULT } from '../data/seedData';
import { detectRedFlags, evaluateMedicationSafety } from '../utils/safetyEngine';
import { getExpiryInfo, toIsoDate } from '../utils/scheduleEngine';

export async function checkAiHealth(): Promise<{ available: boolean; model?: string }> {
  try {
    const res = await fetch('/api/ai/health');
    if (!res.ok) return { available: false };
    return await res.json();
  } catch {
    return { available: false };
  }
}

export async function scanMedicineBox(
  images: string[],
  demoMode: boolean,
): Promise<{ items: BoxScanItem[]; isDemo: boolean }> {
  if (demoMode) {
    await new Promise((r) => setTimeout(r, 550));
    return { items: DEMO_BOX_SCAN_RESULT.items, isDemo: true };
  }

  const res = await fetch('/api/ai/scan-box', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ images }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Не удалось распознать упаковку');
  }
  return { items: Array.isArray(data.items) ? data.items : [], isDemo: false };
}

export async function scanPrescriptionImage(
  image: string,
  demoMode: boolean,
): Promise<{ result: PrescriptionScanResult; isDemo: boolean }> {
  if (demoMode) {
    await new Promise((r) => setTimeout(r, 650));
    return { result: DEMO_PRESCRIPTION_SCAN_RESULT, isDemo: true };
  }

  const res = await fetch('/api/ai/scan-prescription', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Не удалось распознать рецепт');
  }
  return { result: data as PrescriptionScanResult, isDemo: false };
}

function buildContextSummary(db: AptetchkaDatabase): string {
  const today = toIsoDate(new Date());
  const activeCourseLines = db.courses
    .filter((c) => c.is_active)
    .map((c) => {
      const med = db.medications.find((m) => m.id === c.medication_id);
      if (!med) return null;
      return `- ${med.name} (МНН: ${med.inn}), ${c.dose_text}, время: ${c.times.join(', ')}`;
    })
    .filter(Boolean);

  const stockLines = db.medications.map((m) => {
    const exp = getExpiryInfo(m.expiry_date, today);
    const expNote = exp.status === 'expired' ? 'ПРОСРОЧЕН' : `годен до ${m.expiry_date}`;
    return `- ${m.name} (${m.inn}, ${m.dosage}): остаток ${m.quantity_current} ${m.unit}, ${expNote}. От чего: ${m.indications}`;
  });

  const profileLine = [
    db.profile.name ? `Имя: ${db.profile.name}` : '',
    db.profile.birth_year ? `Год рождения: ${db.profile.birth_year}` : '',
    db.profile.chronic_conditions ? `Особенности: ${db.profile.chronic_conditions}` : '',
    db.profile.allergies ? `Аллергии: ${db.profile.allergies}` : '',
  ]
    .filter(Boolean)
    .join('; ');

  return [
    profileLine ? `Профиль: ${profileLine}` : 'Профиль не заполнен',
    `Активные курсы:\n${activeCourseLines.length ? activeCourseLines.join('\n') : 'Нет активных курсов'}`,
    `Домашняя аптечка:\n${stockLines.length ? stockLines.join('\n') : 'Аптечка пуста'}`,
  ].join('\n\n');
}

function buildDemoAssistantAnswer(question: string, db: AptetchkaDatabase): {
  answer: string;
  hasWarning: boolean;
} {
  const q = question.toLowerCase();
  const today = toIsoDate(new Date());
  const activeMeds = db.courses
    .filter((c) => c.is_active)
    .map((c) => db.medications.find((m) => m.id === c.medication_id))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const alerts = evaluateMedicationSafety(activeMeds);

  if (q.includes('совместим') || q.includes('проверить') || q.includes('конфликт')) {
    if (activeMeds.length === 0) {
      return {
        answer:
          'У вас пока нет активных курсов для проверки. Добавьте препараты в раздел «Рецепты и курсы», и я сразу проверю их на дубли по действующему веществу и возможные взаимодействия.',
        hasWarning: false,
      };
    }
    const listText = activeMeds.map((m) => `${m.name} (${m.inn})`).join(', ');
    if (alerts.length === 0) {
      return {
        answer: `Я проверил ваши активные курсы: ${listText}.\n\nДублей по действующему веществу (МНН) не найдено. Опасных конфликтов между этими препаратами не выявлено. Помните: перед добавлением нового обезболивающего или витаминов лучше уточнить совместимость у врача.`,
        hasWarning: false,
      };
    }
    const alertText = alerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
    return {
      answer: `Я проверил ваши текущие курсы (${listText}). Вот на что важно обратить внимание:\n\n${alertText}\n\nНе отменяйте назначенные препараты самостоятельно — при следующем визите покажите этот список лечащему врачу.`,
      hasWarning: true,
    };
  }

  if (q.includes('кофе') || q.includes('грейпфрут') || q.includes('ед') || q.includes('алкогол')) {
    const foodAlerts = alerts.filter((a) => a.category === 'food_alcohol');
    if (foodAlerts.length > 0) {
      const notes = foodAlerts.map((a) => `• ${a.title}: ${a.description}`).join('\n');
      return {
        answer: `По вашим активным препаратам есть важные ограничения по питанию:\n\n${notes}\n\nОбщее правило: запивайте таблетки только чистой водой, а кофе лучше пить не раньше чем через 30–40 минут после приёма лекарств.`,
        hasWarning: true,
      };
    }
    return {
      answer:
        'Для большинства лекарств лучшее правило — запивать таблетки чистой питьевой водой, а не кофе, крепким чаем или соком. Между утренним приёмом лекарств и чашкой кофе желательно выдержать 30–40 минут.',
      hasWarning: false,
    };
  }

  if (q.includes('голов') || q.includes('боль') || q.includes('температур') || q.includes('живот') || q.includes('аптечк')) {
    const matched = db.medications.filter((m) => {
      const hay = `${m.name} ${m.inn} ${m.indications}`.toLowerCase();
      if (q.includes('голов')) return hay.includes('голов') || hay.includes('боль');
      if (q.includes('температур')) return hay.includes('температур') || hay.includes('жар');
      if (q.includes('живот') || q.includes('желуд') || q.includes('изжог')) {
        return hay.includes('живот') || hay.includes('желуд') || hay.includes('изжог');
      }
      return true;
    });

    const validMeds = matched.filter((m) => getExpiryInfo(m.expiry_date, today).status !== 'expired');
    if (validMeds.length > 0) {
      const lines = validMeds
        .slice(0, 3)
        .map((m) => `• ${m.name} (${m.dosage}) — остаток ${m.quantity_current} ${m.unit}. ${m.simple_guide.purpose} ${m.simple_guide.with_food}`)
        .join('\n');
      return {
        answer: `В вашей домашней аптечке нашлись подходящие препараты с действующим сроком годности:\n\n${lines}\n\nЕсли головная боль сопровождается резким скачком давления, сначала измерьте давление тонометром и запишите его в «Дневник».`,
        hasWarning: false,
      };
    }
    return {
      answer:
        'В вашей домашней аптечке сейчас нет действующего препарата по этому запросу (или его срок годности истёк). Обратитесь к врачу или в аптеку за подбором безопасного средства с учётом ваших постоянных курсов.',
      hasWarning: false,
    };
  }

  if (q.includes('рецепт') || q.includes('объясн')) {
    const lastRx = db.prescriptions[0];
    if (lastRx) {
      return {
        answer: `Ваш последний сохранённый рецепт: «${lastRx.title}» (${lastRx.doctor_info}, дата: ${lastRx.date_issued}).\n\nКомментарий врача: ${lastRx.notes || 'без дополнительных примечаний'}.\n\nЧтобы я проверил каждое назначение по пунктам, вы всегда можете отсканировать новый бумажный рецепт во вкладке «Рецепты» — я разберу врачебные сокращения и сравню их с вашей домашней аптечкой.`,
        hasWarning: false,
      };
    }
    return {
      answer:
        'В архиве пока нет сохранённых рецептов. Откройте вкладку «Рецепты» и нажмите «Сфотографировать рецепт» — я помогу расшифровать почерк и составить расписание.',
      hasWarning: false,
    };
  }

  return {
    answer: `Я учёл ваш профиль и активные курсы (${activeMeds.length} шт.). Для точной оценки нового симптома или изменения дозировки всегда советуйтесь с лечащим врачом — я не ставлю диагнозы и не отменяю назначения.\n\nВы можете спросить меня о совместимости ваших лекарств, о том, что есть в аптечке от конкретного симптома, или о правилах приёма с едой.`,
    hasWarning: alerts.some((a) => a.severity === 'critical'),
  };
}

export async function askMedicalAssistant(
  question: string,
  db: AptetchkaDatabase,
  history: ChatMessage[],
): Promise<{ answer: string; hasWarning: boolean; isEmergency: boolean }> {
  const redFlags = detectRedFlags(question);

  if (redFlags.isEmergency) {
    return {
      answer: `В вашем сообщении описаны тревожные признаки (${redFlags.reasons.join(', ')}). Пожалуйста, не ждите и не принимайте случайные таблетки — немедленно позвоните в скорую помощь по номеру 103 или 112 и сообщите близким.`,
      hasWarning: true,
      isEmergency: true,
    };
  }

  if (db.settings.demo_mode) {
    await new Promise((r) => setTimeout(r, 450));
    const demo = buildDemoAssistantAnswer(question, db);
    return { ...demo, isEmergency: false };
  }

  const context = buildContextSummary(db);
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question,
      context,
      history: history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Не удалось получить ответ от помощника');
  }

  const answerText = String(data.answer || '');
  const hasWarning =
    /внимание|осторожно|нельзя|противопоказ|103|112|дубл/i.test(answerText);

  return {
    answer: answerText,
    hasWarning,
    isEmergency: false,
  };
}
