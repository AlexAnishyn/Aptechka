import type {
  Course,
  DayPeriod,
  IntakeLog,
  MealRelation,
  Medication,
  PrescribedItemDraft,
  ScheduledDoseItem,
} from '../types/models';
import { normalizeInnKey } from './safetyEngine';

export function getPeriodForTime(timeHHMM: string): DayPeriod {
  const [hStr] = timeHHMM.split(':');
  const hour = Number(hStr);
  if (Number.isNaN(hour)) return 'morning';
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'day';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export const PERIOD_LABELS: Record<DayPeriod, { title: string; range: string }> = {
  morning: { title: 'Утро', range: '05:00 — 11:59' },
  day: { title: 'День', range: '12:00 — 16:59' },
  evening: { title: 'Вечер', range: '17:00 — 20:59' },
  night: { title: 'На ночь', range: '21:00 — 04:59' },
};

export const MEAL_LABELS: Record<MealRelation, string> = {
  before_meal: 'До еды',
  with_meal: 'Во время еды',
  after_meal: 'После еды',
  anytime: 'Независимо от еды',
};

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getIsoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0=Sun..6=Sat
  return day === 0 ? 7 : day; // 1=Mon..7=Sun
}

export function buildDailySchedule(
  courses: Course[],
  medications: Medication[],
  logs: IntakeLog[],
  dateStr: string,
): ScheduledDoseItem[] {
  const medMap = new Map(medications.map((m) => [m.id, m]));
  const weekday = getIsoWeekday(dateStr);
  const items: ScheduledDoseItem[] = [];

  for (const course of courses) {
    if (!course.is_active) continue;
    if (course.start_date && dateStr < course.start_date) continue;
    if (course.end_date && dateStr > course.end_date) continue;
    if (course.days_of_week.length > 0 && !course.days_of_week.includes(weekday)) continue;

    const medication = medMap.get(course.medication_id);
    if (!medication) continue;

    for (const time of course.times) {
      const scheduled_at = `${dateStr}T${time}`;
      const key = `${course.id}__${dateStr}__${time}`;
      const log = logs.find(
        (l) => l.course_id === course.id && l.scheduled_at === scheduled_at,
      );

      items.push({
        key,
        course,
        medication,
        time,
        scheduled_at,
        period: getPeriodForTime(time),
        log,
        status: log ? log.status : 'pending',
      });
    }
  }

  return items.sort((a, b) => a.time.localeCompare(b.time));
}

export type ExpiryStatus = 'expired' | 'expiring_soon' | 'ok';

export function getExpiryInfo(
  expiryDate: string,
  todayStr: string,
  warningDays = 60,
): { status: ExpiryStatus; daysRemaining: number } {
  if (!expiryDate) {
    return { status: 'ok', daysRemaining: 365 };
  }
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = expiryDate.split('-').map(Number);
  const todayUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const expUtc = Date.UTC(ey, (em || 1) - 1, ed || 1);
  const diffDays = Math.floor((expUtc - todayUtc) / 86_400_000);

  if (diffDays < 0) {
    return { status: 'expired', daysRemaining: diffDays };
  }
  if (diffDays <= warningDays) {
    return { status: 'expiring_soon', daysRemaining: diffDays };
  }
  return { status: 'ok', daysRemaining: diffDays };
}

export function getCourseDayProgress(
  course: Course,
  todayStr: string,
): { currentDay: number; totalDays: number | null; percent: number | null } {
  const [sy, sm, sd] = course.start_date.split('-').map(Number);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const startUtc = Date.UTC(sy, (sm || 1) - 1, sd || 1);
  const todayUtc = Date.UTC(ty, (tm || 1) - 1, td || 1);
  const elapsed = Math.max(1, Math.floor((todayUtc - startUtc) / 86_400_000) + 1);

  if (!course.end_date) {
    return { currentDay: elapsed, totalDays: null, percent: null };
  }
  const [ey, em, ed] = course.end_date.split('-').map(Number);
  const endUtc = Date.UTC(ey, (em || 1) - 1, ed || 1);
  const totalDays = Math.max(1, Math.floor((endUtc - startUtc) / 86_400_000) + 1);
  const clampedDay = Math.min(elapsed, totalDays);
  const percent = Math.round((clampedDay / totalDays) * 100);
  return { currentDay: clampedDay, totalDays, percent };
}

export function checkDoubleIntakeRisk(
  log: IntakeLog | undefined,
  nowMs: number,
  windowMinutes = 120,
): { isRecentTaken: boolean; minutesAgo: number } {
  if (!log || log.status !== 'taken' || !log.taken_at) {
    return { isRecentTaken: false, minutesAgo: 0 };
  }
  const takenMs = Date.parse(log.taken_at);
  if (Number.isNaN(takenMs)) {
    return { isRecentTaken: true, minutesAgo: 0 };
  }
  const diffMin = Math.max(0, Math.round((nowMs - takenMs) / 60_000));
  return {
    isRecentTaken: diffMin <= windowMinutes,
    minutesAgo: diffMin,
  };
}

export function calculateAdherencePercent(logs: IntakeLog[], days = 7, nowDate = new Date()): number {
  const cutoffMs = nowDate.getTime() - days * 86_400_000;
  const relevant = logs.filter((l) => {
    const t = Date.parse(l.scheduled_at);
    return !Number.isNaN(t) && t >= cutoffMs && t <= nowDate.getTime() + 86_400_000;
  });
  if (relevant.length === 0) return 100;
  const taken = relevant.filter((l) => l.status === 'taken').length;
  return Math.round((taken / relevant.length) * 100);
}

export interface PharmacyCrossCheckResult {
  available: Array<{ item: PrescribedItemDraft; matchedMedication: Medication }>;
  toBuy: Array<{ item: PrescribedItemDraft; reason: string }>;
}

export function crossCheckPrescriptionWithPharmacy(
  prescribedItems: PrescribedItemDraft[],
  medications: Medication[],
  todayStr: string,
): PharmacyCrossCheckResult {
  const available: PharmacyCrossCheckResult['available'] = [];
  const toBuy: PharmacyCrossCheckResult['toBuy'] = [];

  for (const item of prescribedItems) {
    const targetInn = normalizeInnKey(item.inn || item.name);
    const targetName = item.name.toLowerCase().trim();

    const matched = medications.find((med) => {
      const medInn = normalizeInnKey(med.inn || med.name);
      const medName = med.name.toLowerCase().trim();
      const nameHit =
        medName === targetName ||
        (targetName.length >= 4 && (medName.includes(targetName) || targetName.includes(medName)));
      const innHit = Boolean(targetInn && medInn && targetInn === medInn);
      return nameHit || innHit;
    });

    if (!matched) {
      toBuy.push({ item, reason: 'Нет в домашней аптечке' });
      continue;
    }

    const exp = getExpiryInfo(matched.expiry_date, todayStr);
    if (exp.status === 'expired') {
      toBuy.push({ item, reason: 'Есть дома, но срок годности истёк' });
      continue;
    }

    if (matched.quantity_current <= 0) {
      toBuy.push({ item, reason: 'Закончился в домашней аптечке' });
      continue;
    }

    available.push({ item, matchedMedication: matched });
  }

  return { available, toBuy };
}

export function formatRussianDate(date: Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

export interface StockForecast {
  dailyRate: number;
  daysLeft: number | null;
  runOutDateStr: string | null;
  runOutShortLabel: string | null;
  urgency: 'empty' | 'critical' | 'soon' | 'ok' | 'unused';
  headline: string;
}

const SHORT_RU_MONTHS = [
  'янв.',
  'фев.',
  'мар.',
  'апр.',
  'мая',
  'июн.',
  'июл.',
  'авг.',
  'сен.',
  'окт.',
  'ноя.',
  'дек.',
];

function pluralizeDaysRu(days: number): string {
  const n = Math.abs(days) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return `${days} дней`;
  if (n1 === 1) return `${days} день`;
  if (n1 >= 2 && n1 <= 4) return `${days} дня`;
  return `${days} дней`;
}

/**
 * Calculates how many days the remaining stock will last based on all active courses using this medication.
 */
export function calculateStockForecast(
  medication: Pick<Medication, 'id' | 'quantity_current' | 'unit'>,
  courses: Course[],
  todayStr: string,
): StockForecast {
  if (medication.quantity_current <= 0) {
    return {
      dailyRate: 0,
      daysLeft: 0,
      runOutDateStr: todayStr,
      runOutShortLabel: 'сегодня',
      urgency: 'empty',
      headline: 'Закончилось — нужно купить',
    };
  }

  let dailyRate = 0;
  for (const c of courses) {
    if (!c.is_active || c.medication_id !== medication.id) continue;
    if (c.end_date && c.end_date < todayStr) continue;
    const daysFactor =
      c.days_of_week.length > 0 && c.days_of_week.length < 7
        ? c.days_of_week.length / 7
        : 1;
    const dosePerTake = Math.max(0.25, c.dose_amount || 1);
    const takesPerDay = Math.max(1, c.times.length);
    dailyRate += dosePerTake * takesPerDay * daysFactor;
  }

  if (dailyRate <= 0) {
    return {
      dailyRate: 0,
      daysLeft: null,
      runOutDateStr: null,
      runOutShortLabel: null,
      urgency: 'unused',
      headline: 'Лежит про запас (нет активного курса)',
    };
  }

  const daysLeft = Math.floor(medication.quantity_current / dailyRate);
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const runOutDt = new Date(ty, (tm || 1) - 1, (td || 1) + daysLeft);
  const runOutDateStr = toIsoDate(runOutDt);
  const runOutShortLabel = `${runOutDt.getDate()} ${SHORT_RU_MONTHS[runOutDt.getMonth()]}`;

  let urgency: StockForecast['urgency'] = 'ok';
  if (daysLeft <= 3) urgency = 'critical';
  else if (daysLeft <= 7) urgency = 'soon';

  const headline =
    daysLeft === 0
      ? 'Хватит только на сегодня — пора купить'
      : urgency === 'critical' || urgency === 'soon'
        ? `Хватит на ${pluralizeDaysRu(daysLeft)} (до ${runOutShortLabel}) — пора купить`
        : `Хватит на ${pluralizeDaysRu(daysLeft)} (до ${runOutShortLabel})`;

  return {
    dailyRate,
    daysLeft,
    runOutDateStr,
    runOutShortLabel,
    urgency,
    headline,
  };
}

/**
 * Computes the next snooze time ("HH:MM") when shifting a dose by +deltaMinutes (default 15).
 * Always shifts relative to the LATER of (existing snooze time or scheduled time) and `now`,
 * so snoozing an 18:00 dose at 04:30 moves it to 18:15 (and a second click moves it to 18:30),
 * whereas snoozing an already-due 08:00 dose at 09:00 moves it to 09:15.
 */
export function computeSnoozedTime(
  scheduledTimeHHMM: string,
  currentSnoozedUntil?: string,
  now = new Date(),
  deltaMinutes = 15,
): string {
  const refStr =
    currentSnoozedUntil && /^\d{1,2}:\d{2}$/.test(currentSnoozedUntil.trim())
      ? currentSnoozedUntil.trim()
      : scheduledTimeHHMM;

  const [hStr, mStr] = (refStr || '').split(':');
  const h = Number(hStr);
  const m = Number(mStr);

  let baseMs = now.getTime();
  if (!Number.isNaN(h) && !Number.isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
    const scheduledToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      h,
      m,
      0,
      0,
    );
    if (scheduledToday.getTime() > baseMs) {
      baseMs = scheduledToday.getTime();
    }
  }

  const target = new Date(baseMs + deltaMinutes * 60_000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface PrnDoseConfig {
  doseUnit: string;
  defaultAmount: number;
  step: number;
  min: number;
  max: number;
  quickAmounts: number[];
  isContainerUnit: boolean;
  deductsFromStock: boolean;
  stockNote?: string;
}

const CONTAINER_UNIT_RE = /^(флак|тюб|баллон|уп|банк|бутыл|кор)/i;

/**
 * Determines the intuitive dose unit, quick amount buttons, and whether a PRN intake
 * should deduct from `medication.quantity_current` (e.g. tablets/capsules/sachets deduct;
 * whole bottles/sprays/tubes like "1 флак." do NOT wipe out the entire bottle on 1 spray!).
 */
export function getPrnDoseConfig(
  med: Pick<Medication, 'form_type' | 'unit'>,
): PrnDoseConfig {
  const rawUnit = (med.unit || '').trim();
  const isContainerStock = CONTAINER_UNIT_RE.test(rawUnit);

  const finalize = (cfg: Omit<PrnDoseConfig, 'isContainerUnit'>): PrnDoseConfig => ({
    ...cfg,
    isContainerUnit: isContainerStock || !cfg.deductsFromStock,
  });

  switch (med.form_type) {
    case 'spray':
      return finalize({
        doseUnit: 'впрыск.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 6,
        quickAmounts: [1, 2, 3],
        deductsFromStock: !isContainerStock && /^доз|впрыск/i.test(rawUnit),
        stockNote: isContainerStock ? 'Флакон остаётся в аптечке (расход по впрыскиваниям)' : undefined,
      });
    case 'drops':
      return finalize({
        doseUnit: 'кап.',
        defaultAmount: 10,
        step: 5,
        min: 1,
        max: 60,
        quickAmounts: [5, 10, 15, 20],
        deductsFromStock: !isContainerStock && /^кап/i.test(rawUnit),
        stockNote: isContainerStock ? 'Флакон остаётся в аптечке (расход по каплям)' : undefined,
      });
    case 'syrup':
      return finalize({
        doseUnit: 'мл',
        defaultAmount: 5,
        step: 2.5,
        min: 2.5,
        max: 30,
        quickAmounts: [5, 10, 15],
        deductsFromStock: !isContainerStock && /^мл/i.test(rawUnit),
        stockNote: isContainerStock ? 'Флакон остаётся в аптечке (расход в мл)' : undefined,
      });
    case 'ointment':
      return finalize({
        doseUnit: 'нанес.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 4,
        quickAmounts: [1, 2],
        deductsFromStock: false,
        stockNote: 'Тюбик остаётся в аптечке',
      });
    case 'inhaler':
      return finalize({
        doseUnit: 'вдох.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 4,
        quickAmounts: [1, 2],
        deductsFromStock: !isContainerStock && /^доз|вдох/i.test(rawUnit),
        stockNote: isContainerStock ? 'Ингалятор остаётся в аптечке' : undefined,
      });
    case 'capsule':
      return finalize({
        doseUnit: 'капс.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 6,
        quickAmounts: [1, 2, 3],
        deductsFromStock: !isContainerStock,
      });
    case 'sachet':
      return finalize({
        doseUnit: 'пак.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 4,
        quickAmounts: [1, 2],
        deductsFromStock: !isContainerStock,
      });
    case 'ampoule':
      return finalize({
        doseUnit: 'амп.',
        defaultAmount: 1,
        step: 1,
        min: 1,
        max: 4,
        quickAmounts: [1, 2],
        deductsFromStock: !isContainerStock,
      });
    case 'infusion':
    case 'herbs':
    case 'food_remedy':
      return finalize({
        doseUnit: rawUnit && !isContainerStock ? rawUnit : 'порц.',
        defaultAmount: 1,
        step: 0.5,
        min: 0.5,
        max: 5,
        quickAmounts: [0.5, 1, 2],
        deductsFromStock: !isContainerStock,
        stockNote: isContainerStock ? 'Упаковка остаётся в аптечке' : undefined,
      });
    default:
      return finalize({
        doseUnit: rawUnit && !isContainerStock ? rawUnit : 'табл.',
        defaultAmount: 1,
        step: 0.5,
        min: 0.5,
        max: 6,
        quickAmounts: [0.5, 1, 2],
        deductsFromStock: !isContainerStock,
      });
  }
}

export function computePrnStockDeduction(
  med: Pick<Medication, 'form_type' | 'unit'>,
  doseAmount: number,
): number {
  const cfg = getPrnDoseConfig(med);
  if (!cfg.deductsFromStock) return 0;
  const clean = Number.isFinite(doseAmount) && doseAmount > 0 ? doseAmount : cfg.defaultAmount;
  return Number(clean.toFixed(2));
}
