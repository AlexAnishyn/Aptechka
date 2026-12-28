import type { SafetyAlert, ScheduledDoseItem } from '../types/models';

export interface DoseCareTip {
  kind: 'warning' | 'advice' | 'prep';
  text: string;
}

const MEAL_FALLBACK_TIPS: Record<string, string> = {
  before_meal: 'Примите за 20–30 минут до еды и запейте стаканом чистой воды.',
  with_meal: 'Принимайте во время еды — так средство мягче действует на желудок и лучше усваивается.',
  after_meal: 'Принимайте после еды, запивая чистой водой, чтобы защитить слизистую желудка.',
  anytime: 'Старайтесь принимать в одно и то же время каждый день, запивая чистой водой.',
};

function shortenTip(text: string, maxLen = 145): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const firstSentence = clean.split(/(?<=[.!?])\s+/)[0];
  if (firstSentence && firstSentence.length <= maxLen) return firstSentence;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Generates 1–2 concise, practical care tips displayed directly beneath every scheduled dose card on Today.
 */
export function buildDoseCareTips(
  dose: ScheduledDoseItem,
  safetyAlerts: SafetyAlert[] = [],
): DoseCareTip[] {
  const tips: DoseCareTip[] = [];
  const seen = new Set<string>();
  const medNameLower = dose.medication.name.toLowerCase();
  const innFirstToken = (dose.medication.inn || '').toLowerCase().split(/[\s(+]/)[0];

  const pushUnique = (kind: DoseCareTip['kind'], raw?: string) => {
    if (!raw) return;
    const text = shortenTip(raw);
    const key = text.toLowerCase();
    if (!text || seen.has(key)) return;
    seen.add(key);
    tips.push({ kind, text });
  };

  // 1. Surface any matching safety alert specifically mentioning this medication first
  const matchingAlert = safetyAlerts.find((alert) => {
    if (alert.medications?.some((m) => m.toLowerCase() === medNameLower)) return true;
    const haystack = `${alert.title} ${alert.description}`.toLowerCase();
    return (
      haystack.includes(medNameLower) ||
      (innFirstToken.length >= 4 && haystack.includes(innFirstToken))
    );
  });

  if (matchingAlert) {
    pushUnique(
      matchingAlert.severity === 'info' ? 'advice' : 'warning',
      matchingAlert.description,
    );
  }

  // 2. Preparation note for natural remedies / special forms
  if (dose.medication.preparation_note) {
    pushUnique('prep', dose.medication.preparation_note);
  }

  // 3. Practical administration tip from simple_guide.with_food or simple_guide.avoid
  const withFood = dose.medication.simple_guide?.with_food?.trim();
  const avoid = dose.medication.simple_guide?.avoid?.trim();

  if (withFood && tips.length < 2) {
    pushUnique('advice', withFood);
  }

  if (avoid && tips.length < 2) {
    const isGenericAvoid = /^не превышайте рекомендованную/i.test(avoid);
    if (!isGenericAvoid || tips.length === 0) {
      pushUnique('warning', avoid);
    }
  }

  // 4. Guaranteed helpful fallback tip so EVERY card in Today has practical guidance
  if (tips.length === 0) {
    const form = dose.medication.form_type;
    if (form === 'ointment') {
      pushUnique('advice', 'Наносите тонким слоем на чистую кожу, после чего вымойте руки.');
    } else if (form === 'spray' || form === 'inhaler') {
      pushUnique('advice', 'Перед применением проверьте чистоту насадки и сделайте спокойный вдох.');
    } else if (form === 'drops') {
      pushUnique('advice', 'Отмерьте точное число капель и при необходимости разведите в небольшом количестве воды.');
    } else if (form === 'sachet') {
      pushUnique('advice', 'Растворите содержимое пакетика в воде и выпейте сразу после приготовления.');
    } else {
      pushUnique('advice', MEAL_FALLBACK_TIPS[dose.course.meal_relation] || MEAL_FALLBACK_TIPS.anytime);
    }
  }

  return tips.slice(0, 2);
}
