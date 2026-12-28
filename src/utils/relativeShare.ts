import type {
  AptetchkaDatabase,
  RelativeSectionPermissions,
  RelativeShareGrant,
  SectionAccessLevel,
  SharedProfileSnapshot,
} from '../types/models';
import { resolveApiUrl } from '../services/aiClient';

export const ACCESS_LEVEL_LABELS: Record<SectionAccessLevel, string> = {
  none: 'Скрыто',
  view: 'Просмотр',
  edit: '+ Редакт.',
};

export const SECTION_SHARE_META: Array<{
  key: keyof RelativeSectionPermissions;
  label: string;
  hint: string;
}> = [
  { key: 'schedule', label: 'Расписание', hint: 'Приёмы на сегодня и отметки «Выпил»' },
  { key: 'pharmacy', label: 'Аптечка', hint: 'Список лекарств, остатки и сроки годности' },
  { key: 'courses', label: 'Курсы', hint: 'Активные курсы и время напоминаний' },
  { key: 'health', label: 'Здоровье', hint: 'Профиль, особенности, аллергии и дневник' },
];

export const DEFAULT_RELATIVE_PERMISSIONS: RelativeSectionPermissions = {
  schedule: 'view',
  pharmacy: 'none',
  courses: 'none',
  health: 'none',
};

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i++) {
    part1 += chars[Math.floor(Math.random() * chars.length)];
    part2 += chars[Math.floor(Math.random() * chars.length)];
  }
  return `APT-${part1}-${part2}`;
}

export function hasAnySharedAccess(perms: RelativeSectionPermissions): boolean {
  return (
    perms.schedule !== 'none' ||
    perms.pharmacy !== 'none' ||
    perms.courses !== 'none' ||
    perms.health !== 'none'
  );
}

/**
 * Strictly filters the owner's database down to ONLY the sections allowed for a specific relative.
 * Ensures disallowed sections are never transmitted to the server or visible to the relative.
 */
export function buildSharedSnapshotForRelative(
  db: AptetchkaDatabase,
  grant: RelativeShareGrant,
): SharedProfileSnapshot {
  const owner = db.family_members[0];
  const p = grant.permissions;

  const snapshot: SharedProfileSnapshot = {
    invite_code: grant.invite_code,
    owner_name: owner?.name || db.profile.name || 'Пользователь Aptechka',
    owner_phone: owner?.phone || undefined,
    relative_name: grant.name,
    permissions: { ...p },
    updated_at: new Date().toISOString(),
  };

  // Need minimal medication names when schedule or courses are shared, even if full pharmacy is hidden
  const neededMedIds = new Set<string>();
  if (p.courses !== 'none' || p.schedule !== 'none') {
    snapshot.courses = db.courses.map((c) => {
      neededMedIds.add(c.medication_id);
      return { ...c };
    });
  }

  if (p.schedule !== 'none') {
    snapshot.intake_logs = db.intake_logs.slice(-60).map((l) => ({ ...l }));
  }

  if (p.pharmacy !== 'none') {
    snapshot.medications = db.medications.map((m) => ({ ...m, photo_path: undefined }));
  } else if (neededMedIds.size > 0) {
    // Only expose minimal reference entries for active schedule/course meds (no full pharmacy stock list)
    snapshot.medications = db.medications
      .filter((m) => neededMedIds.has(m.id))
      .map((m) => ({
        ...m,
        photo_path: undefined,
        quantity_current: 0,
        quantity_total: 0,
      }));
  }

  if (p.health !== 'none') {
    snapshot.profile = {
      name: owner?.name || db.profile.name,
      birth_year: owner?.birth_year ?? db.profile.birth_year,
      sex: owner?.sex ?? db.profile.sex,
      blood_type: owner?.blood_type,
      height_cm: owner?.height_cm,
      weight_kg: owner?.weight_kg,
      chronic_conditions: owner?.chronic_conditions || db.profile.chronic_conditions,
      allergies: owner?.allergies || db.profile.allergies,
      lifestyle_notes: owner?.lifestyle_notes || db.profile.lifestyle_notes,
    };
    snapshot.health_diary = db.health_diary.slice(-30).map((d) => ({ ...d }));
    snapshot.medical_conditions = (db.medical_conditions || []).map((c) => ({ ...c }));
  }

  return snapshot;
}

export async function publishRelativeShare(
  snapshot: SharedProfileSnapshot,
  apiBaseUrl?: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(resolveApiUrl('/api/share/publish', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ snapshot }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Не удалось опубликовать доступ' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Нет связи с сервером обмена. Попробуйте позже.' };
  }
}

export async function fetchSharedProfileByCode(
  inviteCode: string,
  apiBaseUrl?: string,
): Promise<{ ok: true; snapshot: SharedProfileSnapshot } | { ok: false; error: string }> {
  const cleanCode = inviteCode.trim().toUpperCase();
  if (!cleanCode) return { ok: false, error: 'Введите код доступа.' };
  try {
    const res = await fetch(
      resolveApiUrl(`/api/share/${encodeURIComponent(cleanCode)}`, apiBaseUrl),
    );
    const data = await res.json();
    if (!res.ok || !data.snapshot) {
      return { ok: false, error: data.error || 'Код не найден или доступ отозван.' };
    }
    return { ok: true, snapshot: data.snapshot as SharedProfileSnapshot };
  } catch {
    return { ok: false, error: 'Не удалось загрузить профиль по коду.' };
  }
}

export async function pushRelativeEdit(
  inviteCode: string,
  section: keyof RelativeSectionPermissions,
  payload: Record<string, unknown>,
  apiBaseUrl?: string,
): Promise<{ ok: true; snapshot: SharedProfileSnapshot } | { ok: false; error: string }> {
  try {
    const res = await fetch(
      resolveApiUrl(`/api/share/${encodeURIComponent(inviteCode.trim().toUpperCase())}/update`, apiBaseUrl),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ section, payload }),
      },
    );
    const data = await res.json();
    if (!res.ok || !data.snapshot) {
      return { ok: false, error: data.error || 'Нет прав на редактирование этого раздела.' };
    }
    return { ok: true, snapshot: data.snapshot as SharedProfileSnapshot };
  } catch {
    return { ok: false, error: 'Не удалось сохранить изменения.' };
  }
}
