import type { Course, MealRelation, Medication } from '../types/models';

export interface ProposedPrescriptionDose {
  name: string;
  inn?: string;
  times: string[];
  meal_relation: MealRelation;
}

export interface SmartScheduledResult {
  times: string[];
  adjustments: string[];
}

function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Math.min(23, Math.max(0, Number(hStr) || 8));
  const m = Math.min(59, Math.max(0, Number(mStr) || 0));
  return h * 60 + m;
}

function formatMinutesToTime(totalMin: number): string {
  const clamped = Math.min(23 * 60 + 30, Math.max(6 * 60, totalMin));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function requiresWideSeparation(textA: string, textB: string): number {
  const a = textA.toLowerCase();
  const b = textB.toLowerCase();

  const isSorbent = (s: string) =>
    /смект|полисорб|энтеросгель|уголь|семен[аы]?\s*льна|лён|лен|диосмектит/.test(s);
  const isThyroid = (s: string) => /тироксин|эутирокс|левотироксин/.test(s);
  const isMineral = (s: string) => /кальц|желез|сорбифер|феррум|магн|цинк/.test(s);
  const isAntibiotic = (s: string) => /амокси|аугментин|азитромицин|сумамед|ципро|левофлоксацин/.test(s);
  const isProbiotic = (s: string) => /линекс|энтерол|бифиформ|пробиотик|максилак|аципол/.test(s);
  const isHerbTea = (s: string) => /чай|отвар|настой|ромашка|зверобой|шиповник|трав/.test(s);

  if (isSorbent(a) !== isSorbent(b)) return 120; // 2 hours away from sorbents/flaxseed
  if ((isThyroid(a) && isMineral(b)) || (isThyroid(b) && isMineral(a))) return 180; // 3 hours
  if ((isAntibiotic(a) && isProbiotic(b)) || (isAntibiotic(b) && isProbiotic(a))) return 120; // 2 hours
  if (isMineral(a) && isMineral(b) && a !== b) return 120; // e.g. iron vs calcium/magnesium
  if (isHerbTea(a) !== isHerbTea(b)) return 45; // herbal teas separate from pills

  return 0;
}

/**
 * Intelligently merges a newly prescribed course's dose times into the existing
 * schedule in «Сегодня», automatically spacing out incompatible drugs/herbs
 * (e.g., sorbents, flaxseed, iron/calcium, L-thyroxine, herbal teas) and
 * preventing cluttered identical timestamps when appropriate.
 */
export function buildSmartPrescriptionTimes(
  proposed: ProposedPrescriptionDose,
  existingCourses: Course[],
  medications: Medication[],
): SmartScheduledResult {
  const medMap = new Map(medications.map((m) => [m.id, m]));
  const activeExisting = existingCourses.filter((s) => s.is_active);
  const proposedIdentity = `${proposed.name} ${proposed.inn || ''}`;

  const existingSlots: Array<{ minutes: number; label: string; identity: string }> = [];
  for (const s of activeExisting) {
    const med = medMap.get(s.medication_id);
    const label = med?.name || 'Препарат';
    const identity = `${label} ${med?.inn || ''}`;
    for (const t of s.times) {
      existingSlots.push({ minutes: parseTimeToMinutes(t), label, identity });
    }
  }

  const resolvedTimes: string[] = [];
  const adjustments: string[] = [];

  for (const rawTime of proposed.times) {
    let candidate = parseTimeToMinutes(rawTime);

    // Check against every existing slot for hard pharmacological spacing
    let shiftedBecause: { label: string; gapMin: number } | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      let conflict: { slotMin: number; gapMin: number; label: string } | null = null;
      for (const slot of existingSlots) {
        const requiredGap = requiresWideSeparation(proposedIdentity, slot.identity);
        if (requiredGap > 0 && Math.abs(candidate - slot.minutes) < requiredGap) {
          conflict = { slotMin: slot.minutes, gapMin: requiredGap, label: slot.label };
          break;
        }
      }
      if (!conflict) break;

      // Move candidate forward by required gap (or backward if late evening)
      const forward = conflict.slotMin + conflict.gapMin;
      const backward = conflict.slotMin - conflict.gapMin;
      candidate = forward <= 22 * 60 + 30 ? forward : Math.max(6 * 60 + 30, backward);
      shiftedBecause = { label: conflict.label, gapMin: conflict.gapMin };
    }

    // Avoid exact duplicate within the same newly prescribed course
    while (resolvedTimes.includes(formatMinutesToTime(candidate)) && candidate < 23 * 60) {
      candidate += 30;
    }

    const finalTime = formatMinutesToTime(candidate);
    resolvedTimes.push(finalTime);
    existingSlots.push({ minutes: candidate, label: proposed.name, identity: proposedIdentity });

    if (shiftedBecause && finalTime !== rawTime) {
      adjustments.push(
        `${proposed.name}: перенесено с ${rawTime} на ${finalTime}, чтобы выдержать безопасный интервал с «${shiftedBecause.label}»`,
      );
    }
  }

  return {
    times: resolvedTimes.sort(),
    adjustments,
  };
}
