import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Leaf,
  Lightbulb,
  Mic,
  MicOff,
  Moon,
  Pencil,
  PhoneCall,
  Pill,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  DayPeriod,
  FamilyMember,
  HealthDiaryEntry,
  SafetyAlert,
  ScheduledDoseItem,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { ProgressRing } from '../components/ProgressRing';
import { cleanTelHref } from '../utils/phoneUtils';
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
import { buildDoseCareTips } from '../utils/doseTips';
import type { EmergencyCountryInfo } from '../utils/emergencyGeo';

interface TodayScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  safetyAlerts: SafetyAlert[];
  emergencyInfo: EmergencyCountryInfo;
  onTakeDose: (dose: ScheduledDoseItem) => void;
  onTakePeriod: (doses: ScheduledDoseItem[]) => void;
  onSnoozeDose: (dose: ScheduledDoseItem) => void;
  onRecordPrnIntake: (medicationId: string) => void;
  onAddDiaryEntry: (entry: Omit<HealthDiaryEntry, 'id'>) => void;
  onUpdateEmergencyPhone: (phone: string) => void;
  onOpenAlarmSettings: () => void;
  onOpenQuickAdd: () => void;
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
  emergencyInfo,
  onTakeDose,
  onTakePeriod,
  onSnoozeDose,
  onRecordPrnIntake,
  onAddDiaryEntry,
  onUpdateEmergencyPhone,
  onOpenAlarmSettings,
  onOpenQuickAdd,
}) => {
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const stopVoiceRef = React.useRef<(() => void) | null>(null);
  const [editingEmergency, setEditingEmergency] = useState(false);
  const [emergencyDraft, setEmergencyDraft] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState<{
    text: string;
    tone: 'ok' | 'warn';
  } | null>(null);

  // Collapsible Simple Daily Limit / PRN Panel (actual pharmacy medicines only)
  const pharmacyMeds = useMemo(
    () => db.medications.filter((m) => m.in_pharmacy !== false),
    [db.medications],
  );
  const [showPrnPanel, setShowPrnPanel] = useState(false);
  const [showAllAdvice, setShowAllAdvice] = useState(false);
  const defaultPrnMedId = useMemo(() => {
    const otc = pharmacyMeds.find((m) =>
      /парацетамол|ибупрофен|нурофен|цитрамон/i.test(`${m.name} ${m.inn}`),
    );
    return otc?.id || pharmacyMeds[0]?.id || '';
  }, [pharmacyMeds]);
  const [prnMedId, setPrnMedId] = useState<string>('');
  const [prnTakenNotice, setPrnTakenNotice] = useState<string | null>(null);

  const selectedPrnMed = useMemo(
    () => pharmacyMeds.find((m) => m.id === (prnMedId || defaultPrnMedId)) || pharmacyMeds[0] || null,
    [pharmacyMeds, prnMedId, defaultPrnMedId],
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
  const speechOk = isSpeechRecognitionSupported();
  const emergencyPhone = emergencyInfo.emergencyNumber;
  const emergencyCountryLabel =
    emergencyInfo.source === 'ip' && emergencyInfo.countryName && emergencyInfo.countryName !== 'Международный'
      ? ` (${emergencyInfo.countryName})`
      : '';
  const careContactName = db.settings.care.contact_name?.trim() || 'Близкому';
  const careContactPhone = db.settings.care.contact_phone?.trim() || '';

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
    if (voiceListening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setVoiceListening(false);
      return;
    }
    setVoiceListening(true);
    setVoiceFeedback(null);
    const stop = startRussianVoiceInput(
      (transcript) => {
        executeVoiceCommand(transcript);
      },
      () => {
        setVoiceListening(false);
        stopVoiceRef.current = null;
      },
      {
        extraVocab: db.medications.map((m) => m.name),
        apiBaseUrl: db.settings.api_base_url,
        onError: (msg) => {
          setVoiceFeedback({ text: msg, tone: 'warn' });
        },
      },
    );
    stopVoiceRef.current = stop;
    if (!stop) setVoiceListening(false);
  };

  const handlePrnTake = () => {
    if (!selectedPrnMed) return;
    onRecordPrnIntake(selectedPrnMed.id);
    setPrnTakenNotice(`Записан внеплановый приём: ${selectedPrnMed.name} (${selectedPrnMed.dosage}).`);
  };

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start min-w-0">
        {/* Left summary column */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-20 min-w-0">
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-6 space-y-5 min-w-0">
            <div>
              <p className="text-sm font-medium text-[var(--text-secondary)]">{capitalizedDate}</p>
              <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[var(--text-primary)] mt-1 leading-tight">
                Добрый день{greetingName}
              </h1>
            </div>

            <div className="app-card-inner flex items-center gap-4 sm:gap-5 bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5 min-w-0">
              <ProgressRing completed={takenCount} total={totalCount} size={senior ? 104 : 92} />
              <div className="space-y-1 min-w-0 flex-1">
                <p className="font-display font-bold text-lg text-[var(--text-primary)]">
                  {totalCount === 0
                    ? 'На сегодня приёмов нет'
                    : takenCount === totalCount
                      ? 'Все приёмы выполнены'
                      : `Выпито ${takenCount} из ${totalCount}`}
                </p>
                <p className="senior-subtext text-sm text-[var(--text-secondary)] break-words">
                  {nextPending && nextPending.status !== 'taken'
                    ? `Ближайший: ${nextPending.medication.name} в ${nextPending.time}`
                    : totalCount > 0
                      ? 'Отличная дисциплина сегодня.'
                      : 'Нажмите «Добавить в график приёма» ниже.'}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-soft)] space-y-2.5 min-w-0">
              {/* 1. Quick one-tap call bar FIRST: emergency call button + inline pencil edit button + optional close contact */}
              <div className="space-y-2 min-w-0" aria-label="Быстрый вызов помощи">
                <div className="flex items-stretch gap-2 min-w-0">
                  <a
                    href={cleanTelHref(emergencyPhone)}
                    aria-label={`Вызвать экстренную службу ${emergencyPhone}${emergencyCountryLabel}`}
                    data-tone="rose"
                    className="btn-glow app-btn flex-1 min-w-0 min-h-[44px] px-3 bg-[var(--danger-soft)] hover:bg-[var(--danger)] hover:text-white border border-[var(--danger-border)] text-xs sm:text-sm font-bold text-[var(--danger-text)] inline-flex items-center justify-center gap-2 transition-all"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {emergencyInfo.serviceLabel} {emergencyPhone}
                      {emergencyCountryLabel}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (!editingEmergency) {
                        setEmergencyDraft(db.settings.care.emergency_phone || emergencyPhone);
                      }
                      setEditingEmergency((v) => !v);
                    }}
                    aria-label="Изменить экстренный номер"
                    title="Изменить экстренный номер"
                    className="app-btn w-11 min-h-[44px] shrink-0 bg-[var(--danger-soft)] hover:bg-[var(--danger)] hover:text-white border border-[var(--danger-border)] text-[var(--danger-text)] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {editingEmergency ? <X className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                  </button>
                </div>

                {editingEmergency && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onUpdateEmergencyPhone(emergencyDraft.trim());
                      setEditingEmergency(false);
                    }}
                    className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--danger-border)] p-3 space-y-2"
                  >
                    <label
                      htmlFor="inline-emergency-phone"
                      className="block text-xs font-bold text-[var(--text-primary)]"
                    >
                      Экстренный номер (пусто — автоопределение по стране)
                    </label>
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        id="inline-emergency-phone"
                        type="tel"
                        value={emergencyDraft}
                        onChange={(e) => setEmergencyDraft(e.target.value)}
                        placeholder="112 или 103"
                        className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num font-bold text-sm text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Сохранить
                      </button>
                    </div>
                  </form>
                )}

                {careContactPhone && (
                  <a
                    href={cleanTelHref(careContactPhone)}
                    aria-label={`Позвонить близкому: ${careContactName}`}
                    data-tone="teal"
                    className="btn-glow app-btn w-full min-h-[44px] px-3.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-soft)] border border-[var(--border-soft)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-all"
                  >
                    <PhoneCall className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <span className="truncate">Позвонить: {careContactName}</span>
                  </a>
                )}
              </div>

              {/* 2. Add to schedule button BELOW the call buttons — opens direct Quick Add modal right on Today */}
              <button
                type="button"
                onClick={onOpenQuickAdd}
                data-tone="emerald"
                className="btn-glow senior-btn app-btn w-full min-h-[48px] px-4 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Добавить в график приёма</span>
              </button>

              {/* 3. Alarm configuration button (replaces Test Alarm) */}
              <button
                type="button"
                onClick={onOpenAlarmSettings}
                data-tone="amber"
                className="btn-glow senior-btn app-btn w-full min-h-[44px] px-3.5 py-2 border border-[var(--warn-border)] bg-[var(--warn-soft)] hover:opacity-95 text-[var(--warn-text)] text-sm font-semibold transition-all flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <BellRing className="w-4 h-4 shrink-0" />
                <span>Настроить будильник</span>
              </button>
            </div>
          </section>

          {/* Clear Everyday Single-Dose / Off-Schedule Safety Tracker */}
          {pharmacyMeds.length > 0 && (
            <section
              aria-label="Выпил вне расписания и контроль дневной нормы"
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
                      Выпил вне расписания
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Разовая таблетка (от боли, жара) и контроль суточной нормы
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
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Если выпили таблетку не по графику — например, обезболивающее или от температуры — отметьте её здесь. Aptechka учтёт остаток и проверит, не превышена ли безопасная норма за 24 часа.
                  </p>
                  <div>
                    <label
                      htmlFor="prn-med-select"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Какое лекарство выпили?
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
                      {pharmacyMeds.map((m) => (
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
            <section
              aria-label="Забота и подсказки по вашему графику"
              className={`app-card p-4 sm:p-5 space-y-3 border ${
                safetyAlerts[0].severity === 'critical'
                  ? 'bg-[var(--danger-soft)] border-[var(--danger-border)]'
                  : safetyAlerts[0].severity === 'info'
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                    : 'bg-[var(--warn-soft)] border-[var(--warn-border)]'
              }`}
            >
              <div
                className={`flex items-center justify-between gap-2 ${
                  safetyAlerts[0].severity === 'critical'
                    ? 'text-[var(--danger-text)]'
                    : safetyAlerts[0].severity === 'info'
                      ? 'text-[var(--accent-text)]'
                      : 'text-[var(--warn-text)]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h2 className="font-display font-bold text-base">Забота и подсказки</h2>
                </div>
                {safetyAlerts.length > 1 && (
                  <span className="text-xs font-semibold tabular-nums">
                    {safetyAlerts.length} замеч.
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {(showAllAdvice ? safetyAlerts : safetyAlerts.slice(0, 2)).map((alert) => (
                  <p key={alert.id} className="text-sm text-[var(--text-primary)] leading-snug">
                    <strong
                      className={`font-semibold ${
                        alert.severity === 'critical'
                          ? 'text-[var(--danger-text)]'
                          : alert.severity === 'info'
                            ? 'text-[var(--accent-text)]'
                            : 'text-[var(--warn-text)]'
                      }`}
                    >
                      {alert.title}:
                    </strong>{' '}
                    {alert.description}
                  </p>
                ))}
              </div>

              {safetyAlerts.length > 2 && (
                <button
                  type="button"
                  onClick={() => setShowAllAdvice((v) => !v)}
                  className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  {showAllAdvice
                    ? 'Свернуть'
                    : `Показать все советы (${safetyAlerts.length})`}
                </button>
              )}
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
                {activeMember.name?.trim()
                  ? `Расписание на сегодня для «${activeMember.name.trim()}» пусто`
                  : 'Расписание на сегодня пока пусто'}
              </h2>
              <p className="text-[var(--text-secondary)] max-w-md mx-auto">
                Добавьте лекарство или народное средство прямо здесь — оно автоматически появится в расписании и Аптечке.
              </p>
              <button
                type="button"
                onClick={onOpenQuickAdd}
                className="senior-btn app-btn inline-flex items-center gap-2 min-h-[48px] px-6 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold transition-colors"
              >
                <Plus className="w-5 h-5" />
                <span>Добавить в график приёма</span>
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
                          const lowStock =
                            dose.medication.in_pharmacy !== false &&
                            dose.medication.quantity_current <= db.settings.low_stock_threshold;
                          const careTips = buildDoseCareTips(dose, safetyAlerts);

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

                                  <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5 flex items-center gap-1.5">
                                    {dose.medication.category === 'natural_remedy' && (
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] shrink-0">
                                        <Leaf className="w-3.5 h-3.5" />
                                        <span>Народное</span>
                                        <span aria-hidden="true">·</span>
                                      </span>
                                    )}
                                    <span className="truncate">{dose.medication.inn}</span>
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

                              {/* Helpful care tips under EVERY scheduled medication */}
                              {careTips.length > 0 && (
                                <div
                                  data-dose-tips="true"
                                  className="mt-3 rounded-xl px-3.5 py-2.5 bg-[var(--bg-surface)]/80 border border-[var(--border-soft)]/80 space-y-1.5"
                                >
                                  {careTips.map((tip, tIdx) => (
                                    <p
                                      key={tIdx}
                                      className={`text-xs sm:text-sm leading-snug flex items-start gap-2 ${
                                        tip.kind === 'warning'
                                          ? 'text-[var(--warn-text)] font-medium'
                                          : 'text-[var(--text-secondary)]'
                                      }`}
                                    >
                                      {tip.kind === 'warning' ? (
                                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--warn-text)]" />
                                      ) : (
                                        <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent-text)]" />
                                      )}
                                      <span>{tip.text}</span>
                                    </p>
                                  ))}
                                </div>
                              )}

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
