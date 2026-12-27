import type {
  AptetchkaDatabase,
  BoxScanItem,
  ChatMessage,
  DiagnosisExtractionResult,
  FamilyMember,
  PrescriptionScanResult,
} from '../types/models';
import { DEMO_BOX_SCAN_RESULT, DEMO_PRESCRIPTION_SCAN_RESULT } from '../data/seedData';
import {
  DEMO_DOCTOR_CONCLUSION_RESULT,
  extractDiagnosesOffline,
} from '../utils/diagnosisExtractor';
import { detectRedFlags } from '../utils/safetyEngine';
import { getExpiryInfo, toIsoDate } from '../utils/scheduleEngine';
import { answerOfflineAssistant } from '../utils/offlineAiEngine';
import { isRunningInNativeApk } from '../utils/nativeBridge';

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
  const activeCourseLines = db.courses
    .filter((c) => c.is_active && (!c.member_id || c.member_id === memberId))
    .map((c) => {
      const med = db.medications.find((m) => m.id === c.medication_id);
      if (!med) return null;
      return `- ${med.name} (МНН: ${med.inn}), ${c.dose_text}, время: ${c.times.join(', ')}`;
    })
    .filter(Boolean);

  const memberConditions = (db.medical_conditions || [])
    .filter((c) => c.member_id === memberId)
    .map((c) => `- ${c.name}${c.icd_code ? ` (${c.icd_code})` : ''} [${c.status}]`);

  const stockLines = db.medications.map((m) => {
    const exp = getExpiryInfo(m.expiry_date, today);
    const expNote = exp.status === 'expired' ? 'ПРОСРОЧЕН' : `годен до ${m.expiry_date}`;
    return `- ${m.name} (${m.inn}, ${m.dosage}): остаток ${m.quantity_current} ${m.unit}, ${expNote}. От чего: ${m.indications}`;
  });

  const pName = activeMember?.name || db.profile.name;
  const pYear = activeMember?.birth_year ?? db.profile.birth_year;
  const pBlood = activeMember?.blood_type;
  const pChron = activeMember?.chronic_conditions || db.profile.chronic_conditions;
  const pAllergy = activeMember?.allergies || db.profile.allergies;

  const profileLine = [
    pName ? `Пациент: ${pName}` : '',
    pYear ? `Год рождения: ${pYear}` : '',
    pBlood ? `Группа крови: ${pBlood}` : '',
    pChron ? `Особенности: ${pChron}` : '',
    pAllergy ? `Аллергии: ${pAllergy}` : '',
  ]
    .filter(Boolean)
    .join('; ');

  return [
    profileLine ? `Профиль: ${profileLine}` : 'Профиль не заполнен',
    `Диагнозы из медкарты:\n${memberConditions.length ? memberConditions.join('\n') : 'Не указаны'}`,
    `Активные курсы:\n${activeCourseLines.length ? activeCourseLines.join('\n') : 'Нет активных курсов'}`,
    `Домашняя аптечка:\n${stockLines.length ? stockLines.join('\n') : 'Аптечка пуста'}`,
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
