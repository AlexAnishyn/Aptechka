import type { AptetchkaDatabase } from '../types/models';
import { createEmptyDatabase, createSeedDatabase, DEFAULT_SETTINGS } from './seedData';

const STORAGE_KEY = 'aptetchka_local_db_v1';

export function loadDatabase(): AptetchkaDatabase | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AptetchkaDatabase>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.medications)) {
      return null;
    }
    return {
      version: parsed.version || 1,
      profile: parsed.profile || {
        name: '',
        birth_year: null,
        chronic_conditions: '',
        allergies: '',
      },
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
        care: {
          ...DEFAULT_SETTINGS.care,
          ...(parsed.settings?.care || {}),
        },
      },
      medications: parsed.medications || [],
      courses: parsed.courses || [],
      intake_logs: parsed.intake_logs || [],
      prescriptions: parsed.prescriptions || [],
      health_diary: parsed.health_diary || [],
      chat_messages: parsed.chat_messages || [],
    };
  } catch {
    return null;
  }
}

export function saveDatabase(db: AptetchkaDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Storage quota exceeded or unavailable
  }
}

export function clearDatabase(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function exportDatabaseJson(db: AptetchkaDatabase): string {
  const payload: AptetchkaDatabase = {
    ...db,
    exported_at: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedDatabaseJson(jsonText: string): {
  ok: true;
  data: AptetchkaDatabase;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as Partial<AptetchkaDatabase>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.medications) ||
      !Array.isArray(parsed.courses)
    ) {
      return {
        ok: false,
        error: 'Файл не похож на резервную копию «Аптечки». Проверьте формат JSON.',
      };
    }

    const base = createEmptyDatabase(Boolean(parsed.settings?.senior_mode));
    return {
      ok: true,
      data: {
        ...base,
        ...parsed,
        settings: {
          ...base.settings,
          ...(parsed.settings || {}),
          onboarding_completed: true,
          care: {
            ...base.settings.care,
            ...(parsed.settings?.care || {}),
          },
        },
        medications: parsed.medications,
        courses: parsed.courses,
        intake_logs: Array.isArray(parsed.intake_logs) ? parsed.intake_logs : [],
        prescriptions: Array.isArray(parsed.prescriptions) ? parsed.prescriptions : [],
        health_diary: Array.isArray(parsed.health_diary) ? parsed.health_diary : [],
        chat_messages: Array.isArray(parsed.chat_messages) ? parsed.chat_messages : base.chat_messages,
      },
    };
  } catch {
    return { ok: false, error: 'Не удалось прочитать JSON-файл. Возможно, он повреждён.' };
  }
}

export { createEmptyDatabase, createSeedDatabase };
