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
