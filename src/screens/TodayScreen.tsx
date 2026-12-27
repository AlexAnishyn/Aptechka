import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Lock,
  Mic,
  MicOff,
  Moon,
  PhoneCall,
  Pill,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  UserCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  DayPeriod,
  FamilyMember,
  HealthDiaryEntry,
  MemberAccessLevel,
  SafetyAlert,
  ScheduledDoseItem,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { ProgressRing } from '../components/ProgressRing';
import {
  ACCESS_LEVEL_LABELS,
  cleanTelHref,
  FamilySwitcher,
} from '../components/FamilySwitcher';
import {
  buildDailySchedule,
  formatRussianDate,
  MEAL_LABELS,
  PERIOD_LABELS,
  toIsoDate,
} from '../utils/scheduleEngine';
import {
  buildDoseVoiceAnnouncement,
  isSpeechRecognitionSupported,
  speakRussian,
  startRussianVoiceInput,
  stopSpeaking,
} from '../utils/voiceUtils';
import { evaluateDailyLimit } from '../utils/dailyLimitEngine';
import { parseTodayVoiceCommand } from '../utils/voiceCommandParser';

interface TodayScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  safetyAlerts: SafetyAlert[];
  onTakeDose: (dose: ScheduledDoseItem) => void;
  onTakePeriod: (doses: ScheduledDoseItem[]) => void;
  onSnoozeDose: (dose: ScheduledDoseItem) => void;
  onRecordPrnIntake: (medicationId: string) => void;
  onAddDiaryEntry: (entry: Omit<HealthDiaryEntry, 'id'>) => void;
  onUpdateMember: (memberId: string, patch: Partial<FamilyMember>) => void;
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
    hdrVar: string;
    hdrTextVar: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  morning: {
    bgVar: 'var(--period-morning-bg)',
    borderVar: 'var(--period-morning-border)',
    accentVar: 'var(--period-morning-accent)',
    hdrVar: 'var(--period-morning-hdr)',
    hdrTextVar: 'var(--period-morning-hdr-text)',
    Icon: Sunrise,
  },
  day: {
    bgVar: 'var(--period-day-bg)',
    borderVar: 'var(--period-day-border)',
    accentVar: 'var(--period-day-accent)',
    hdrVar: 'var(--period-day-hdr)',
    hdrTextVar: 'var(--period-day-hdr-text)',
    Icon: Sun,
  },
  evening: {
    bgVar: 'var(--period-evening-bg)',
    borderVar: 'var(--period-evening-border)',
    accentVar: 'var(--period-evening-accent)',
    hdrVar: 'var(--period-evening-hdr)',
    hdrTextVar: 'var(--period-evening-hdr-text)',
    Icon: Sunset,
  },
  night: {
    bgVar: 'var(--period-night-bg)',
    borderVar: 'var(--period-night-border)',
    accentVar: 'var(--period-night-accent)',
    hdrVar: 'var(--period-night-hdr)',
    hdrTextVar: 'var(--period-night-hdr-text)',
    Icon: Moon,
  },
};

const QUICK_VOICE_EXAMPLES = [
  'Выпил утренние',
  'Давление 130 на 80, пульс 70',
  'Кислород 98',
  'Что пить вечером?',
];

export const TodayScreen: React.FC<TodayScreenProps> = ({
  db,
  activeMember,
  safetyAlerts,
  onTakeDose,
  onTakePeriod,
  onSnoozeDose,
  onRecordPrnIntake,
  onAddDiaryEntry,
  onUpdateMember,
  onToggleSeniorMode,
  onToggleThemeMode,
  onSelectMember,
  onOpenFamilyManager,
  onTestAlarm,
  onGoToRecipes,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);

  // Collapsible Simple Daily Limit / PRN Panel
  const [showPrnPanel, setShowPrnPanel] = useState(false);
  const defaultPrnMedId = useMemo(() => {
    const otc = db.medications.find((m) =>
      /парацетамол|ибупрофен|нурофен|цитрамон/i.test(`${m.name} ${m.inn}`),
    );
    return otc?.id || db.medications[0]?.id || '';
  }, [db.medications]);
  const [prnMedId, setPrnMedId] = useState<string>('');
  const [prnTakenNotice, setPrnTakenNotice] = useState<string | null>(null);

  const selectedPrnMed = useMemo(
    () => db.medications.find((m) => m.id === (prnMedId || defaultPrnMedId)) || db.medications[0] || null,
    [db.medications, prnMedId, defaultPrnMedId],
  );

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

  const dailyLimitStatus = useMemo(() => {
    if (!selectedPrnMed) return null;
    return evaluateDailyLimit({
      medication: selectedPrnMed,
      allMedications: db.medications,
      intakeLogs: memberLogs,
      memberId: activeMember.id,
    });
  }, [selectedPrnMed, db.medications, memberLogs, activeMember.id]);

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
  const speechOk = isSpeechRecognitionSupported();
  const emergencyPhone = db.settings.care.emergency_phone || '103';

  const canViewSchedule =
    activeMember.relation === 'self' ||
    activeMember.their_access_granted_to_me === 'schedule' ||
    activeMember.their_access_granted_to_me === 'full_card';
  const selfMember = db.family_members.find((m) => m.relation === 'self') || db.family_members[0];

  const speakFeedback = (phrase: string) => {
    if (!db.settings.voice_readout) return;
    speakRussian(phrase, {
      engine: db.settings.voice_engine,
      voicePreset: db.settings.voice_preset,
      speechRate: db.settings.speech_rate,
      apiBaseUrl: db.settings.api_base_url,
    }).catch(() => {});
  };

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
      onStart: () => setSpeakingKey(dose.key),
      onEnd: () => setSpeakingKey((prev) => (prev === dose.key ? null : prev)),
    }).catch(() => {
      setSpeakingKey((prev) => (prev === dose.key ? null : prev));
    });
  };

  const executeVoiceCommand = (rawCommand: string) => {
    const parsed = parseTodayVoiceCommand(rawCommand, schedule);

    if (parsed.kind === 'take_period') {
      const pendingInPeriod = grouped[parsed.period].filter((d) => d.status !== 'taken');
      if (pendingInPeriod.length === 0) {
        const msg = `Все ${parsed.label} приёмы уже отмечены как выпитые.`;
        setVoiceFeedback({ text: msg, tone: 'ok' });
        speakFeedback(msg);
        return;
      }
      onTakePeriod(pendingInPeriod);
      const names = pendingInPeriod.map((d) => d.medication.name).join(', ');
      const msg = `Отмечены ${parsed.label} приёмы (${pendingInPeriod.length}): ${names}.`;
      setVoiceFeedback({ text: msg, tone: 'ok' });
      speakFeedback(msg);
      return;
    }

    if (parsed.kind === 'take_medication') {
      const dose = schedule.find((d) => d.key === parsed.doseKey);
      if (dose) {
        if (dose.status === 'taken') {
          const msg = `${dose.medication.name} в ${dose.time} уже отмечен как принятый.`;
          setVoiceFeedback({ text: msg, tone: 'ok' });
          speakFeedback(msg);
        } else {
          onTakeDose(dose);
          const msg = `Отлично, отметил приём: ${dose.medication.name} (${dose.time}).`;
          setVoiceFeedback({ text: msg, tone: 'ok' });
          speakFeedback(msg);
        }
        return;
      }
    }

    if (parsed.kind === 'log_vital' && parsed.vital.value_primary !== undefined) {
      const v = parsed.vital;
      const primaryValue = parsed.vital.value_primary;
      onAddDiaryEntry({
        member_id: activeMember.id,
        type: v.type,
        value_primary: primaryValue,
        value_secondary: v.value_secondary,
        pulse: v.pulse,
        note: 'Записано голосовой командой',
        recorded_at: new Date().toISOString(),
      });
      if (v.type === 'bp') {
        const msg = `Записал в дневник давление ${primaryValue}/${v.value_secondary ?? 80}${
          v.pulse ? `, пульс ${v.pulse}` : ''
        }.`;
        setVoiceFeedback({ text: msg, tone: primaryValue >= 160 ? 'warn' : 'ok' });
        speakFeedback(msg);
      } else if (v.type === 'spo2') {
        const low = primaryValue < 92;
        const msg = low
          ? `Внимание! Кислород в крови ${primaryValue}% ниже нормы. При одышке наберите 103.`
          : `Записал в дневник кислород в крови: ${primaryValue}%.`;
        setVoiceFeedback({ text: msg, tone: low ? 'warn' : 'ok' });
        speakFeedback(msg);
      } else {
        const msg = `Записал в дневник температуру ${primaryValue} °C.`;
        setVoiceFeedback({ text: msg, tone: primaryValue >= 38.5 ? 'warn' : 'ok' });
        speakFeedback(msg);
      }
      return;
    }

    if (parsed.kind === 'query_schedule') {
      const targetList = parsed.period ? grouped[parsed.period] : schedule;
      const pending = targetList.filter((d) => d.status !== 'taken');
      const periodName = parsed.period ? PERIOD_LABELS[parsed.period].title.toLowerCase() : 'сегодня';
      if (pending.length === 0) {
        const msg = `На ${periodName} невыпитых лекарств не осталось.`;
        setVoiceFeedback({ text: msg, tone: 'ok' });
        speakFeedback(msg);
      } else {
        const summary = pending.map((d) => `${d.medication.name} в ${d.time}`).join(', ');
        const msg = `На ${periodName} осталось принять: ${summary}.`;
        setVoiceFeedback({ text: msg, tone: 'ok' });
        speakFeedback(msg);
      }
      return;
    }

    setVoiceFeedback({
      text: `Команда «${rawCommand}» не распознана. Скажите, например: «Выпил утренние» или «Давление 130 на 80».`,
      tone: 'warn',
    });
  };

  const handleStartVoiceCommand = () => {
    if (voiceListening) return;
    setVoiceListening(true);
    setVoiceFeedback(null);
    const stop = startRussianVoiceInput(
      (transcript) => {
        executeVoiceCommand(transcript);
      },
      () => setVoiceListening(false),
      {
        extraVocab: db.medications.map((m) => m.name),
        apiBaseUrl: db.settings.api_base_url,
      },
    );
    if (!stop) setVoiceListening(false);
  };

  const handlePrnTake = () => {
    if (!selectedPrnMed) return;
    onRecordPrnIntake(selectedPrnMed.id);
    setPrnTakenNotice(`Записан внеплановый приём: ${selectedPrnMed.name} (${selectedPrnMed.dosage}).`);
  };

  if (!canViewSchedule) {
    const myAccess = activeMember.my_access_granted_to_them || 'none';
    return (
      <div className="space-y-6">
        <FamilySwitcher
          members={db.family_members}
          activeMemberId={activeMember.id}
          emergencyPhone={emergencyPhone}
          onSelectMember={onSelectMember}
          onOpenFamilyManager={onOpenFamilyManager}
        />

        <section
          aria-label="Доступ к графику ограничен"
          className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-6 sm:p-8 max-w-2xl mx-auto space-y-6"
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn-text)] flex items-center justify-center shrink-0">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                График «{activeMember.name}» скрыт
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                Этот член семьи пока не открыл вам доступ к своему расписанию приёма лекарств. Вы можете позвонить ему или настроить, какие свои данные вы открываете ему.
              </p>
            </div>
          </div>

          <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <UserCheck className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Ваш доступ для {activeMember.name}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['none', 'schedule', 'full_card'] as MemberAccessLevel[]).map((level) => {
                const selected = myAccess === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      onUpdateMember(activeMember.id, { my_access_granted_to_them: level })
                    }
                    className={`app-btn min-h-[44px] px-3 text-xs sm:text-sm font-semibold border transition-colors ${
                      selected
                        ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {ACCESS_LEVEL_LABELS[level]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeMember.phone && (
              <a
                href={cleanTelHref(activeMember.phone)}
                className="app-btn senior-btn min-h-[50px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-bold inline-flex items-center gap-2"
              >
                <PhoneCall className="w-5 h-5" />
                <span>Позвонить: {activeMember.phone}</span>
              </a>
            )}
            <a
              href={cleanTelHref(emergencyPhone)}
              className="app-btn min-h-[50px] px-4 bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--danger-text)] font-bold inline-flex items-center gap-2"
            >
              <ShieldAlert className="w-5 h-5" />
              <span>Скорая {emergencyPhone}</span>
            </a>
            {selfMember && selfMember.id !== activeMember.id && (
              <button
                type="button"
                onClick={() => onSelectMember(selfMember.id)}
                className="app-btn min-h-[50px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold"
              >
                Вернуться к моему графику
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Multi-member family switcher + quick dialer + emergency 103/112 */}
      <FamilySwitcher
        members={db.family_members}
        activeMemberId={activeMember.id}
        emergencyPhone={emergencyPhone}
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

          {/* Compact Daily Limit / PRN Panel */}
          {db.medications.length > 0 && (
            <section
              aria-label="Приём вне расписания и суточный лимит"
              className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-5 space-y-3"
            >
              <button
                type="button"
                onClick={() => {
                  setShowPrnPanel((v) => !v);
                  setPrnTakenNotice(null);
                }}
                aria-expanded={showPrnPanel}
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)] leading-tight">
                      Вне расписания · Суточный лимит
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Контроль безопасной дозы за 24 часа
                    </p>
                  </div>
                </div>
                {showPrnPanel ? (
                  <ChevronUp className="w-5 h-5 text-[var(--text-secondary)] shrink-0" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-[var(--text-secondary)] shrink-0" />
                )}
              </button>

              {showPrnPanel && selectedPrnMed && dailyLimitStatus && (
                <div className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
                  <div>
                    <label
                      htmlFor="prn-med-select"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Выберите препарат из аптечки
                    </label>
                    <select
                      id="prn-med-select"
                      value={selectedPrnMed.id}
                      onChange={(e) => {
                        setPrnMedId(e.target.value);
                        setPrnTakenNotice(null);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
                    >
                      {db.medications.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.dosage}) · ост. {m.quantity_current} {m.unit}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Clean single-bar daily limit gauge */}
                  <div
                    className={`app-card-inner p-3 space-y-2 border ${
                      dailyLimitStatus.level === 'limit_reached'
                        ? 'bg-[var(--danger-soft)] border-[var(--danger-border)]'
                        : dailyLimitStatus.level === 'caution'
                          ? 'bg-[var(--warn-soft)] border-[var(--warn-border)]'
                          : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-[var(--text-primary)]">{dailyLimitStatus.summaryText}</span>
                      <span
                        className={
                          dailyLimitStatus.level === 'limit_reached'
                            ? 'text-[var(--danger-text)]'
                            : dailyLimitStatus.level === 'caution'
                              ? 'text-[var(--warn-text)]'
                              : 'text-[var(--accent-text)]'
                        }
                      >
                        {dailyLimitStatus.level === 'limit_reached'
                          ? 'Лимит!'
                          : dailyLimitStatus.level === 'caution'
                            ? 'Осторожно'
                            : 'В норме'}
                      </span>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-soft)]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(4, dailyLimitStatus.percentUsed)}%`,
                          backgroundColor:
                            dailyLimitStatus.level === 'limit_reached'
                              ? 'var(--danger)'
                              : dailyLimitStatus.level === 'caution'
                                ? 'var(--warn)'
                                : 'var(--accent)',
                        }}
                      />
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-snug">
                      {dailyLimitStatus.warningText}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={dailyLimitStatus.level === 'limit_reached' || selectedPrnMed.quantity_current <= 0}
                    onClick={handlePrnTake}
                    className="app-btn w-full min-h-[44px] px-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Pill className="w-4 h-4" />
                    <span>
                      {dailyLimitStatus.level === 'limit_reached'
                        ? 'Суточный лимит исчерпан'
                        : `Принять 1 дозу (${selectedPrnMed.dosage})`}
                    </span>
                  </button>

                  {prnTakenNotice && (
                    <p role="status" className="text-xs font-semibold text-[var(--accent-text)]">
                      {prnTakenNotice}
                    </p>
                  )}
                </div>
              )}
            </section>
          )}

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

        {/* Right chronological timeline: Voice Commands + Strongly Separated Day Periods */}
        <div className="lg:col-span-8 space-y-6">
          {/* Compact Voice Command Bar */}
          <section
            aria-label="Голосовые команды на главном экране"
            className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)]">
                  Голосовые команды
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Скажите вслух или нажмите пример — отмечу приём или запишу показатели
                </p>
              </div>
              {speechOk && (
                <button
                  type="button"
                  onClick={handleStartVoiceCommand}
                  aria-label="Сказать голосовую команду"
                  className={`app-btn senior-btn min-h-[44px] px-4 font-semibold text-sm inline-flex items-center gap-2 border transition-colors shrink-0 ${
                    voiceListening
                      ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                      : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                  }`}
                >
                  {voiceListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{voiceListening ? 'Слушаю...' : 'Сказать команду'}</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_VOICE_EXAMPLES.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => executeVoiceCommand(cmd)}
                  className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
                >
                  «{cmd}»
                </button>
              ))}
            </div>

            {voiceFeedback && (
              <div
                role="status"
                className={`rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold border ${
                  voiceFeedback.tone === 'warn'
                    ? 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn-text)]'
                    : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]'
                }`}
              >
                {voiceFeedback.text}
              </div>
            )}
          </section>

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
            <div className="space-y-8">
              {(() => {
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
                      className="app-period-block transition-colors"
                      style={{
                        backgroundColor: style.bgVar,
                        borderColor: style.borderVar,
                      }}
                    >
                      {/* Bold, high-contrast saturated period header banner */}
                      <header
                        className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                        style={{
                          backgroundColor: style.hdrVar,
                          color: style.hdrTextVar,
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                            <PeriodIcon className="w-5 h-5" />
                          </span>
                          <div className="min-w-0">
                            <h2 className="font-display text-lg sm:text-xl font-extrabold uppercase tracking-wide leading-tight">
                              {meta.title}
                            </h2>
                            <p className="text-xs sm:text-sm font-semibold opacity-90">
                              {meta.range}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs sm:text-sm font-extrabold tabular-nums px-3.5 py-1.5 rounded-xl bg-black/20 whitespace-nowrap shrink-0">
                          {periodTaken} из {list.length}
                        </span>
                      </header>

                      <div className="p-3.5 sm:p-4 space-y-3.5">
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
                                    <span className="font-mono-num text-base font-bold text-[var(--text-primary)] px-2.5 py-0.5 rounded-lg bg-[var(--bg-surface)]/90 border border-[var(--border-soft)]">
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
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
