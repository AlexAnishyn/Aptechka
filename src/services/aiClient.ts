import type {
  AptetchkaDatabase,
  BoxScanItem,
  ChatMessage,
  DiagnosisExtractionResult,
  FamilyMember,
  MedicationLookupResult,
  PrescriptionScanResult,
} from '../types/models';
import { DEMO_BOX_SCAN_RESULT, DEMO_PRESCRIPTION_SCAN_RESULT } from '../data/seedData';
import {
  DEMO_DOCTOR_CONCLUSION_RESULT,
  extractDiagnosesOffline,
} from '../utils/diagnosisExtractor';
import { detectRedFlags, evaluateFullScheduleSafety } from '../utils/safetyEngine';
import { getExpiryInfo, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';
import { answerOfflineAssistant } from '../utils/offlineAiEngine';
import { isRunningInNativeApk } from '../utils/nativeBridge';
import { formatDoseTextForForm, lookupMedicationOffline } from '../utils/medicationLookup';

export function resolveApiUrl(path: string, apiBaseUrl?: string): string {
  const base = (apiBaseUrl || '').trim().replace(/\/+$/, '');
  if (base) {
    return `${base}${path}`;
  }
  return path;
}

export function canReachBackend(apiBaseUrl?: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (isRunningInNativeApk() && !(apiBaseUrl || '').trim()) {
    return false;
  }
  return true;
}

export async function checkAiHealth(apiBaseUrl?: string): Promise<{
  available: boolean;
  model?: string;
  isApkWithoutServer?: boolean;
}> {
  if (isRunningInNativeApk() && !(apiBaseUrl || '').trim()) {
    return { available: false, isApkWithoutServer: true };
  }
  try {
    const res = await fetch(resolveApiUrl('/api/ai/health', apiBaseUrl));
    if (!res.ok) return { available: false };
    return await res.json();
  } catch {
    return { available: false };
  }
}

export async function scanMedicineBox(
  images: string[],
  forceDemoSample = false,
  apiBaseUrl?: string,
): Promise<{ items: BoxScanItem[]; isDemo: boolean }> {
  if (forceDemoSample || !canReachBackend(apiBaseUrl)) {
    await new Promise((r) => setTimeout(r, 400));
    return { items: DEMO_BOX_SCAN_RESULT.items, isDemo: true };
  }

  try {
    const res = await fetch(resolveApiUrl('/api/ai/scan-box', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 503) {
        return { items: DEMO_BOX_SCAN_RESULT.items, isDemo: true };
      }
      throw new Error(data.error || 'Не удалось распознать упаковку');
    }
    return { items: Array.isArray(data.items) ? data.items : [], isDemo: false };
  } catch (err) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { items: DEMO_BOX_SCAN_RESULT.items, isDemo: true };
    }
    throw err;
  }
}

export async function scanPrescriptionImage(
  image: string,
  forceDemoSample = false,
  apiBaseUrl?: string,
): Promise<{ result: PrescriptionScanResult; isDemo: boolean }> {
  if (forceDemoSample || !canReachBackend(apiBaseUrl)) {
    await new Promise((r) => setTimeout(r, 450));
    return { result: DEMO_PRESCRIPTION_SCAN_RESULT, isDemo: true };
  }

  try {
    const res = await fetch(resolveApiUrl('/api/ai/scan-prescription', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 503) {
        return { result: DEMO_PRESCRIPTION_SCAN_RESULT, isDemo: true };
      }
      throw new Error(data.error || 'Не удалось распознать рецепт');
    }
    return { result: data as PrescriptionScanResult, isDemo: false };
  } catch (err) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { result: DEMO_PRESCRIPTION_SCAN_RESULT, isDemo: true };
    }
    throw err;
  }
}

export async function extractDiagnosesFromInput(params: {
  text?: string;
  image?: string;
  demoMode?: boolean;
  apiBaseUrl?: string;
  forceDemoDoc?: boolean;
}): Promise<{ result: DiagnosisExtractionResult; usedOffline: boolean }> {
  if (params.forceDemoDoc) {
    await new Promise((r) => setTimeout(r, 350));
    return { result: DEMO_DOCTOR_CONCLUSION_RESULT, usedOffline: true };
  }

  if (!canReachBackend(params.apiBaseUrl)) {
    await new Promise((r) => setTimeout(r, 250));
    if (params.text && params.text.trim()) {
      return { result: extractDiagnosesOffline(params.text), usedOffline: true };
    }
    return { result: DEMO_DOCTOR_CONCLUSION_RESULT, usedOffline: true };
  }

  try {
    const res = await fetch(resolveApiUrl('/api/ai/extract-diagnoses', params.apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: params.text, image: params.image }),
    });
    if (!res.ok) {
      if (params.text && params.text.trim()) {
        return { result: extractDiagnosesOffline(params.text), usedOffline: true };
      }
      return { result: DEMO_DOCTOR_CONCLUSION_RESULT, usedOffline: true };
    }
    const data = (await res.json()) as DiagnosisExtractionResult;
    return {
      result: {
        diagnoses: Array.isArray(data.diagnoses) ? data.diagnoses : [],
        allergies: Array.isArray(data.allergies) ? data.allergies : [],
        doctor_info: data.doctor_info,
        date_issued: data.date_issued,
        summary: data.summary,
      },
      usedOffline: false,
    };
  } catch {
    if (params.text && params.text.trim()) {
      return { result: extractDiagnosesOffline(params.text), usedOffline: true };
    }
    return { result: DEMO_DOCTOR_CONCLUSION_RESULT, usedOffline: true };
  }
}

function buildContextSummary(db: AptetchkaDatabase, activeMember?: FamilyMember): string {
  const today = toIsoDate(new Date());
  const memberId = activeMember?.id || db.active_member_id;
  const activeCourses = db.courses.filter(
    (c) => c.is_active && (!c.member_id || c.member_id === memberId),
  );

  const scheduleEntries = activeCourses
    .map((c) => {
      const med = db.medications.find((m) => m.id === c.medication_id);
      if (!med) return null;
      return { course: c, medication: med };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const drugCourseLines = scheduleEntries
    .filter((item) => item.medication.category !== 'natural_remedy')
    .map(
      ({ course, medication }) =>
        `- ${medication.name} (МНН: ${medication.inn}), ${course.dose_text}, ${MEAL_LABELS[course.meal_relation]}, время: ${course.times.join(', ')}`,
    );

  const naturalCourseLines = scheduleEntries
    .filter((item) => item.medication.category === 'natural_remedy')
    .map(
      ({ course, medication }) =>
        `- ${medication.name} (${medication.inn}), ${course.dose_text}, ${MEAL_LABELS[course.meal_relation]}, время: ${course.times.join(', ')}${
          medication.preparation_note ? ` — ${medication.preparation_note}` : ''
        }`,
    );

  const memberConditions = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  );
  const conditionLines = memberConditions.map(
    (c) => `- ${c.name}${c.icd_code ? ` (${c.icd_code})` : ''} [${c.status}]`,
  );

  const computedAdvice = evaluateFullScheduleSafety({
    entries: scheduleEntries.map(({ course, medication }) => ({
      medication,
      times: course.times,
      meal_relation: course.meal_relation,
    })),
    conditions: memberConditions,
    member: activeMember,
  });

  const adviceLines = computedAdvice.map(
    (a) => `- [${a.severity.toUpperCase()}] ${a.title}: ${a.description}`,
  );

  const stockLines = db.medications
    .filter((m) => m.in_pharmacy !== false)
    .map((m) => {
      const exp = getExpiryInfo(m.expiry_date, today);
      const expNote = exp.status === 'expired' ? 'ПРОСРОЧЕН' : `годен до ${m.expiry_date}`;
      return `- ${m.name} (${m.inn}, ${m.dosage}): остаток ${m.quantity_current} ${m.unit}, ${expNote}. От чего: ${m.indications}`;
    });

  const pName = activeMember?.name || db.profile.name;
  const pYear = activeMember?.birth_year ?? db.profile.birth_year;
  const pAge = pYear ? new Date().getFullYear() - pYear : null;
  const pSex = activeMember?.sex || db.profile.sex;
  const sexLabel = pSex === 'female' ? 'женский' : pSex === 'male' ? 'мужской' : '';
  const pHeight = activeMember?.height_cm;
  const pWeight = activeMember?.weight_kg;
  const bmi =
    pHeight && pWeight && pHeight > 50
      ? (pWeight / Math.pow(pHeight / 100, 2)).toFixed(1)
      : null;
  const pBlood = activeMember?.blood_type;
  const pChron = activeMember?.chronic_conditions || db.profile.chronic_conditions;
  const pAllergy = activeMember?.allergies || db.profile.allergies;
  const pLifestyle = activeMember?.lifestyle_notes || db.profile.lifestyle_notes;

  const profileLine = [
    pName ? `Имя (как обращаться): ${pName}` : '',
    pYear ? `Год рождения: ${pYear} (возраст ~${pAge} лет)` : '',
    sexLabel ? `Пол: ${sexLabel}` : '',
    pHeight ? `Рост: ${pHeight} см` : '',
    pWeight ? `Вес: ${pWeight} кг${bmi ? ` (ИМТ ${bmi})` : ''}` : '',
    pBlood ? `Группа крови: ${pBlood}` : '',
    pChron ? `Особенности: ${pChron}` : '',
    pAllergy ? `Аллергии и непереносимость: ${pAllergy}` : '',
    pLifestyle ? `Привычки и образ жизни: ${pLifestyle}` : '',
  ]
    .filter(Boolean)
    .join('; ');

  return [
    profileLine ? `Личный профиль пользователя: ${profileLine}` : 'Личный профиль пока не заполнен',
    `Особенности здоровья и наблюдения:\n${conditionLines.length ? conditionLines.join('\n') : 'Не указаны'}`,
    `Активное расписание лекарств:\n${drugCourseLines.length ? drugCourseLines.join('\n') : 'Нет активных лекарств'}`,
    `Народные средства, напитки и привычки в расписании:\n${naturalCourseLines.length ? naturalCourseLines.join('\n') : 'Не добавлены'}`,
    `Автоматически выявленные замечания и советы по графику:\n${adviceLines.length ? adviceLines.join('\n') : 'Конфликтов не найдено'}`,
    `Домашняя аптечка (препараты в наличии):\n${stockLines.length ? stockLines.join('\n') : 'Аптечка пуста'}`,
  ].join('\n\n');
}

export async function askMedicalAssistant(
  question: string,
  db: AptetchkaDatabase,
  history: ChatMessage[],
  activeMember?: FamilyMember,
): Promise<{ answer: string; hasWarning: boolean; isEmergency: boolean; usedOffline?: boolean }> {
  const redFlags = detectRedFlags(question);

  if (redFlags.isEmergency) {
    return {
      answer: `В вашем сообщении описаны тревожные признаки (${redFlags.reasons.join(', ')}). Пожалуйста, не ждите и не принимайте случайные таблетки — немедленно позвоните в скорую помощь по номеру 103 или 112 и сообщите близким.`,
      hasWarning: true,
      isEmergency: true,
    };
  }

  // Automatic 100% offline engine when offline or APK without backend URL
  if (!canReachBackend(db.settings.api_base_url)) {
    await new Promise((r) => setTimeout(r, 250));
    const offline = answerOfflineAssistant(question, db, activeMember);
    return { ...offline, isEmergency: false, usedOffline: true };
  }

  try {
    const context = buildContextSummary(db, activeMember);
    const res = await fetch(resolveApiUrl('/api/ai/chat', db.settings.api_base_url), {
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
      // Seamless fallback to offline Russian pharmacopoeia if server unavailable
      if (res.status === 503) {
        const offline = answerOfflineAssistant(question, db, activeMember);
        return { ...offline, isEmergency: false, usedOffline: true };
      }
      throw new Error(data.error || 'Не удалось получить ответ от помощника');
    }

    const answerText = String(data.answer || '');
    const hasWarning = /внимание|осторожно|нельзя|противопоказ|103|112|дубл/i.test(answerText);

    return {
      answer: answerText,
      hasWarning,
      isEmergency: false,
      usedOffline: false,
    };
  } catch {
    // Offline resilience: never leave a senior user with a dead error screen when internet drops
    const offline = answerOfflineAssistant(question, db, activeMember);
    return { ...offline, isEmergency: false, usedOffline: true };
  }
}

export async function sendCareTelegramAlert(params: {
  botToken: string;
  chatId: string;
  text: string;
  apiBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { botToken, chatId, text, apiBaseUrl } = params;
  // Inside APK without a hosted backend, call Telegram Bot API directly from client
  if (isRunningInNativeApk() && !(apiBaseUrl || '').trim()) {
    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text }),
        },
      );
      const data = await tgRes.json();
      if (!tgRes.ok || !data.ok) {
        return { ok: false, error: data.description || 'Telegram отклонил отправку.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Нет связи с Telegram API.' };
    }
  }

  try {
    const res = await fetch(resolveApiUrl('/api/care/telegram-alert', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken, chatId, text }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Ошибка отправки в Telegram.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Не удалось связаться с сервером Telegram.' };
  }
}

export async function lookupMedicationByName(
  name: string,
  apiBaseUrl?: string,
): Promise<MedicationLookupResult> {
  const cleaned = name.trim();
  const offlineFallback = lookupMedicationOffline(cleaned);
  if (!cleaned || cleaned.length < 2 || !canReachBackend(apiBaseUrl)) {
    return offlineFallback;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(resolveApiUrl('/api/ai/lookup-medication', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleaned }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return offlineFallback;
    const data = (await res.json()) as Partial<MedicationLookupResult>;
    const form = data.form_type || offlineFallback.form_type;
    const dosage = (data.dosage || offlineFallback.dosage).trim();
    const amount =
      typeof data.default_dose_amount === 'number' && data.default_dose_amount > 0
        ? data.default_dose_amount
        : offlineFallback.default_dose_amount;
    return {
      name: cleaned,
      inn: data.inn || offlineFallback.inn,
      category: data.category === 'natural_remedy' ? 'natural_remedy' : 'medication',
      form_type: form,
      dosage,
      dosage_options:
        Array.isArray(data.dosage_options) && data.dosage_options.length > 0
          ? data.dosage_options
          : [dosage],
      unit: data.unit || offlineFallback.unit,
      default_dose_amount: amount,
      dose_text: formatDoseTextForForm(amount, form, dosage),
      meal_relation: data.meal_relation || offlineFallback.meal_relation,
      suggested_color: data.suggested_color || offlineFallback.suggested_color,
      quantity_in_pack:
        typeof data.quantity_in_pack === 'number' && data.quantity_in_pack > 0
          ? data.quantity_in_pack
          : offlineFallback.quantity_in_pack,
      indications: data.indications || offlineFallback.indications,
      simple_guide: {
        purpose: data.simple_guide?.purpose || offlineFallback.simple_guide.purpose,
        with_food: data.simple_guide?.with_food || offlineFallback.simple_guide.with_food,
        avoid: data.simple_guide?.avoid || offlineFallback.simple_guide.avoid,
        see_doctor: data.simple_guide?.see_doctor || offlineFallback.simple_guide.see_doctor,
      },
      source: 'ai',
    };
  } catch {
    return offlineFallback;
  }
}
