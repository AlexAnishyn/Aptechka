import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Clock,
  Eye,
  Moon,
  Plus,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  DayPeriod,
  FamilyMember,
  SafetyAlert,
  ScheduledDoseItem,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { ProgressRing } from '../components/ProgressRing';
import { FamilySwitcher } from '../components/FamilySwitcher';
import {
  buildDailySchedule,
  formatRussianDate,
  MEAL_LABELS,
  PERIOD_LABELS,
  toIsoDate,
} from '../utils/scheduleEngine';
import { buildDoseVoiceAnnouncement, speakRussian, stopSpeaking } from '../utils/voiceUtils';

interface TodayScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  safetyAlerts: SafetyAlert[];
  onTakeDose: (dose: ScheduledDoseItem) => void;
  onSnoozeDose: (dose: ScheduledDoseItem) => void;
  onToggleSeniorMode: () => void;
  onToggleThemeMode: () => void;
  onSelectMember: (memberId: string) => void;
  onOpenFamilyManager: () => void;
  onTestAlarm: (dose: ScheduledDoseItem) => void;
  onGoToRecipes: () => void;
}

const PERIOD_ORDER: DayPeriod[] = ['morning', 'day', 'evening', 'night'];

const PERIOD_STYLES: Record<
  DayPeriod,
  {
    bgVar: string;
    borderVar: string;
    accentVar: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  morning: {
    bgVar: 'var(--period-morning-bg)',
    borderVar: 'var(--period-morning-border)',
    accentVar: 'var(--period-morning-accent)',
    Icon: Sunrise,
  },
  day: {
    bgVar: 'var(--period-day-bg)',
    borderVar: 'var(--period-day-border)',
    accentVar: 'var(--period-day-accent)',
    Icon: Sun,
  },
  evening: {
    bgVar: 'var(--period-evening-bg)',
    borderVar: 'var(--period-evening-border)',
    accentVar: 'var(--period-evening-accent)',
    Icon: Sunset,
  },
  night: {
    bgVar: 'var(--period-night-bg)',
    borderVar: 'var(--period-night-border)',
    accentVar: 'var(--period-night-accent)',
    Icon: Moon,
  },
};

export const TodayScreen: React.FC<TodayScreenProps> = ({
  db,
  activeMember,
  safetyAlerts,
  onTakeDose,
  onSnoozeDose,
  onToggleSeniorMode,
  onToggleThemeMode,
  onSelectMember,
  onOpenFamilyManager,
  onTestAlarm,
  onGoToRecipes,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => toIsoDate(today), [today]);

  const memberCourses = useMemo(
    () => db.courses.filter((c) => !c.member_id || c.member_id === activeMember.id),
    [db.courses, activeMember.id],
  );

  const memberLogs = useMemo(
    () => db.intake_logs.filter((l) => !l.member_id || l.member_id === activeMember.id),
    [db.intake_logs, activeMember.id],
  );

  const schedule = useMemo(
    () => buildDailySchedule(memberCourses, db.medications, memberLogs, todayStr),
    [memberCourses, db.medications, memberLogs, todayStr],
  );

  const takenCount = schedule.filter((d) => d.status === 'taken').length;
  const totalCount = schedule.length;
  const nextPending = schedule.find((d) => d.status === 'pending' || d.status === 'snoozed') || schedule[0];

  const grouped = useMemo(() => {
    const map: Record<DayPeriod, ScheduledDoseItem[]> = {
      morning: [],
      day: [],
      evening: [],
      night: [],
    };
    for (const item of schedule) {
      map[item.period].push(item);
    }
    return map;
  }, [schedule]);

  const greetingName = activeMember.name ? `, ${activeMember.name}` : '';
  const formattedDate = formatRussianDate(today);
  const capitalizedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  const senior = db.settings.senior_mode;
  const isDark = db.settings.theme_mode === 'dark';

  const handleSpeak = (dose: ScheduledDoseItem) => {
    if (speakingKey === dose.key) {
      stopSpeaking();
      setSpeakingKey(null);
      return;
    }
    const phrase = buildDoseVoiceAnnouncement({
      time: dose.time,
      doseText: dose.course.dose_text,
      name: dose.medication.name,
      colorPrimary: dose.medication.color_primary,
      formType: dose.medication.form_type,
      mealRelation: dose.course.meal_relation,
    });
    setSpeakingKey(dose.key);
    speakRussian(phrase, {
      engine: db.settings.voice_engine,
      voicePreset: db.settings.voice_preset,
      speechRate: db.settings.speech_rate,
      apiBaseUrl: db.settings.api_base_url,
      demoMode: db.settings.demo_mode,
    }).catch(() => {});
    window.setTimeout(() => {
      setSpeakingKey((prev) => (prev === dose.key ? null : prev));
    }, 6500);
  };

  return (
    <div className="space-y-5">
      {/* Multi-member family switcher */}
      <FamilySwitcher
        members={db.family_members}
        activeMemberId={activeMember.id}
        onSelectMember={onSelectMember}
        onOpenFamilyManager={onOpenFamilyManager}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left summary column */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 space-y-5">
            <div>
              <p className="text-sm font-medium text-[var(--text-secondary)]">{capitalizedDate}</p>
              <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[var(--text-primary)] mt-1 leading-tight">
                Добрый день{greetingName}
              </h1>
            </div>

            <div className="app-card-inner flex items-center gap-5 bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5">
              <ProgressRing completed={takenCount} total={totalCount} size={senior ? 108 : 96} />
              <div className="space-y-1 min-w-0">
                <p className="font-display font-bold text-lg text-[var(--text-primary)]">
                  {totalCount === 0
                    ? 'На сегодня приёмов нет'
                    : takenCount === totalCount
                      ? 'Все приёмы выполнены'
                      : `Выпито ${takenCount} из ${totalCount}`}
                </p>
                <p className="senior-subtext text-sm text-[var(--text-secondary)]">
                  {nextPending && nextPending.status !== 'taken'
                    ? `Ближайший: ${nextPending.medication.name} в ${nextPending.time}`
                    : totalCount > 0
                      ? 'Отличная дисциплина сегодня.'
                      : 'Добавьте курс лечения во вкладке «Рецепты».'}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-soft)] grid grid-cols-2 lg:grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={onToggleSeniorMode}
                className={`senior-btn app-btn w-full min-h-[46px] px-3.5 py-2.5 border text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                  senior
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <Eye className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>{senior ? 'Крупный: Вкл' : 'Крупный шрифт'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleThemeMode}
                className="senior-btn app-btn w-full min-h-[46px] px-3.5 py-2.5 border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[var(--warn-text)] shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                )}
                <span>{isDark ? 'Светлая тема' : 'Ночной режим'}</span>
              </button>

              {nextPending && (
                <button
                  type="button"
                  onClick={() => onTestAlarm(nextPending)}
                  className="senior-btn app-btn col-span-2 lg:col-span-1 w-full min-h-[46px] px-3.5 py-2.5 border border-[var(--warn-border)] bg-[var(--warn-soft)] hover:opacity-90 text-[var(--warn-text)] text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <BellRing className="w-4 h-4 shrink-0" />
                  <span>Проверить будильник</span>
                </button>
              )}
            </div>
          </section>

          {safetyAlerts.length > 0 && (
            <section className="app-card bg-[var(--warn-soft)] border-[var(--warn-border)] p-4 sm:p-5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[var(--warn-text)]">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h2 className="font-display font-bold text-base">Памятка безопасности</h2>
                </div>
                {safetyAlerts.length > 1 && (
                  <span className="text-xs font-semibold tabular-nums">
                    {safetyAlerts.length} важн.
                  </span>
                )}
              </div>
              <p className="text-sm text-[var(--text-primary)] leading-snug">
                <strong className="font-semibold">{safetyAlerts[0].title}:</strong>{' '}
                {safetyAlerts[0].description}
              </p>
            </section>
          )}
        </div>

        {/* Right chronological timeline with distinct tonal period blocks & per-med colored cards */}
        <div className="lg:col-span-8 space-y-5">
          {totalCount === 0 ? (
            <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-8 text-center space-y-4">
              <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                Расписание на сегодня для «{activeMember.name}» пусто
              </h2>
              <p className="text-[var(--text-secondary)] max-w-md mx-auto">
                Создайте курс приёма вручную или сфотографируйте бумажный рецепт от врача во вкладке «Рецепты».
              </p>
              <button
                type="button"
                onClick={onGoToRecipes}
                className="senior-btn app-btn inline-flex items-center gap-2 min-h-[48px] px-6 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold transition-colors"
              >
                <Plus className="w-5 h-5" />
                <span>Добавить курс лечения</span>
              </button>
            </div>
          ) : (
            (() => {
              let runningSlot = 0;
              return PERIOD_ORDER.map((period) => {
                const list = grouped[period];
                if (list.length === 0) return null;
                const meta = PERIOD_LABELS[period];
                const periodTaken = list.filter((d) => d.status === 'taken').length;
                const style = PERIOD_STYLES[period];
                const PeriodIcon = style.Icon;

                return (
                  <section
                    key={period}
                    aria-label={`Приёмы: ${meta.title}`}
                    className="app-card p-3.5 sm:p-4 space-y-3.5 transition-colors"
                    style={{
                      backgroundColor: style.bgVar,
                      borderColor: style.borderVar,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] border flex items-center justify-center shrink-0"
                          style={{ borderColor: style.borderVar, color: style.accentVar }}
                        >
                          <PeriodIcon className="w-5 h-5" />
                        </span>
                        <div>
                          <h2 className="font-display text-lg font-bold text-[var(--text-primary)] leading-tight">
                            {meta.title}
                          </h2>
                          <p className="text-xs font-medium text-[var(--text-secondary)]">
                            {meta.range}
                          </p>
                        </div>
                      </div>
                      <span
                        className="text-xs sm:text-sm font-bold tabular-nums px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border"
                        style={{ borderColor: style.borderVar, color: style.accentVar }}
                      >
                        {periodTaken} из {list.length}
                      </span>
                    </div>

                    <div className="space-y-3">
                      {list.map((dose) => {
                        const slotIdx = runningSlot++ % 6;
                        const isTaken = dose.status === 'taken';
                        const isSnoozed = dose.status === 'snoozed';
                        const isSpeaking = speakingKey === dose.key;
                        const lowStock = dose.medication.quantity_current <= db.settings.low_stock_threshold;

                        return (
                          <article
                            key={dose.key}
                            data-slot={slotIdx}
                            data-taken={isTaken ? 'true' : undefined}
                            className="app-med-card p-4 sm:p-5 transition-colors"
                          >
                            <div className="flex items-start gap-4">
                              <PillAvatar
                                formType={dose.medication.form_type}
                                colorPrimary={dose.medication.color_primary}
                                colorSecondary={dose.medication.color_secondary}
                                hasScoreLine={dose.medication.has_score_line}
                                photoPath={dose.medication.photo_path}
                                size={senior ? 76 : 64}
                              />

                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <h3 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] leading-snug">
                                    {dose.medication.name}
                                  </h3>
                                  <span className="font-mono-num text-base font-bold text-[var(--text-primary)] px-2.5 py-0.5 rounded-lg bg-[var(--bg-surface)]/85 border border-[var(--border-soft)]">
                                    {dose.time}
                                  </span>
                                </div>

                                <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5">
                                  {dose.medication.inn}
                                </p>

                                <p className="senior-subtext text-sm sm:text-base font-medium text-[var(--text-primary)] mt-2">
                                  {dose.course.dose_text} · {MEAL_LABELS[dose.course.meal_relation]}
                                </p>

                                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                                  {isTaken && (
                                    <span className="font-semibold text-[var(--accent-text)]">
                                      Принято
                                      {dose.log?.taken_at
                                        ? ` в ${new Date(dose.log.taken_at).toLocaleTimeString('ru-RU', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                          })}`
                                        : ''}
                                    </span>
                                  )}
                                  {isSnoozed && (
                                    <span className="font-semibold text-[var(--warn-text)]">
                                      Отложено на 15 мин
                                      {dose.log?.snoozed_until ? ` (до ${dose.log.snoozed_until})` : ''}
                                    </span>
                                  )}
                                  {dose.course.is_critical && !isTaken && (
                                    <span className="font-semibold text-[var(--danger-text)]">
                                      Важный приём (будильник)
                                    </span>
                                  )}
                                  {lowStock && (
                                    <span className="font-semibold text-[var(--warn-text)]">
                                      Осталось {dose.medication.quantity_current} {dose.medication.unit}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="mt-4 pt-3.5 border-t border-[var(--border-soft)]/75 flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => onTakeDose(dose)}
                                aria-label={
                                  isTaken
                                    ? `Принято: ${dose.medication.name} в ${dose.time}`
                                    : `Выпил ${dose.medication.name} в ${dose.time}`
                                }
                                className={`senior-btn app-btn flex-1 min-w-[140px] min-h-[48px] px-5 py-2.5 font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                                  isTaken
                                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent-border)] hover:opacity-90'
                                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)]'
                                }`}
                              >
                                <Check className="w-5 h-5 shrink-0" />
                                <span>{isTaken ? 'Принято' : 'Выпил'}</span>
                              </button>

                              {!isTaken && (
                                <button
                                  type="button"
                                  onClick={() => onSnoozeDose(dose)}
                                  aria-label={`Отложить ${dose.medication.name} на 15 минут`}
                                  className="senior-btn app-btn min-h-[48px] px-4 py-2.5 bg-[var(--warn-soft)] hover:opacity-90 border border-[var(--warn-border)] text-[var(--warn-text)] font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                                >
                                  <Clock className="w-4 h-4 shrink-0" />
                                  <span>Позже (+15 мин)</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleSpeak(dose)}
                                aria-label={`Озвучить приём ${dose.medication.name}`}
                                className={`senior-btn app-btn min-h-[48px] px-4 py-2.5 border font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                                  isSpeaking
                                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                                    : 'bg-[var(--bg-surface)]/85 hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-soft)]'
                                }`}
                              >
                                {isSpeaking ? (
                                  <VolumeX className="w-4 h-4 shrink-0" />
                                ) : (
                                  <Volume2 className="w-4 h-4 shrink-0" />
                                )}
                                <span>{isSpeaking ? 'Стоп' : 'Озвучить'}</span>
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                );
              });
            })()
          )}
        </div>
      </div>
    </div>
  );
};
