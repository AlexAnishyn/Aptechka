import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Clock,
  Eye,
  Plus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  DayPeriod,
  SafetyAlert,
  ScheduledDoseItem,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { ProgressRing } from '../components/ProgressRing';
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
  safetyAlerts: SafetyAlert[];
  onTakeDose: (dose: ScheduledDoseItem) => void;
  onSnoozeDose: (dose: ScheduledDoseItem) => void;
  onToggleSeniorMode: () => void;
  onTestAlarm: (dose: ScheduledDoseItem) => void;
  onGoToRecipes: () => void;
}

const PERIOD_ORDER: DayPeriod[] = ['morning', 'day', 'evening', 'night'];

export const TodayScreen: React.FC<TodayScreenProps> = ({
  db,
  safetyAlerts,
  onTakeDose,
  onSnoozeDose,
  onToggleSeniorMode,
  onTestAlarm,
  onGoToRecipes,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => toIsoDate(today), [today]);

  const schedule = useMemo(
    () => buildDailySchedule(db.courses, db.medications, db.intake_logs, todayStr),
    [db.courses, db.medications, db.intake_logs, todayStr],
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

  const greetingName = db.profile.name ? `, ${db.profile.name}` : '';
  const formattedDate = formatRussianDate(today);
  const capitalizedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
  const senior = db.settings.senior_mode;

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
    speakRussian(phrase);
    window.setTimeout(() => {
      setSpeakingKey((prev) => (prev === dose.key ? null : prev));
    }, 6000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left summary column */}
      <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
        <section className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 shadow-xs space-y-5">
          <div>
            <p className="text-sm font-medium text-[#52605A]">{capitalizedDate}</p>
            <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#1C2421] mt-1 leading-tight">
              Добрый день{greetingName}
            </h1>
          </div>

          <div className="flex items-center gap-5">
            <ProgressRing completed={takenCount} total={totalCount} size={senior ? 112 : 100} />
            <div className="space-y-1">
              <p className="font-display font-bold text-lg text-[#1C2421]">
                {totalCount === 0
                  ? 'На сегодня приёмов нет'
                  : takenCount === totalCount
                    ? 'Все приёмы выполнены'
                    : `Выпито ${takenCount} из ${totalCount} приёмов`}
              </p>
              <p className="senior-subtext text-sm text-[#52605A]">
                {nextPending && nextPending.status !== 'taken'
                  ? `Ближайший приём: ${nextPending.medication.name} в ${nextPending.time}`
                  : totalCount > 0
                    ? 'Отличная дисциплина сегодня.'
                    : 'Добавьте курс лечения, чтобы получать напоминания.'}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6E1D8] grid grid-cols-2 lg:grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={onToggleSeniorMode}
              className={`senior-btn w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                senior
                  ? 'bg-[#E7F4EE] border-[#2E7D5B] text-[#1C2421]'
                  : 'bg-[#FAF8F5] border-[#E6E1D8] text-[#1C2421] hover:bg-[#F2ECE3]'
              }`}
            >
              <Eye className="w-4 h-4 text-[#2E7D5B] shrink-0" />
              <span>{senior ? 'Крупный: Вкл' : 'Крупный шрифт'}</span>
            </button>

            {nextPending && (
              <button
                type="button"
                onClick={() => onTestAlarm(nextPending)}
                className="senior-btn w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#FDF2E3] text-[#1C2421] text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <BellRing className="w-4 h-4 text-[#C97A16] shrink-0" />
                <span>Будильник</span>
              </button>
            )}
          </div>
        </section>

        {safetyAlerts.length > 0 && (
          <section className="rounded-[20px] bg-[#FDF2E3] border border-[#E6CFA8] p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[#9C5C0A]">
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
            <p className="text-sm text-[#1C2421] leading-snug">
              <strong className="font-semibold">{safetyAlerts[0].title}:</strong>{' '}
              {safetyAlerts[0].description}
            </p>
          </section>
        )}
      </div>

      {/* Right chronological timeline */}
      <div className="lg:col-span-8 space-y-6">
        {totalCount === 0 ? (
          <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-8 text-center space-y-4">
            <h2 className="font-display text-xl font-bold text-[#1C2421]">
              Расписание на сегодня пусто
            </h2>
            <p className="text-[#52605A] max-w-md mx-auto">
              Создайте курс приёма вручную или сфотографируйте бумажный рецепт от врача во вкладке «Рецепты».
            </p>
            <button
              type="button"
              onClick={onGoToRecipes}
              className="senior-btn inline-flex items-center gap-2 min-h-[48px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span>Добавить курс лечения</span>
            </button>
          </div>
        ) : (
          PERIOD_ORDER.map((period) => {
            const list = grouped[period];
            if (list.length === 0) return null;
            const meta = PERIOD_LABELS[period];
            const periodTaken = list.filter((d) => d.status === 'taken').length;

            return (
              <section key={period} className="space-y-3" aria-label={`Приёмы: ${meta.title}`}>
                <div className="flex items-baseline justify-between px-1">
                  <h2 className="font-display text-lg font-bold text-[#1C2421]">
                    {meta.title}
                  </h2>
                  <span className="text-sm text-[#52605A] tabular-nums">
                    {periodTaken} из {list.length} · {meta.range}
                  </span>
                </div>

                <div className="space-y-3.5">
                  {list.map((dose) => {
                    const isTaken = dose.status === 'taken';
                    const isSnoozed = dose.status === 'snoozed';
                    const isSpeaking = speakingKey === dose.key;
                    const lowStock = dose.medication.quantity_current <= db.settings.low_stock_threshold;

                    return (
                      <article
                        key={dose.key}
                        className={`rounded-[20px] border p-4 sm:p-5 transition-colors ${
                          isTaken
                            ? 'bg-[#F3FAF6] border-[#C6E5D5]'
                            : 'bg-white border-[#E6E1D8]'
                        }`}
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
                              <h3 className="font-display text-lg sm:text-xl font-bold text-[#1C2421] leading-snug">
                                {dose.medication.name}
                              </h3>
                              <span className="font-mono-num text-base font-semibold text-[#1C2421]">
                                {dose.time}
                              </span>
                            </div>

                            <p className="text-sm text-[#52605A] truncate">
                              {dose.medication.inn}
                            </p>

                            <p className="senior-subtext text-sm sm:text-base font-medium text-[#1C2421] mt-2">
                              {dose.course.dose_text} · {MEAL_LABELS[dose.course.meal_relation]}
                            </p>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#52605A]">
                              {isTaken && (
                                <span className="font-semibold text-[#2E7D5B]">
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
                                <span className="font-semibold text-[#C97A16]">
                                  Отложено на 15 мин
                                  {dose.log?.snoozed_until ? ` (до ${dose.log.snoozed_until})` : ''}
                                </span>
                              )}
                              {dose.course.is_critical && !isTaken && (
                                <span className="font-medium text-[#C94436]">
                                  Важный приём (будильник)
                                </span>
                              )}
                              {lowStock && (
                                <span className="font-medium text-[#C97A16]">
                                  Осталось {dose.medication.quantity_current} {dose.medication.unit}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3.5 border-t border-[#E6E1D8]/80 flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onTakeDose(dose)}
                            aria-label={
                              isTaken
                                ? `Принято: ${dose.medication.name} в ${dose.time}`
                                : `Выпил ${dose.medication.name} в ${dose.time}`
                            }
                            className={`senior-btn flex-1 min-w-[140px] min-h-[48px] px-5 py-2.5 rounded-2xl font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                              isTaken
                                ? 'bg-[#E7F4EE] text-[#2E7D5B] border border-[#2E7D5B]/35 hover:bg-[#D7EDE2]'
                                : 'bg-[#2E7D5B] hover:bg-[#25694B] text-white'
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
                              className="senior-btn min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#FDF2E3] hover:bg-[#FAE6C9] text-[#9C5C0A] font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                            >
                              <Clock className="w-4 h-4 shrink-0" />
                              <span>Позже (+15 мин)</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSpeak(dose)}
                            aria-label={`Озвучить приём ${dose.medication.name}`}
                            className={`senior-btn min-h-[48px] px-4 py-2.5 rounded-2xl border font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                              isSpeaking
                                ? 'bg-[#1C2421] text-white border-[#1C2421]'
                                : 'bg-[#FAF8F5] hover:bg-[#EFEAE0] text-[#1C2421] border-[#E6E1D8]'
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
          })
        )}
      </div>
    </div>
  );
};
