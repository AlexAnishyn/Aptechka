import type { DayPeriod, ScheduledDoseItem } from '../types/models';
import { parseVoiceVitals, type ParsedVoiceVitals } from './speechMedicalCorrector';

export type ParsedVoiceCommand =
  | { kind: 'take_period'; period: DayPeriod; label: string }
  | { kind: 'take_medication'; medicationName: string; doseKey: string }
  | { kind: 'log_vital'; vital: ParsedVoiceVitals }
  | { kind: 'query_schedule'; period?: DayPeriod }
  | { kind: 'unknown'; raw: string };

const PERIOD_PATTERNS: Array<{ period: DayPeriod; label: string; regex: RegExp }> = [
  { period: 'morning', label: 'утренние', regex: /утр[аоеуя]|утренн/i },
  { period: 'day', label: 'дневные', regex: /дн[ёея]|дневн|обед/i },
  { period: 'evening', label: 'вечерние', regex: /вечер/i },
  { period: 'night', label: 'ночные', regex: /ноч|перед\s+сном/i },
];

/**
 * Interprets natural Russian voice commands spoken on the Today screen:
 * - "Выпил утренние таблетки" / "Принял вечерние"
 * - "Выпил Амлодипин" / "Принял Омепразол"
 * - "Запиши давление 130 на 80 пульс 70" / "Кислород 98" / "Температура 36.8"
 * - "Что мне пить вечером?" / "Какие таблетки остались?"
 */
export function parseTodayVoiceCommand(
  rawText: string,
  todaySchedule: ScheduledDoseItem[],
): ParsedVoiceCommand {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  if (!text) return { kind: 'unknown', raw: '' };

  // 1. Check query intent ("что пить", "какие таблетки", "расписание")
  if (/(что|какие|сколько).{0,25}(пить|прин|таблетк|лекарств|остал)|расписани/i.test(lower)) {
    const matchedPeriod = PERIOD_PATTERNS.find((p) => p.regex.test(lower));
    return { kind: 'query_schedule', period: matchedPeriod?.period };
  }

  // 2. Check taking medication intent ("выпил", "принял", "отметь")
  if (/(выпил|принял|отмет|попил|съел|выпила|приняла)/i.test(lower)) {
    // Try matching a specific medication or natural remedy name from today's schedule first
    const normalizedSpoken = lower.replace(/ё/g, 'е');
    for (const dose of todaySchedule) {
      const medWords = dose.medication.name
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[().,]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !['отвар', 'настой', 'чай', 'капли', 'масло'].includes(w));

      const matchedWord = medWords.some((word) => {
        if (word === 'льна' || word === 'лен') {
          return /(лен|льн)/.test(normalizedSpoken);
        }
        const stem = word.length >= 5 ? word.slice(0, -1) : word;
        return stem.length >= 3 && normalizedSpoken.includes(stem);
      });

      if (matchedWord) {
        return {
          kind: 'take_medication',
          medicationName: dose.medication.name,
          doseKey: dose.key,
        };
      }
    }

    // Otherwise check period ("выпил утренние / вечерние")
    const matchedPeriod = PERIOD_PATTERNS.find((p) => p.regex.test(lower));
    if (matchedPeriod) {
      return {
        kind: 'take_period',
        period: matchedPeriod.period,
        label: matchedPeriod.label,
      };
    }

    // If user just says "выпил таблетку" -> pick next pending dose
    const nextPending = todaySchedule.find((d) => d.status !== 'taken');
    if (nextPending) {
      return {
        kind: 'take_medication',
        medicationName: nextPending.medication.name,
        doseKey: nextPending.key,
      };
    }
  }

  // 3. Check vitals dictation (BP, SpO2, temperature)
  const vital = parseVoiceVitals(text);
  if (vital.type !== 'symptom' && vital.value_primary !== undefined) {
    return { kind: 'log_vital', vital };
  }

  return { kind: 'unknown', raw: text };
}
