import type {
  AptetchkaDatabase,
  BoxScanItem,
  ChatMessage,
  DayPeriod,
  DiagnosisExtractionResult,
  FamilyMember,
  MedicationLookupResult,
  PrescriptionScanResult,
  ScheduledDoseItem,
} from '../types/models';
import { DEMO_BOX_SCAN_RESULT, DEMO_PRESCRIPTION_SCAN_RESULT } from '../data/seedData';
import {
  DEMO_DOCTOR_CONCLUSION_RESULT,
  extractDiagnosesOffline,
} from '../utils/diagnosisExtractor';
import { detectRedFlags, evaluateFullScheduleSafety } from '../utils/safetyEngine';
import { buildDailySchedule, getExpiryInfo, MEAL_LABELS, PERIOD_LABELS, toIsoDate } from '../utils/scheduleEngine';
import { answerOfflineAssistant } from '../utils/offlineAiEngine';
import { isRunningInNativeApk } from '../utils/nativeBridge';
import {
  formatDoseTextForForm,
  lookupMedicationOffline,
  normalizeAvailableForms,
} from '../utils/medicationLookup';
import {
  filterAndDeduplicateCandidates,
  inferHealthProfileOffline,
  type HealthProfileInferenceResult,
  type InferredConditionCandidate,
} from '../utils/healthProfileInference';

const ENV_API_BASE_URL =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL) ||
  '';

function getEffectiveApiBaseUrl(apiBaseUrl?: string): string {
  return (apiBaseUrl || ENV_API_BASE_URL || '').trim().replace(/\/+$/, '');
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.toLowerCase().includes('application/json');
}

function cleanAssistantMarkdown(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*#{1,4}\s+/gm, '').trim();
}

export function resolveApiUrl(path: string, apiBaseUrl?: string): string {
  const base = getEffectiveApiBaseUrl(apiBaseUrl);
  if (base) {
    return `${base}${path}`;
  }
  return path;
}

export function canReachBackend(apiBaseUrl?: string): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (isRunningInNativeApk() && !getEffectiveApiBaseUrl(apiBaseUrl)) {
    return false;
  }
  return true;
}

export async function checkAiHealth(apiBaseUrl?: string): Promise<{
  available: boolean;
  model?: string;
  isApkWithoutServer?: boolean;
}> {
  if (isRunningInNativeApk() && !getEffectiveApiBaseUrl(apiBaseUrl)) {
    return { available: false, isApkWithoutServer: true };
  }
  try {
    const res = await fetch(resolveApiUrl('/api/ai/health', apiBaseUrl));
    if (!res.ok || !isJsonResponse(res)) return { available: false };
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
    (c) =>
      `- ${c.name}${c.icd_code ? ` (${c.icd_code})` : ''} [${c.status}]${
        c.source === 'schedule_ai' && c.inferred_from
          ? ` (по курсу: ${c.inferred_from})`
          : ''
      }`,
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

  const now = new Date();
  const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const memberLogs = db.intake_logs.filter((l) => !l.member_id || l.member_id === memberId);
  const todaySchedule = buildDailySchedule(activeCourses, db.medications, memberLogs, today);
  const takenToday = todaySchedule.filter((d) => d.status === 'taken');
  const pendingToday = todaySchedule.filter((d) => d.status !== 'taken');

  const todayScheduleLines = todaySchedule.map((d) => {
    const stateLabel =
      d.status === 'taken'
        ? 'ВЫПИТО'
        : d.status === 'snoozed' && d.log?.snoozed_until
          ? `ОТЛОЖЕНО до ${d.log.snoozed_until}`
          : 'ОСТАЛОСЬ ПРИНЯТЬ';
    return `- ${d.time} (${PERIOD_LABELS[d.period].title}): ${d.medication.name} — ${d.course.dose_text} [${stateLabel}]`;
  });

  const recentVitals = db.health_diary
    .filter((d) => !d.member_id || d.member_id === memberId)
    .slice(0, 6)
    .map((d) => {
      const dateShort = d.recorded_at.slice(0, 16).replace('T', ' ');
      if (d.type === 'bp') {
        return `- ${dateShort}: давление ${d.value_primary}/${d.value_secondary ?? '—'}${d.pulse ? `, пульс ${d.pulse}` : ''}`;
      }
      if (d.type === 'spo2') return `- ${dateShort}: кислород (SpO2) ${d.value_primary}%`;
      if (d.type === 'temp') return `- ${dateShort}: температура ${d.value_primary} °C`;
      return `- ${dateShort}: самочувствие — ${d.note}`;
    });

  return [
    `Текущая дата и время: ${today} ${currentTimeStr}`,
    profileLine ? `Личный профиль пользователя: ${profileLine}` : 'Личный профиль пока не заполнен',
    `Сегодняшний статус приёмов (выпито ${takenToday.length} из ${todaySchedule.length}, осталось принять ${pendingToday.length}):\n${
      todayScheduleLines.length ? todayScheduleLines.join('\n') : 'На сегодня приёмов не запланировано'
    }`,
    `Недавние замеры и дневник здоровья:\n${recentVitals.length ? recentVitals.join('\n') : 'Замеров пока нет'}`,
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
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const res = await fetch(resolveApiUrl('/api/ai/chat', db.settings.api_base_url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        context,
        history: history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok || !isJsonResponse(res)) {
      const offline = answerOfflineAssistant(question, db, activeMember);
      return { ...offline, isEmergency: false, usedOffline: true };
    }
    const data = await res.json();

    const answerText = cleanAssistantMarkdown(String(data.answer || ''));
    const hasWarning = /внимание|осторожно|нельзя|противопоказ|103|112|дубл/i.test(answerText);

    return {
      answer: answerText || 'Не удалось сформировать ответ. Попробуйте переформулировать вопрос.',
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

export interface AiVoiceAssistantResult {
  action: 'none' | 'take_dose' | 'take_period' | 'snooze_dose' | 'prn_take' | 'log_vital' | 'navigate';
  dose_key?: string;
  period?: DayPeriod;
  medication_id?: string;
  dose_amount?: number;
  vital?: {
    type: 'bp' | 'spo2' | 'temp';
    value_primary: number;
    value_secondary?: number;
    pulse?: number;
  };
  nav_target?: 'today' | 'pharmacy' | 'recipes' | 'card' | 'assistant' | 'settings' | 'alarm' | 'quick_add';
  title: string;
  answer: string;
  spoken_answer: string;
  has_warning: boolean;
  isEmergency?: boolean;
  usedOffline?: boolean;
}

export async function interpretVoiceCommandWithAi(params: {
  transcript: string;
  schedule: ScheduledDoseItem[];
  db: AptetchkaDatabase;
  activeMember?: FamilyMember;
}): Promise<AiVoiceAssistantResult> {
  const { transcript, schedule, db, activeMember } = params;
  const redFlags = detectRedFlags(transcript);
  if (redFlags.isEmergency) {
    const emergencyText = `В вашем сообщении описаны тревожные признаки (${redFlags.reasons.join(', ')}). Пожалуйста, немедленно позвоните в скорую помощь по номеру 103 или 112 и сообщите близким.`;
    return {
      action: 'none',
      title: 'Срочное предупреждение',
      answer: emergencyText,
      spoken_answer: emergencyText,
      has_warning: true,
      isEmergency: true,
      usedOffline: false,
    };
  }

  if (!canReachBackend(db.settings.api_base_url)) {
    const offline = answerOfflineAssistant(transcript, db, activeMember);
    return {
      action: 'none',
      title: 'Ответ помощника',
      answer: offline.answer,
      spoken_answer: offline.answer.split('\n').slice(0, 2).join(' '),
      has_warning: offline.hasWarning,
      usedOffline: true,
    };
  }

  try {
    const now = new Date();
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const todaySchedule = schedule.map((d) => ({
      key: d.key,
      time: d.time,
      period: d.period,
      status: d.status,
      snoozed_until: d.log?.snoozed_until || '',
      medication_name: d.medication.name,
      inn: d.medication.inn,
      dose_text: d.course.dose_text,
      indications: d.medication.indications,
    }));
    const pharmacyMeds = db.medications
      .filter((m) => m.in_pharmacy !== false)
      .map((m) => ({
        id: m.id,
        name: m.name,
        inn: m.inn,
        dosage: m.dosage,
        quantity_current: m.quantity_current,
        unit: m.unit,
        indications: m.indications,
      }));
    const contextSummary = buildContextSummary(db, activeMember);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(resolveApiUrl('/api/ai/voice-assistant', db.settings.api_base_url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript,
        currentTime,
        todaySchedule,
        pharmacyMeds,
        contextSummary,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.ok && isJsonResponse(res)) {
      const data = (await res.json()) as Partial<AiVoiceAssistantResult>;
      const answer = cleanAssistantMarkdown(String(data.answer || ''));
      const spoken = cleanAssistantMarkdown(String(data.spoken_answer || '')) || answer.split('\n')[0] || '';
      if (answer) {
        return {
          action: data.action || 'none',
          dose_key: data.dose_key,
          period: data.period,
          medication_id: data.medication_id,
          dose_amount: data.dose_amount,
          vital: data.vital,
          nav_target: data.nav_target,
          title: cleanAssistantMarkdown(String(data.title || 'Ответ помощника')),
          answer,
          spoken_answer: spoken,
          has_warning: Boolean(data.has_warning),
          usedOffline: false,
        };
      }
    }
  } catch {
    // Fall through to chat/offline fallback
  }

  const fallback = await askMedicalAssistant(transcript, db, db.chat_messages, activeMember);
  return {
    action: 'none',
    title: fallback.isEmergency ? 'Важное предупреждение' : 'Ответ помощника',
    answer: fallback.answer,
    spoken_answer: fallback.answer.split('\n').slice(0, 2).join(' '),
    has_warning: fallback.hasWarning,
    isEmergency: fallback.isEmergency,
    usedOffline: fallback.usedOffline,
  };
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
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(resolveApiUrl('/api/ai/lookup-medication', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cleaned }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return offlineFallback;
    const data = (await res.json()) as Partial<MedicationLookupResult>;
    const category = data.category === 'natural_remedy' ? 'natural_remedy' : 'medication';
    const form = data.form_type || offlineFallback.form_type;
    const availableForms = normalizeAvailableForms(form, data.available_forms, category);
    const dosage = (data.dosage || offlineFallback.dosage).trim();
    const amount =
      typeof data.default_dose_amount === 'number' && data.default_dose_amount > 0
        ? data.default_dose_amount
        : offlineFallback.default_dose_amount;
    const matchedByMeaning = Boolean(data.matched_by_meaning);
    const resolvedName =
      (data.name && data.name.trim().length >= 2)
        ? data.name.trim()
        : offlineFallback.name;

    return {
      name: resolvedName,
      inn: data.inn || offlineFallback.inn,
      category,
      form_type: form,
      available_forms: availableForms,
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
      preparation_note: data.preparation_note?.trim() || offlineFallback.preparation_note,
      matched_by_meaning: matchedByMeaning,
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

export async function inferHealthProfileFromSchedule(
  db: AptetchkaDatabase,
  activeMember?: FamilyMember,
): Promise<HealthProfileInferenceResult> {
  const memberId = activeMember?.id || db.active_member_id;
  const memberCourses = db.courses.filter(
    (c) => c.is_active && (!c.member_id || c.member_id === memberId),
  );
  const memberDiary = db.health_diary.filter((d) => !d.member_id || d.member_id === memberId);
  const existingConditions = (db.medical_conditions || []).filter(
    (c) => !c.member_id || c.member_id === memberId,
  );
  const dismissedKeys = db.dismissed_ai_condition_keys || [];

  const offlineResult = inferHealthProfileOffline({
    courses: memberCourses,
    medications: db.medications,
    prescriptions: db.prescriptions,
    diaryEntries: memberDiary,
    existingConditions,
    dismissedKeys,
    member: activeMember,
  });

  if (
    (memberCourses.length === 0 && memberDiary.length === 0) ||
    !canReachBackend(db.settings.api_base_url)
  ) {
    return offlineResult;
  }

  try {
    const coursesSummary = memberCourses
      .map((c) => {
        const med = db.medications.find((m) => m.id === c.medication_id);
        if (!med) return null;
        return `- ${med.name} (МНН: ${med.inn}, тип: ${med.category === 'natural_remedy' ? 'народное средство' : 'лекарство'}, доза: ${c.dose_text}, время: ${c.times.join(', ')}, показания: ${med.indications})`;
      })
      .filter(Boolean)
      .join('\n');

    const diarySummary = memberDiary
      .slice(0, 8)
      .map((d) =>
        d.type === 'bp'
          ? `- Давление: ${d.value_primary}/${d.value_secondary ?? '—'}${d.pulse ? `, пульс ${d.pulse}` : ''}`
          : d.type === 'spo2'
            ? `- SpO2: ${d.value_primary}%`
            : d.type === 'temp'
              ? `- Температура: ${d.value_primary} °C`
              : `- Симптом: ${d.note}`,
      )
      .join('\n');

    const existingSummary = [
      ...existingConditions.map((c) => `- ${c.name}${c.icd_code ? ` (${c.icd_code})` : ''}`),
      activeMember?.chronic_conditions ? `Текстом в профиле: ${activeMember.chronic_conditions}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const profileSummary = [
      activeMember?.birth_year ? `Год рождения: ${activeMember.birth_year}` : '',
      activeMember?.sex ? `Пол: ${activeMember.sex}` : '',
      activeMember?.allergies ? `Аллергии: ${activeMember.allergies}` : '',
      activeMember?.lifestyle_notes ? `Образ жизни: ${activeMember.lifestyle_notes}` : '',
    ]
      .filter(Boolean)
      .join('; ');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(resolveApiUrl('/api/ai/infer-health-profile', db.settings.api_base_url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coursesSummary,
        diarySummary,
        existingConditions: existingSummary,
        profileSummary,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return offlineResult;

    const data = (await res.json()) as {
      inferred_conditions?: InferredConditionCandidate[];
      lifestyle_note_addition?: string;
      care_focus_summary?: string;
    };

    const aiCandidates = Array.isArray(data.inferred_conditions)
      ? data.inferred_conditions.filter((c) => c && typeof c.name === 'string' && (c.confidence ?? 1) >= 0.7)
      : [];

    // Merge AI candidates with offline high-confidence baseline, deduplicated strictly
    const merged = filterAndDeduplicateCandidates({
      candidates: [...aiCandidates, ...offlineResult.newConditions],
      existingConditions,
      dismissedKeys,
      chronicConditionsText: activeMember?.chronic_conditions,
    });

    return {
      newConditions: merged,
      lifestyleNoteAddition:
        data.lifestyle_note_addition?.trim() || offlineResult.lifestyleNoteAddition,
      careFocusSummary: data.care_focus_summary?.trim() || offlineResult.careFocusSummary,
      usedOffline: false,
    };
  } catch {
    return offlineResult;
  }
}
