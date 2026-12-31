import type { DayPeriod, ScheduledDoseItem } from '../types/models';
import { parseVoiceVitals, type ParsedVoiceVitals } from './speechMedicalCorrector';

export type VoiceNavTarget =
  | 'today'
  | 'pharmacy'
  | 'recipes'
  | 'card'
  | 'assistant'
  | 'settings'
  | 'alarm'
  | 'quick_add';

export type VoiceCommandIntent =
  | { kind: 'take_period'; period: DayPeriod; label: string }
  | { kind: 'take_medication'; doseKey: string; medicationName: string }
  | { kind: 'snooze_medication'; doseKey: string; medicationName: string }
  | { kind: 'log_vital'; vital: ParsedVoiceVitals }
  | { kind: 'query_schedule'; period?: DayPeriod }
  | { kind: 'query_stock'; medicationQuery?: string }
  | { kind: 'navigate'; target: VoiceNavTarget; label: string }
  | { kind: 'ask_assistant'; question: string }
  | { kind: 'unknown'; raw: string };

function normalize(text: string): string {
  return (text || '').toLowerCase().replace(/ё/g, 'е').replace(/[?!.,;:«»"']/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectPeriod(low: string): { period: DayPeriod; label: string } | null {
  if (/утренн|утром|с утра|на завтрак|(?:^|\s)утро(?=\s|$)/.test(low)) {
    return { period: 'morning', label: 'утренние' };
  }
  if (/дневн|днем|в обед|обеденн|(?:^|\s)день(?=\s|$)/.test(low)) {
    return { period: 'day', label: 'дневные' };
  }
  if (/вечерн|вечером|на ужин|к вечеру|(?:^|\s)вечер(?=\s|$)/.test(low)) {
    return { period: 'evening', label: 'вечерние' };
  }
  if (/ночн|на ночь|перед сном|ночью|(?:^|\s)ночь(?=\s|$)/.test(low)) {
    return { period: 'night', label: 'ночные' };
  }
  return null;
}

const GENERIC_STOCK_WORDS = new Set([
  'лекарств',
  'лекарства',
  'лекарство',
  'таблеток',
  'таблетки',
  'таблетка',
  'препаратов',
  'препараты',
  'препарат',
  'в',
  'аптечке',
  'аптеке',
  'дома',
  'у',
  'меня',
  'мне',
  'нам',
  'всего',
  'еще',
  'принять',
  'принято',
  'принят',
  'принимать',
  'выпить',
  'пить',
  'сегодня',
  'завтра',
  'утром',
  'днем',
  'вечером',
  'ночью',
  'приемов',
  'приема',
  'прием',
  'доз',
  'дозы',
  'штук',
]);

function extractStockMedicationQuery(low: string): string | undefined {
  const m = low.match(/(?:сколько осталось|остаток|осталось)\s+([а-яa-z0-9-]+)/i);
  if (!m?.[1]) return undefined;
  const word = m[1].trim();
  if (word.length < 3 || GENERIC_STOCK_WORDS.has(word)) return undefined;
  return word.length >= 6 ? word.slice(0, word.length - 1) : word;
}

function matchesMedicationName(low: string, medNameRaw: string, innRaw?: string): boolean {
  const combined = normalize(`${medNameRaw} ${innRaw || ''}`);
  // Special natural-remedy morphological stems (лён / льна, мёд / мёда, etc.)
  if (combined.includes('льна') || combined.includes('лен')) {
    if (/(?:^|\s)(лен|льна|льн[а-я]*)(?=\s|$)/.test(low)) return true;
  }
  if (combined.includes('мед')) {
    if (/(?:^|\s)(мед|меда|медом|меду)(?=\s|$)/.test(low)) return true;
  }

  const words = normalize(medNameRaw)
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['семена', 'чай', 'отвар', 'настой', 'капли', 'спрей'].includes(w));

  for (const w of words) {
    const stem = w.length >= 5 ? w.slice(0, w.length - 1) : w;
    if (stem.length >= 3 && low.includes(stem)) {
      return true;
    }
  }
  return false;
}

/**
 * Universal Russian voice command parser for Today screen.
 */
export function parseTodayVoiceCommand(
  rawText: string,
  schedule: ScheduledDoseItem[],
): VoiceCommandIntent {
  const trimmed = (rawText || '').trim();
  const low = normalize(trimmed);
  if (!low) return { kind: 'unknown', raw: trimmed };

  // 1. Check vitals dictation first (blood pressure, SpO2, temperature)
  if (/давлен|пульс|кислород|сатурац|spo2|температур|\d{2,3}\s*(на|\/)\s*\d{2,3}/.test(low)) {
    const vital = parseVoiceVitals(trimmed);
    if (vital.type !== 'symptom' && vital.value_primary !== undefined) {
      return { kind: 'log_vital', vital };
    }
  }

  // 2. Navigation / quick UI actions
  if (/^(открой|покажи|перейди|зайди|включи|настрой|добавь|создай|запиши новое)/.test(low)) {
    if (/аптечк/.test(low)) return { kind: 'navigate', target: 'pharmacy', label: 'Аптечка' };
    if (/курс|рецепт/.test(low)) return { kind: 'navigate', target: 'recipes', label: 'Курсы' };
    if (/здоров|медкар|анализ|диагноз|график давлен/.test(low)) {
      return { kind: 'navigate', target: 'card', label: 'Здоровье' };
    }
    if (/помощник|чат|советчик/.test(low)) {
      return { kind: 'navigate', target: 'assistant', label: 'Помощник' };
    }
    if (/будильник|сигнал|напоминан/.test(low)) {
      return { kind: 'navigate', target: 'alarm', label: 'Настройка будильника' };
    }
    if (/настройк/.test(low)) {
      return { kind: 'navigate', target: 'settings', label: 'Настройки' };
    }
    if (/лекарств|таблетк|препарат|график|прием/.test(low) && /добав|созда|новое|новый/.test(low)) {
      return { kind: 'navigate', target: 'quick_add', label: 'Добавить в график приёма' };
    }
  }

  const periodHit = detectPeriod(low);
  const hasTakeVerb = /(выпил|принял|съел|отметь|отметить|выпила|приняла|съела|выпито|принято|капнул|закапал|пшикнул|готово)/.test(
    low,
  );
  const hasSnoozeVerb = /(отлож|перенес|напомни позже|попозже|через\s+\d+\s+мин)/.test(low);

  // 3. Remaining-intake schedule queries MUST run BEFORE stock queries!
  //    e.g. "сколько осталось принять", "сколько осталось выпить", "сколько таблеток осталось пить сегодня"
  const isRemainingIntakeQuery =
    /(осталось|остается|остался|остались)/.test(low) &&
    /(принять|выпить|пить|принимать|выпивать|прием|приема|приемов|на сегодня|сегодня|утром|днем|вечером|ночью|на вечер|на ночь|на утро)/.test(
      low,
    ) &&
    !/аптечк|аптек|упаковк|пачк|флакон|запас|докупить/.test(low);

  if (isRemainingIntakeQuery) {
    return { kind: 'query_schedule', period: periodHit?.period };
  }

  // 4. Stock / pharmacy queries ("Сколько осталось лекарств?", "Сколько осталось Амлодипина?", "Что заканчивается?")
  if (/(сколько осталось|заканчива|запас|остаток|купить в аптеке|что докупить|просроч)/.test(low)) {
    return { kind: 'query_stock', medicationQuery: extractStockMedicationQuery(low) };
  }

  // 5. General schedule queries ("Что пить вечером?", "Какие лекарства сегодня?", "Ближайший приём")
  //    Do NOT hijack symptom questions like "что выпить от головной боли" — let AI answer those!
  const looksLikeSymptomQuestion = /(от\s+[а-я]+|при\s+[а-я]+|болит|температур|давлен|голов|изжог|кашл|простуд|можно\s+ли)/.test(
    low,
  );
  const hasScheduleAnchor =
    Boolean(periodHit) ||
    /(сегодня|сейчас|дальше|расписан|график|ближайш|следующ|по\s+графику|по\s+расписанию)/.test(low);
  const isQuestionAboutSchedule =
    !looksLikeSymptomQuestion &&
    !hasTakeVerb &&
    !hasSnoozeVerb &&
    hasScheduleAnchor &&
    /(что|какие|какой|сколько|когда|покажи|скажи|напомни|осталось|нужно|надо|расписан|график|ближайш|следующ)/.test(
      low,
    ) &&
    /(пить|выпить|принимать|принять|лекарств|таблетк|прием|утром|с утра|днем|в обед|вечером|на ночь|перед сном|сегодня|сейчас|дальше|расписан|график)/.test(
      low,
    );

  const isShortPeriodQuery =
    Boolean(periodHit) && !hasTakeVerb && !hasSnoozeVerb && !looksLikeSymptomQuestion && low.split(' ').length <= 5;

  if (isQuestionAboutSchedule || isShortPeriodQuery) {
    return { kind: 'query_schedule', period: periodHit?.period };
  }

  // 6. Snooze a specific medication ("Отложи Кардиомагнил", "Перенеси Аторвастатин на 15 минут")
  if (hasSnoozeVerb) {
    const pending = schedule.filter((d) => d.status !== 'taken');
    for (const dose of pending) {
      if (matchesMedicationName(low, dose.medication.name, dose.medication.inn)) {
        return {
          kind: 'snooze_medication',
          doseKey: dose.key,
          medicationName: dose.medication.name,
        };
      }
    }
  }

  // 7. Mark whole period taken ("Выпил утренние", "Принял все вечерние таблетки", "Отметь дневные")
  if (hasTakeVerb && periodHit) {
    return { kind: 'take_period', period: periodHit.period, label: periodHit.label };
  }

  // 8. Mark a specific medication from today's schedule (including natural remedies)
  if (hasTakeVerb || low.length >= 3) {
    const sorted = [...schedule].sort((a, b) =>
      a.status === 'taken' && b.status !== 'taken' ? 1 : a.status !== 'taken' && b.status === 'taken' ? -1 : 0,
    );
    for (const dose of sorted) {
      if (matchesMedicationName(low, dose.medication.name, dose.medication.inn)) {
        if (hasTakeVerb || low.split(' ').length <= 2) {
          return {
            kind: 'take_medication',
            doseKey: dose.key,
            medicationName: dose.medication.name,
          };
        }
      }
    }
  }

  // 9. Universal fallback: treat any meaningful Russian question/request as an intelligent voice assistant inquiry!
  if (low.length >= 2) {
    return { kind: 'ask_assistant', question: trimmed };
  }

  return { kind: 'unknown', raw: trimmed };
}
