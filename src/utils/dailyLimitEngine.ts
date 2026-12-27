import type { IntakeLog, Medication } from '../types/models';
import { normalizeInnKey } from './safetyEngine';

export interface DailyLimitSpec {
  innKey: string;
  label: string;
  maxMgPer24h: number;
  maxDosesPer24h: number;
  minIntervalHours: number;
  warningText: string;
}

/**
 * Evidence-based 24-hour adult maximum safe daily limits for common Russian OTC & home-pharmacy drugs.
 */
const DAILY_LIMIT_RULES: DailyLimitSpec[] = [
  {
    innKey: 'paracetamol',
    label: 'Парацетамол',
    maxMgPer24h: 4000,
    maxDosesPer24h: 8,
    minIntervalHours: 4,
    warningText: 'Не превышайте 4000 мг парацетамола в сутки (берегите печень).',
  },
  {
    innKey: 'ibuprofen',
    label: 'Ибупрофен',
    maxMgPer24h: 1200,
    maxDosesPer24h: 3,
    minIntervalHours: 6,
    warningText: 'Максимум без назначения врача — 1200 мг ибупрофена в сутки (берегите желудок).',
  },
  {
    innKey: 'aspirin',
    label: 'Ацетилсалициловая кислота',
    maxMgPer24h: 3000,
    maxDosesPer24h: 4,
    minIntervalHours: 4,
    warningText: 'Избегайте лишних доз аспирина, чтобы не раздражать слизистую желудка.',
  },
  {
    innKey: 'amlodipine',
    label: 'Амлодипин',
    maxMgPer24h: 10,
    maxDosesPer24h: 1,
    minIntervalHours: 20,
    warningText: 'Амлодипин принимают строго 1 раз в сутки (не более 10 мг).',
  },
  {
    innKey: 'omeprazole',
    label: 'Омепразол',
    maxMgPer24h: 40,
    maxDosesPer24h: 2,
    minIntervalHours: 12,
    warningText: 'Обычно принимают 1–2 раза в сутки (не более 40 мг без врача).',
  },
  {
    innKey: 'bisoprolol',
    label: 'Бисопролол',
    maxMgPer24h: 10,
    maxDosesPer24h: 1,
    minIntervalHours: 20,
    warningText: 'Бисопролол принимают 1 раз в сутки, повторный приём может резко снизить пульс.',
  },
];

/**
 * Extracts single-unit milligram strength from strings like "500 мг", "0,5 г", "75 мг".
 */
export function parseDosageMg(dosageStr: string): number | null {
  const s = (dosageStr || '').toLowerCase().replace(',', '.');
  const mgMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:мг|mg)/);
  if (mgMatch) return Number(mgMatch[1]);
  const gMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:г|g)(?!\w)/);
  if (gMatch) return Number(gMatch[1]) * 1000;
  return null;
}

export interface DailyLimitStatus {
  medicationId: string;
  medicationName: string;
  innKey: string;
  takenDoses24h: number;
  maxDoses24h: number;
  takenMg24h: number | null;
  maxMg24h: number | null;
  remainingDoses: number;
  percentUsed: number;
  level: 'safe' | 'caution' | 'limit_reached';
  summaryText: string;
  warningText: string;
}

/**
 * Computes 24-hour intake load for a medication (summing ALL meds sharing the same active ingredient / INN!)
 * so e.g. Paracetamol + Teraflu are counted together against the 4000 mg daily ceiling.
 */
export function evaluateDailyLimit(params: {
  medication: Medication;
  allMedications: Medication[];
  intakeLogs: IntakeLog[];
  memberId?: string;
  nowMs?: number;
}): DailyLimitStatus {
  const { medication, allMedications, intakeLogs, memberId, nowMs = Date.now() } = params;
  const targetInn = normalizeInnKey(medication.inn || medication.name);
  const rule = DAILY_LIMIT_RULES.find((r) => targetInn.split('+').includes(r.innKey));

  const cutoffMs = nowMs - 24 * 3600_000;
  const medById = new Map(allMedications.map((m) => [m.id, m]));

  const relevantLogs = intakeLogs.filter((l) => {
    if (l.status !== 'taken') return false;
    if (memberId && l.member_id && l.member_id !== memberId) return false;
    const ts = Date.parse(l.taken_at || l.scheduled_at);
    if (Number.isNaN(ts) || ts < cutoffMs || ts > nowMs + 60_000) return false;

    const logMed = medById.get(l.medication_id);
    if (!logMed) return l.medication_id === medication.id;
    const logInn = normalizeInnKey(logMed.inn || logMed.name);
    if (rule) {
      return logInn.split('+').includes(rule.innKey);
    }
    return l.medication_id === medication.id || (Boolean(targetInn) && logInn === targetInn);
  });

  const takenDoses24h = relevantLogs.length;
  const unitMg = parseDosageMg(medication.dosage);

  let takenMg24h: number | null = null;
  if (unitMg !== null) {
    takenMg24h = relevantLogs.reduce((acc, log) => {
      const m = medById.get(log.medication_id);
      const mg = m ? parseDosageMg(m.dosage) : unitMg;
      return acc + (mg ?? unitMg);
    }, 0);
  }

  let maxDoses24h = rule ? rule.maxDosesPer24h : 4;
  const maxMg24h = rule ? rule.maxMgPer24h : null;

  if (maxMg24h !== null && unitMg !== null && unitMg > 0) {
    const byMg = Math.max(1, Math.floor(maxMg24h / unitMg));
    maxDoses24h = Math.min(maxDoses24h, byMg);
  }

  const remainingDoses = Math.max(0, maxDoses24h - takenDoses24h);
  const percentUsed = Math.min(100, Math.round((takenDoses24h / Math.max(1, maxDoses24h)) * 100));

  let level: DailyLimitStatus['level'] = 'safe';
  if (takenDoses24h >= maxDoses24h || (maxMg24h !== null && takenMg24h !== null && takenMg24h >= maxMg24h)) {
    level = 'limit_reached';
  } else if (remainingDoses === 1 || percentUsed >= 75) {
    level = 'caution';
  }

  const mgPart =
    takenMg24h !== null && maxMg24h !== null
      ? ` (${takenMg24h} из ${maxMg24h} мг)`
      : '';
  const summaryText = `За 24 ч: ${takenDoses24h} из ${maxDoses24h} приём.${mgPart}`;

  const warningText =
    level === 'limit_reached'
      ? `Суточный лимит исчерпан! ${rule?.warningText || 'Дополнительный приём сегодня небезопасен.'}`
      : level === 'caution'
        ? `Остался 1 безопасный приём за сутки. ${rule?.warningText || ''}`.trim()
        : rule?.warningText || 'В пределах безопасной суточной нормы.';

  return {
    medicationId: medication.id,
    medicationName: medication.name,
    innKey: targetInn,
    takenDoses24h,
    maxDoses24h,
    takenMg24h,
    maxMg24h,
    remainingDoses,
    percentUsed,
    level,
    summaryText,
    warningText,
  };
}
