import type { AptetchkaDatabase } from '../types/models';
import {
  createEmptyDatabase,
  createSeedDatabase,
  DEFAULT_FAMILY_MEMBER,
  DEFAULT_SETTINGS,
} from './seedData';
import { matchCatalogMedicationPhoto } from '../utils/medicationImageResolver';

const LEGACY_STORAGE_KEY = 'aptetchka_local_db_v1';
const LIGHT_MIRROR_KEY = 'aptetchka_meta_mirror_v2';
const IDB_NAME = 'aptetchka_indexed_db';
const IDB_STORE = 'snapshots';
const IDB_RECORD_KEY = 'main';

const LEGACY_STYLE_MAP: Record<string, AptetchkaDatabase['settings']['theme_style']> = {
  sage: 'material',
  ocean: 'apple',
  cedar: 'editorial',
  mosaic: 'mosaic',
  apple: 'apple',
  material: 'material',
  neobrutal: 'neobrutal',
  editorial: 'editorial',
  contrast: 'contrast',
};

function normalizeDatabase(raw: Partial<AptetchkaDatabase>): AptetchkaDatabase {
  const rawMembers = Array.isArray(raw.family_members) ? raw.family_members : [];
  const chosenPrimary =
    rawMembers.find((m) => m.relation === 'self') ||
    rawMembers.find((m) => m.id === raw.active_member_id) ||
    rawMembers[0];

  const primaryId = chosenPrimary?.id || DEFAULT_FAMILY_MEMBER.id;
  const singleMember = {
    ...DEFAULT_FAMILY_MEMBER,
    ...(chosenPrimary || {}),
    id: primaryId,
    relation: 'self' as const,
    name: chosenPrimary?.name ?? raw.profile?.name ?? DEFAULT_FAMILY_MEMBER.name,
    birth_year: chosenPrimary?.birth_year ?? raw.profile?.birth_year ?? null,
    sex: chosenPrimary?.sex ?? raw.profile?.sex ?? '',
    chronic_conditions: chosenPrimary?.chronic_conditions ?? raw.profile?.chronic_conditions ?? '',
    allergies: chosenPrimary?.allergies ?? raw.profile?.allergies ?? '',
    lifestyle_notes: chosenPrimary?.lifestyle_notes ?? raw.profile?.lifestyle_notes ?? '',
    my_access_granted_to_them: 'full_card' as const,
    their_access_granted_to_me: 'full_card' as const,
  };

  const rawStyle = String(raw.settings?.theme_style || DEFAULT_SETTINGS.theme_style);
  const mappedStyle = LEGACY_STYLE_MAP[rawStyle] || DEFAULT_SETTINGS.theme_style;

  const validDiaryTypes = new Set(['bp', 'spo2', 'temp', 'symptom']);
  const normalizedDiary = Array.isArray(raw.health_diary)
    ? raw.health_diary.filter(
        (d) => validDiaryTypes.has(d.type) && (!d.member_id || d.member_id === primaryId),
      )
    : [];

  const normalizedCourses = Array.isArray(raw.courses)
    ? raw.courses.filter((c) => !c.member_id || c.member_id === primaryId)
    : [];

  const normalizedLogs = Array.isArray(raw.intake_logs)
    ? raw.intake_logs.filter((l) => !l.member_id || l.member_id === primaryId)
    : [];

  const normalizedPrescriptions = Array.isArray(raw.prescriptions)
    ? raw.prescriptions.filter((p) => !p.member_id || p.member_id === primaryId)
    : [];

  const normalizedConditions = Array.isArray(raw.medical_conditions)
    ? raw.medical_conditions.filter((c) => !c.member_id || c.member_id === primaryId)
    : [];

  const rawEmergency = raw.settings?.care?.emergency_phone;
  const normalizedEmergency =
    typeof rawEmergency === 'string' && !(rawEmergency === '103' && (raw.version ?? 0) < 6)
      ? rawEmergency
      : '';

  return {
    version: 7,
    active_member_id: primaryId,
    family_members: [singleMember],
    profile: {
      name: singleMember.name,
      birth_year: singleMember.birth_year,
      sex: singleMember.sex,
      chronic_conditions: singleMember.chronic_conditions,
      allergies: singleMember.allergies,
      lifestyle_notes: singleMember.lifestyle_notes,
    },
    settings: {
      ...DEFAULT_SETTINGS,
      ...(raw.settings || {}),
      voice_engine: 'ai_natural',
      fullscreen_alarm_override: true,
      alarm_notifications_enabled: true,
      alarm_sound: raw.settings?.alarm_sound || DEFAULT_SETTINGS.alarm_sound,
      alarm_voice_enabled: raw.settings?.alarm_voice_enabled ?? true,
      alarm_theme: raw.settings?.alarm_theme || DEFAULT_SETTINGS.alarm_theme,
      demo_mode: false,
      theme_style: mappedStyle,
      care: {
        ...DEFAULT_SETTINGS.care,
        ...(raw.settings?.care || {}),
        emergency_phone: normalizedEmergency,
        preferred_messenger: raw.settings?.care?.preferred_messenger || 'whatsapp',
      },
    },
    medications: Array.isArray(raw.medications)
      ? raw.medications.map((m) => {
          if (m.photo_path) return m;
          const catalogPhoto = matchCatalogMedicationPhoto(m.name, m.inn);
          return catalogPhoto ? { ...m, photo_path: catalogPhoto, photo_source: 'catalog' as const } : m;
        })
      : [],
    courses: normalizedCourses,
    intake_logs: normalizedLogs,
    prescriptions: normalizedPrescriptions,
    medical_conditions: normalizedConditions,
    health_diary: normalizedDiary,
    chat_messages: Array.isArray(raw.chat_messages) ? raw.chat_messages : [],
    relative_shares: Array.isArray(raw.relative_shares) ? raw.relative_shares : [],
    dismissed_ai_condition_keys: Array.isArray(raw.dismissed_ai_condition_keys)
      ? raw.dismissed_ai_condition_keys.filter((k): k is string => typeof k === 'string' && k.length > 0)
      : [],
  };
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      resolve(null);
      return;
    }
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadDatabaseAsync(): Promise<AptetchkaDatabase | null> {
  const idb = await openIdb();
  if (idb) {
    try {
      const stored = await new Promise<AptetchkaDatabase | null>((resolve) => {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_RECORD_KEY);
        req.onsuccess = () => resolve((req.result as AptetchkaDatabase) || null);
        req.onerror = () => resolve(null);
      });
      if (stored && Array.isArray(stored.medications)) {
        return normalizeDatabase(stored);
      }
    } catch {
      // fall through to localStorage migration
    }
  }

  // Fallback & one-time migration from legacy localStorage
  const legacy = loadDatabase();
  if (legacy) {
    await saveDatabaseAsync(legacy);
    return legacy;
  }
  return null;
}

export async function saveDatabaseAsync(db: AptetchkaDatabase): Promise<void> {
  // Always keep a compact photo-free mirror in localStorage for instant first-paint hydration
  saveCompactMirror(db);

  const idb = await openIdb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(db, IDB_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function stripHeavyDataUrls(db: AptetchkaDatabase): AptetchkaDatabase {
  return {
    ...db,
    medications: db.medications.map((m) => ({
      ...m,
      photo_path: m.photo_path?.startsWith('data:') ? undefined : m.photo_path,
    })),
    prescriptions: db.prescriptions.map((p) => ({
      ...p,
      image_path: p.image_path?.startsWith('data:') ? '' : p.image_path,
    })),
  };
}

function saveCompactMirror(db: AptetchkaDatabase): void {
  try {
    const compact = stripHeavyDataUrls(db);
    window.localStorage.setItem(LIGHT_MIRROR_KEY, JSON.stringify(compact));
  } catch {
    // ignore quota issues in mirror — IndexedDB holds full data including compressed photos
  }
}

export function loadDatabase(): AptetchkaDatabase | null {
  try {
    const raw =
      window.localStorage.getItem(LIGHT_MIRROR_KEY) ||
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AptetchkaDatabase>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.medications)) {
      return null;
    }
    return normalizeDatabase(parsed);
  } catch {
    return null;
  }
}

export function saveDatabase(db: AptetchkaDatabase): void {
  saveDatabaseAsync(db).catch(() => {});
}

export function exportDatabaseJson(db: AptetchkaDatabase): string {
  const payload: AptetchkaDatabase = {
    ...db,
    exported_at: new Date().toISOString(),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseImportedDatabaseJson(jsonText: string):
  | { ok: true; data: AptetchkaDatabase }
  | { ok: false; error: string } {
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
        error: 'Файл не похож на резервную копию Aptechka. Проверьте формат JSON.',
      };
    }
    const normalized = normalizeDatabase(parsed);
    normalized.settings.onboarding_completed = true;
    return { ok: true, data: normalized };
  } catch {
    return { ok: false, error: 'Не удалось прочитать JSON-файл. Возможно, он повреждён.' };
  }
}

/**
 * Compresses captured/uploaded photos before storing in IndexedDB (max 1000px, JPEG 0.72, ~100 KB).
 */
export async function compressPhotoDataUrl(
  dataUrl: string,
  maxDim = 1000,
  quality = 0.72,
): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export { createEmptyDatabase, createSeedDatabase };
