import React, { useEffect, useState } from 'react';
import {
  Check,
  Eye,
  HeartPulse,
  Pencil,
  Pill,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { SharedProfileSnapshot } from '../types/models';
import {
  ACCESS_LEVEL_LABELS,
  pushRelativeEdit,
} from '../utils/relativeShare';
import { buildDailySchedule, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';

interface SharedProfileViewerModalProps {
  initialSnapshot: SharedProfileSnapshot;
  apiBaseUrl?: string;
  onClose: () => void;
}

export const SharedProfileViewerModal: React.FC<SharedProfileViewerModalProps> = ({
  initialSnapshot,
  apiBaseUrl,
  onClose,
}) => {
  const [snapshot, setSnapshot] = useState<SharedProfileSnapshot>(initialSnapshot);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [bpSys, setBpSys] = useState('128');
  const [bpDia, setBpDia] = useState('80');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const perms = snapshot.permissions;
  const todayStr = toIsoDate(new Date());
  const todaySchedule =
    perms.schedule !== 'none' && snapshot.courses && snapshot.medications
      ? buildDailySchedule(snapshot.courses, snapshot.medications, snapshot.intake_logs || [], todayStr)
      : [];

  const handleMarkDoseTaken = async (courseId: string, medicationId: string, scheduledAt: string) => {
    if (perms.schedule !== 'edit') return;
    setSaving(true);
    const res = await pushRelativeEdit(
      snapshot.invite_code,
      'schedule',
      {
        intake_log: {
          id: `rel-log-${Date.now()}`,
          course_id: courseId,
          medication_id: medicationId,
          scheduled_at: scheduledAt,
          taken_at: new Date().toISOString(),
          status: 'taken',
          note: `Отмечено близким (${snapshot.relative_name})`,
        },
      },
      apiBaseUrl,
    );
    setSaving(false);
    if (res.ok) {
      setSnapshot(res.snapshot);
      setStatusMsg('Отметка о приёме сохранена в общем профиле.');
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleAdjustMedStock = async (medId: string, delta: number) => {
    if (perms.pharmacy !== 'edit') return;
    setSaving(true);
    const res = await pushRelativeEdit(
      snapshot.invite_code,
      'pharmacy',
      { medication_id: medId, delta },
      apiBaseUrl,
    );
    setSaving(false);
    if (res.ok) {
      setSnapshot(res.snapshot);
      setStatusMsg('Остаток в аптечке обновлён.');
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleToggleCourse = async (courseId: string, isActive: boolean) => {
    if (perms.courses !== 'edit') return;
    setSaving(true);
    const res = await pushRelativeEdit(
      snapshot.invite_code,
      'courses',
      { course_id: courseId, is_active: isActive },
      apiBaseUrl,
    );
    setSaving(false);
    if (res.ok) {
      setSnapshot(res.snapshot);
      setStatusMsg('Статус курса обновлён.');
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleAddDiaryBp = async () => {
    if (perms.health !== 'edit') return;
    const sys = Number(bpSys);
    const dia = Number(bpDia);
    if (!sys || !dia) return;
    setSaving(true);
    const res = await pushRelativeEdit(
      snapshot.invite_code,
      'health',
      {
        diary_entry: {
          id: `rel-diary-${Date.now()}`,
          type: 'bp',
          value_primary: sys,
          value_secondary: dia,
          note: `Добавил близкий (${snapshot.relative_name})`,
          recorded_at: new Date().toISOString(),
        },
      },
      apiBaseUrl,
    );
    setSaving(false);
    if (res.ok) {
      setSnapshot(res.snapshot);
      setStatusMsg('Запись давления добавлена.');
    } else {
      setStatusMsg(res.error);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[55] bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shared-profile-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
              <ShieldCheck className="w-4 h-4" />
              <span>Доступ для близкого · Код {snapshot.invite_code}</span>
            </div>
            <h2
              id="shared-profile-title"
              className="font-display text-xl font-bold text-[var(--text-primary)] mt-0.5 truncate"
            >
              Профиль: {snapshot.owner_name}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Открыто для: {snapshot.relative_name} · Видны только разрешённые владельцем разделы
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть просмотр профиля близкого"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Permission summary strip */}
        <div className="flex flex-wrap gap-2 text-xs">
          {(['schedule', 'pharmacy', 'courses', 'health'] as const).map((sec) => {
            const lvl = perms[sec];
            const names = {
              schedule: 'Расписание',
              pharmacy: 'Аптечка',
              courses: 'Курсы',
              health: 'Здоровье',
            };
            return (
              <span
                key={sec}
                className={`px-2.5 py-1 rounded-lg border font-semibold inline-flex items-center gap-1 ${
                  lvl === 'edit'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]'
                    : lvl === 'view'
                      ? 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface-muted)]/60 border-[var(--border-soft)] text-[var(--text-secondary)] opacity-60'
                }`}
              >
                {lvl === 'edit' ? <Pencil className="w-3 h-3" /> : lvl === 'view' ? <Eye className="w-3 h-3" /> : null}
                <span>
                  {names[sec]}: {ACCESS_LEVEL_LABELS[lvl]}
                </span>
              </span>
            );
          })}
        </div>

        {statusMsg && (
          <p role="status" className="text-xs font-semibold text-[var(--accent-text)]">
            {statusMsg}
          </p>
        )}

        {/* Section 1: Schedule */}
        {perms.schedule !== 'none' && (
          <section className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Расписание на сегодня
            </h3>
            {todaySchedule.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">На сегодня приёмов нет.</p>
            ) : (
              <div className="space-y-2">
                {todaySchedule.map((d) => (
                  <div
                    key={d.key}
                    className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[var(--text-primary)]">
                        {d.time} · {d.medication.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {d.course.dose_text} · {MEAL_LABELS[d.course.meal_relation]}
                      </p>
                    </div>
                    {d.status === 'taken' ? (
                      <span className="text-xs font-bold text-[var(--accent-text)] inline-flex items-center gap-1 shrink-0">
                        <Check className="w-4 h-4" />
                        <span>Принято</span>
                      </span>
                    ) : perms.schedule === 'edit' ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleMarkDoseTaken(d.course.id, d.medication.id, d.scheduled_at)}
                        className="min-h-[36px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold shrink-0"
                      >
                        Отметить «Выпил»
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-[var(--text-secondary)] shrink-0">
                        Ожидает
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Section 2: Pharmacy */}
        {perms.pharmacy !== 'none' && (
          <section className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
              <Pill className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Аптечка</span>
            </h3>
            <div className="space-y-2">
              {(snapshot.medications || []).map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-[var(--text-primary)]">
                      {m.name} ({m.dosage})
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Остаток: {m.quantity_current} {m.unit} · годен до {m.expiry_date}
                    </p>
                  </div>
                  {perms.pharmacy === 'edit' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAdjustMedStock(m.id, 10)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+10 {m.unit}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 3: Courses */}
        {perms.courses !== 'none' && (
          <section className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">Курсы</h3>
            <div className="space-y-2">
              {(snapshot.courses || []).map((c) => {
                const med = (snapshot.medications || []).find((m) => m.id === c.medication_id);
                return (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[var(--text-primary)]">
                        {med?.name || 'Препарат'} · {c.dose_text}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Время: {c.times.join(', ')} · {c.is_active ? 'Активен' : 'На паузе'}
                      </p>
                    </div>
                    {perms.courses === 'edit' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleToggleCourse(c.id, !c.is_active)}
                        className="min-h-[34px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] shrink-0"
                      >
                        {c.is_active ? 'На паузу' : 'Возобновить'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Section 4: Health */}
        {perms.health !== 'none' && snapshot.profile && (
          <section className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-[var(--danger-text)]" />
              <span>Здоровье</span>
            </h3>
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-1 text-xs sm:text-sm">
              <p>
                <span className="text-[var(--text-secondary)]">Аллергии:</span>{' '}
                <strong className="text-[var(--danger-text)]">
                  {snapshot.profile.allergies || 'Не указаны'}
                </strong>
              </p>
              <p>
                <span className="text-[var(--text-secondary)]">Особенности:</span>{' '}
                <strong>{snapshot.profile.chronic_conditions || 'Не указаны'}</strong>
              </p>
            </div>
            {perms.health === 'edit' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  value={bpSys}
                  onChange={(e) => setBpSys(e.target.value)}
                  aria-label="Верхнее давление"
                  className="w-20 min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm"
                />
                <span className="text-sm font-bold">/</span>
                <input
                  type="number"
                  value={bpDia}
                  onChange={(e) => setBpDia(e.target.value)}
                  aria-label="Нижнее давление"
                  className="w-20 min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm"
                />
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleAddDiaryBp}
                  className="min-h-[38px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold"
                >
                  Записать АД
                </button>
              </div>
            )}
          </section>
        )}

        <div className="flex justify-end pt-2 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-sm font-semibold"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};
