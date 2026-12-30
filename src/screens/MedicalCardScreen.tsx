import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileDown,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  ConditionSource,
  ConditionStatus,
  FamilyMember,
  HealthDiaryEntry,
  MedicalCondition,
  ProfileSex,
} from '../types/models';
import { DoctorReportModal } from '../components/DoctorReportModal';
import { VitalsTrackerSection } from '../components/VitalsTrackerSection';
import { extractDiagnosesFromInput } from '../services/aiClient';
import { filterNewDiagnosisCandidates } from '../utils/diagnosisExtractor';
import { toIsoDate } from '../utils/scheduleEngine';
import { correctDiagnosisSpeech } from '../utils/speechMedicalCorrector';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

interface MedicalCardScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  aiCareFocusSummary?: string;
  onUpdateMember: (memberId: string, patch: Partial<FamilyMember>) => void;
  onAddConditions: (
    memberId: string,
    conditions: Array<Omit<MedicalCondition, 'id' | 'member_id' | 'created_at'>>,
    newAllergies?: string[],
  ) => void;
  onUpdateConditionStatus: (conditionId: string, status: ConditionStatus) => void;
  onConfirmAiCondition?: (conditionId: string) => void;
  onDeleteCondition: (conditionId: string) => void;
  onAddDiaryEntry: (entry: Omit<HealthDiaryEntry, 'id' | 'member_id'>) => void;
}

const BLOOD_TYPES = [
  '',
  'O(I) Rh+',
  'O(I) Rh-',
  'A(II) Rh+',
  'A(II) Rh-',
  'B(III) Rh+',
  'B(III) Rh-',
  'AB(IV) Rh+',
  'AB(IV) Rh-',
];

export const CONDITION_STATUS_LABELS: Record<ConditionStatus, string> = {
  chronic: 'Хроническое',
  active: 'В лечении',
  remission: 'Ремиссия',
  past: 'Перенесено ранее',
};

const SOURCE_LABELS: Record<ConditionSource, string> = {
  manual: 'Добавлено вручную',
  voice: 'Надиктовано голосом',
  document_photo: 'Из выписки / справки',
  prescription: 'Из рецепта врача',
  diary: 'Из дневника',
  schedule_ai: 'По активным курсам',
};

export const MedicalCardScreen: React.FC<MedicalCardScreenProps> = ({
  db,
  activeMember,
  aiCareFocusSummary,
  onUpdateMember,
  onAddConditions,
  onUpdateConditionStatus,
  onConfirmAiCondition,
  onDeleteCondition,
  onAddDiaryEntry,
}) => {
  const [editingPassport, setEditingPassport] = useState(false);
  const [passportDraft, setPassportDraft] = useState({
    name: activeMember.name || '',
    birth_year: activeMember.birth_year ? String(activeMember.birth_year) : '',
    sex: (activeMember.sex || '') as ProfileSex,
    blood_type: activeMember.blood_type || '',
    height_cm: activeMember.height_cm ? String(activeMember.height_cm) : '',
    weight_kg: activeMember.weight_kg ? String(activeMember.weight_kg) : '',
    allergies: activeMember.allergies || '',
    lifestyle_notes: activeMember.lifestyle_notes || '',
  });

  React.useEffect(() => {
    setPassportDraft({
      name: activeMember.name || '',
      birth_year: activeMember.birth_year ? String(activeMember.birth_year) : '',
      sex: (activeMember.sex || '') as ProfileSex,
      blood_type: activeMember.blood_type || '',
      height_cm: activeMember.height_cm ? String(activeMember.height_cm) : '',
      weight_kg: activeMember.weight_kg ? String(activeMember.weight_kg) : '',
      allergies: activeMember.allergies || '',
      lifestyle_notes: activeMember.lifestyle_notes || '',
    });
  }, [activeMember]);

  // Direct voice dictation inside «Особенности здоровья»
  const [listening, setListening] = useState(false);
  const [extractingVoice, setExtractingVoice] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Manual condition form
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualIcd, setManualIcd] = useState('');
  const [manualStatus, setManualStatus] = useState<ConditionStatus>('chronic');
  const [manualNotes, setManualNotes] = useState('');

  const [statusFilter, setStatusFilter] = useState<'all' | ConditionStatus>('all');
  const [showReport, setShowReport] = useState(false);

  const speechOk = isSpeechRecognitionSupported();

  const memberConditions = useMemo(
    () => (db.medical_conditions || []).filter((c) => c.member_id === activeMember.id),
    [db.medical_conditions, activeMember.id],
  );

  const memberDiaryEntries = useMemo(
    () => (db.health_diary || []).filter((d) => !d.member_id || d.member_id === activeMember.id),
    [db.health_diary, activeMember.id],
  );

  const extraDoseAndEventEntries = useMemo(
    () =>
      memberDiaryEntries
        .filter((d) => d.type === 'symptom' && Boolean(d.note?.trim()))
        .sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
        .slice(0, 12),
    [memberDiaryEntries],
  );

  const filteredConditions = useMemo(() => {
    if (statusFilter === 'all') return memberConditions;
    return memberConditions.filter((c) => c.status === statusFilter);
  }, [memberConditions, statusFilter]);

  const handleSavePassport = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMember(activeMember.id, {
      name: passportDraft.name.trim(),
      birth_year: passportDraft.birth_year ? Number(passportDraft.birth_year) : null,
      sex: passportDraft.sex,
      blood_type: passportDraft.blood_type || undefined,
      height_cm: passportDraft.height_cm ? Number(passportDraft.height_cm) : null,
      weight_kg: passportDraft.weight_kg ? Number(passportDraft.weight_kg) : null,
      allergies: passportDraft.allergies.trim(),
      lifestyle_notes: passportDraft.lifestyle_notes.trim(),
    });
    setEditingPassport(false);
    setFeedbackMsg({ kind: 'ok', text: 'Профиль сохранён.' });
  };

  const handleVoiceDictateCondition = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    setFeedbackMsg(null);
    stopVoiceRef.current = startRussianVoiceInput(
      async (transcript) => {
        const cleaned = correctDiagnosisSpeech(transcript).trim();
        if (!cleaned) return;
        setExtractingVoice(true);
        try {
          const { result } = await extractDiagnosesFromInput({
            text: cleaned,
            demoMode: db.settings.demo_mode,
            apiBaseUrl: db.settings.api_base_url,
          });
          const fresh = filterNewDiagnosisCandidates(result.diagnoses, memberConditions);
          const today = toIsoDate(new Date());

          if (fresh.length > 0 || result.allergies.length > 0) {
            onAddConditions(
              activeMember.id,
              fresh.map((c) => ({
                name: c.name,
                icd_code: c.icd_code,
                status: c.status,
                diagnosed_date: today,
                source: 'voice',
                notes: c.notes,
              })),
              result.allergies.length > 0 ? result.allergies : undefined,
            );
            setFeedbackMsg({
              kind: 'ok',
              text: `Добавлено голосом: ${
                fresh.length > 0 ? fresh.map((f) => f.name).join(', ') : 'обновлены аллергии'
              }.`,
            });
          } else {
            // Save the spoken health note directly so dictation is never lost
            const capitalized = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
            onAddConditions(activeMember.id, [
              {
                name: capitalized,
                status: 'active',
                diagnosed_date: today,
                source: 'voice',
              },
            ]);
            setFeedbackMsg({
              kind: 'ok',
              text: `Запись «${capitalized}» добавлена в особенности здоровья.`,
            });
          }
        } finally {
          setExtractingVoice(false);
        }
      },
      () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
      {
        apiBaseUrl: db.settings.api_base_url,
        demoMode: db.settings.demo_mode,
        onError: (msg) => setFeedbackMsg({ kind: 'err', text: msg }),
      },
    );
    if (!stopVoiceRef.current) setListening(false);
  };

  const handleAddManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    onAddConditions(activeMember.id, [
      {
        name: manualName.trim(),
        icd_code: manualIcd.trim().toUpperCase() || undefined,
        status: manualStatus,
        diagnosed_date: toIsoDate(new Date()),
        source: 'manual',
        notes: manualNotes.trim() || undefined,
      },
    ]);
    setManualName('');
    setManualIcd('');
    setManualNotes('');
    setShowManualForm(false);
    setFeedbackMsg({ kind: 'ok', text: 'Запись добавлена в раздел «Здоровье».' });
  };

  const ageYears = activeMember.birth_year
    ? new Date().getFullYear() - activeMember.birth_year
    : null;
  const sexLabel =
    activeMember.sex === 'female'
      ? 'Женский'
      : activeMember.sex === 'male'
        ? 'Мужской'
        : 'Не указан';

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Top Banner */}
      <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Здоровье
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Личный профиль, показатели давления, пульса, кислорода и особенности здоровья
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowReport(true)}
          data-tone="blue"
          className="btn-glow app-btn senior-btn min-h-[46px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <FileDown className="w-5 h-5" />
          <span>Моя сводка</span>
        </button>
      </section>

      {feedbackMsg && (
        <div
          role="status"
          className={`app-card-inner px-4 py-3 text-sm font-semibold flex items-center gap-2 ${
            feedbackMsg.kind === 'err'
              ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-text)]'
              : 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]'
          }`}
        >
          {feedbackMsg.kind === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start min-w-0">
        {/* Left Column: Single Personal Profile */}
        <div className="lg:col-span-4 space-y-5 min-w-0">
          <section
            aria-label="Мой личный профиль"
            className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-5 space-y-4 min-w-0"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 text-[var(--accent-text)]">
                  <UserRound className="w-5 h-5 shrink-0" />
                  <h2 className="font-display font-bold text-lg text-[var(--text-primary)]">
                    Мой профиль
                  </h2>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">Основные данные</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPassport((v) => !v)}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline min-h-[36px] px-2 shrink-0 cursor-pointer"
              >
                {editingPassport ? 'Отмена' : 'Изменить'}
              </button>
            </div>

            {editingPassport ? (
              <form onSubmit={handleSavePassport} className="space-y-3 min-w-0">
                <div>
                  <label htmlFor="mc-name" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Имя (как к вам обращаться)
                  </label>
                  <input
                    id="mc-name"
                    type="text"
                    value={passportDraft.name}
                    onChange={(e) => setPassportDraft({ ...passportDraft, name: e.target.value })}
                    placeholder="Например: Татьяна Васильевна"
                    className="w-full min-w-0 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <label htmlFor="mc-year" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Год рождения
                    </label>
                    <input
                      id="mc-year"
                      type="number"
                      min={1920}
                      max={2025}
                      value={passportDraft.birth_year}
                      onChange={(e) => setPassportDraft({ ...passportDraft, birth_year: e.target.value })}
                      placeholder="1958"
                      className="w-full min-w-0 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="mc-sex" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Пол
                    </label>
                    <select
                      id="mc-sex"
                      value={passportDraft.sex}
                      onChange={(e) =>
                        setPassportDraft({ ...passportDraft, sex: e.target.value as ProfileSex })
                      }
                      className="w-full min-w-0 min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                    >
                      <option value="">Не указан</option>
                      <option value="female">Женский</option>
                      <option value="male">Мужской</option>
                    </select>
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="mc-height" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Рост (см)
                    </label>
                    <input
                      id="mc-height"
                      type="number"
                      value={passportDraft.height_cm}
                      onChange={(e) => setPassportDraft({ ...passportDraft, height_cm: e.target.value })}
                      className="w-full min-w-0 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="mc-weight" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Вес (кг)
                    </label>
                    <input
                      id="mc-weight"
                      type="number"
                      value={passportDraft.weight_kg}
                      onChange={(e) => setPassportDraft({ ...passportDraft, weight_kg: e.target.value })}
                      className="w-full min-w-0 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="mc-blood" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Группа крови (необязательно)
                  </label>
                  <select
                    id="mc-blood"
                    value={passportDraft.blood_type}
                    onChange={(e) => setPassportDraft({ ...passportDraft, blood_type: e.target.value })}
                    className="w-full min-w-0 min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="">Не указана</option>
                    {BLOOD_TYPES.filter(Boolean).map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="mc-allergy" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Аллергии и непереносимость
                  </label>
                  <input
                    id="mc-allergy"
                    type="text"
                    value={passportDraft.allergies}
                    onChange={(e) => setPassportDraft({ ...passportDraft, allergies: e.target.value })}
                    placeholder="Например: пенициллин, мёд, цитрусовые"
                    className="w-full min-w-0 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor="mc-lifestyle" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Привычки и образ жизни
                  </label>
                  <textarea
                    id="mc-lifestyle"
                    rows={2}
                    value={passportDraft.lifestyle_notes}
                    onChange={(e) =>
                      setPassportDraft({ ...passportDraft, lifestyle_notes: e.target.value })
                    }
                    placeholder="Например: пью кофе по утрам, гуляю 30 минут"
                    className="w-full min-w-0 p-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  className="app-btn w-full min-h-[44px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold text-sm cursor-pointer"
                >
                  Сохранить профиль
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-sm min-w-0">
                <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5">
                  <p className="text-xs text-[var(--text-secondary)]">Имя</p>
                  <p className="font-display font-bold text-base text-[var(--text-primary)] mt-0.5 break-words">
                    {activeMember.name || 'Не указано'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 min-w-0">
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Год рождения</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5 truncate">
                      {activeMember.birth_year ? `${activeMember.birth_year}` : '—'}
                      {ageYears ? (
                        <span className="text-xs font-normal text-[var(--text-secondary)]">
                          {' '}
                          ({ageYears})
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Пол</p>
                    <p className="font-bold text-base text-[var(--text-primary)] mt-0.5 truncate">
                      {sexLabel}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Рост и вес</p>
                    <p className="font-mono-num font-bold text-sm sm:text-base text-[var(--text-primary)] mt-0.5 truncate">
                      {activeMember.height_cm || activeMember.weight_kg
                        ? `${activeMember.height_cm ? `${activeMember.height_cm}` : '—'} / ${activeMember.weight_kg ? `${activeMember.weight_kg} кг` : '—'}`
                        : '—'}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3 min-w-0">
                    <p className="text-xs text-[var(--text-secondary)]">Группа крови</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5 truncate">
                      {activeMember.blood_type || '—'}
                    </p>
                  </div>
                </div>

                <div className="app-card-inner bg-[var(--danger-soft)] border-[var(--danger-border)] p-3.5">
                  <p className="text-xs font-bold text-[var(--danger-text)] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Аллергии и непереносимость</span>
                  </p>
                  <p className="text-[var(--text-primary)] font-medium mt-1 break-words">
                    {activeMember.allergies || 'Не указаны'}
                  </p>
                </div>

                <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Привычки и образ жизни
                  </p>
                  <p className="text-[var(--text-primary)] mt-1 leading-snug break-words">
                    {activeMember.lifestyle_notes || 'Не заполнено'}
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Vitals Tracker (BP, Pulse, SpO2 + Line Chart + BLE) + Features of Health with Voice */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          <VitalsTrackerSection
            entries={memberDiaryEntries}
            seniorMode={db.settings.senior_mode}
            apiBaseUrl={db.settings.api_base_url}
            onAddEntry={onAddDiaryEntry}
          />

          {extraDoseAndEventEntries.length > 0 && (
            <section
              data-testid="health-events-log"
              aria-label="События и дополнительные приёмы"
              className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-5 space-y-3 min-w-0"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[var(--warn-text)] shrink-0" />
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
                    События и дополнительные приёмы ({extraDoseAndEventEntries.length})
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Зафиксированные внеплановые и повторные приёмы лекарств, а также заметки о самочувствии
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {extraDoseAndEventEntries.map((ev) => {
                  const isExtraDose = /дополнительн|повторн/i.test(ev.note || '');
                  return (
                    <div
                      key={ev.id}
                      className={`app-card-inner px-3.5 py-2.5 flex items-start justify-between gap-3 ${
                        isExtraDose
                          ? 'bg-[var(--warn-soft)] border-[var(--warn-border)]'
                          : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold leading-snug break-words ${
                            isExtraDose ? 'text-[var(--warn-text)]' : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {ev.note}
                        </p>
                        <p className="text-[11px] font-mono-num text-[var(--text-secondary)] mt-0.5">
                          {new Date(ev.recorded_at).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Structured Health Features with direct Voice Dictation (auto-synced in real time, NO manual Refresh button) */}
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-6 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Особенности здоровья и наблюдения ({memberConditions.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Обновляются автоматически при изменении курсов и рецептов; можно добавить голосом или вручную
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {speechOk && (
                  <button
                    type="button"
                    disabled={extractingVoice}
                    onClick={handleVoiceDictateCondition}
                    aria-label="Надиктовать особенность здоровья голосом"
                    data-tone={listening ? 'rose' : 'violet'}
                    className={`btn-glow app-btn min-h-[42px] px-3.5 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
                      listening
                        ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)]'
                    }`}
                  >
                    {extractingVoice ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : listening ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    <span>
                      {extractingVoice
                        ? 'Сохраняю...'
                        : listening
                          ? 'Слушаю... (нажмите стоп)'
                          : 'Надиктовать голосом'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowManualForm((v) => !v)}
                  className="app-btn min-h-[42px] px-3.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Добавить вручную</span>
                </button>
              </div>
            </div>

            {aiCareFocusSummary && (
              <div className="app-card-inner bg-[var(--accent-soft)] border-[var(--accent-border)] px-3.5 py-2.5 flex items-start gap-2 text-xs sm:text-sm text-[var(--accent-text)]">
                <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiCareFocusSummary}</span>
              </div>
            )}

            {showManualForm && (
              <form
                onSubmit={handleAddManualSubmit}
                className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--accent)] p-4 space-y-3 min-w-0"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="min-w-0">
                    <label htmlFor="man-diag-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Особенность здоровья или диагноз *
                    </label>
                    <input
                      id="man-diag-name"
                      type="text"
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Например: Артериальная гипертензия"
                      className="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <label htmlFor="man-diag-icd" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        МКБ-10 (опц.)
                      </label>
                      <input
                        id="man-diag-icd"
                        type="text"
                        value={manualIcd}
                        onChange={(e) => setManualIcd(e.target.value)}
                        placeholder="I10"
                        className="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                      />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="man-diag-status" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Статус
                      </label>
                      <select
                        id="man-diag-status"
                        value={manualStatus}
                        onChange={(e) => setManualStatus(e.target.value as ConditionStatus)}
                        className="w-full min-w-0 min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                      >
                        {(Object.keys(CONDITION_STATUS_LABELS) as ConditionStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {CONDITION_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2 min-w-0">
                    <label htmlFor="man-diag-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Заметка / рекомендации
                    </label>
                    <input
                      id="man-diag-notes"
                      type="text"
                      value={manualNotes}
                      onChange={(e) => setManualNotes(e.target.value)}
                      placeholder="Целевое давление, ограничения..."
                      className="w-full min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="app-btn min-h-[42px] px-4 bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="app-btn min-h-[42px] px-5 bg-[var(--accent)] text-[var(--accent-btn-text)] text-sm font-semibold"
                  >
                    Сохранить
                  </button>
                </div>
              </form>
            )}

            {/* Status filter bar */}
            <div className="flex flex-wrap gap-1.5 sm:gap-2" role="tablist" aria-label="Фильтр особенностей здоровья">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'chronic', label: 'Хронические' },
                  { id: 'active', label: 'В лечении' },
                  { id: 'remission', label: 'Ремиссия' },
                  { id: 'past', label: 'Перенесено' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  className={`app-btn min-h-[38px] px-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-[var(--accent)] text-[var(--accent-btn-text)]'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border border-[var(--border-soft)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredConditions.length === 0 ? (
              <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-6 text-center text-sm text-[var(--text-secondary)]">
                Записей в этой категории пока нет. Нажмите «Надиктовать голосом» или «Добавить вручную».
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredConditions.map((cond, idx) => (
                  <article
                    key={cond.id}
                    data-slot={idx % 6}
                    className="app-med-card p-4 sm:p-5 space-y-2.5 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)] break-words">
                            {cond.name}
                          </h3>
                          {cond.icd_code && (
                            <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">
                              МКБ-10: {cond.icd_code}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{SOURCE_LABELS[cond.source]}</span>
                          {cond.inferred_from && (
                            <span className="font-semibold text-[var(--accent-text)]">
                              · по курсу: {cond.inferred_from}
                            </span>
                          )}
                          {cond.doctor_info ? <span>· {cond.doctor_info}</span> : null}
                          {cond.diagnosed_date ? <span>· {cond.diagnosed_date}</span> : null}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteCondition(cond.id)}
                        aria-label={`Удалить запись ${cond.name}`}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-soft)] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {cond.notes && (
                      <p className="text-sm text-[var(--text-primary)] leading-snug break-words">{cond.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">Статус:</span>
                        <select
                          aria-label={`Статус ${cond.name}`}
                          value={cond.status}
                          onChange={(e) =>
                            onUpdateConditionStatus(cond.id, e.target.value as ConditionStatus)
                          }
                          className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {(Object.keys(CONDITION_STATUS_LABELS) as ConditionStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {CONDITION_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {cond.ai_inferred && onConfirmAiCondition && (
                        <button
                          type="button"
                          onClick={() => {
                            onConfirmAiCondition(cond.id);
                            setFeedbackMsg({ kind: 'ok', text: `Запись «${cond.name}» подтверждена.` });
                          }}
                          data-tone="emerald"
                          className="btn-glow min-h-[36px] px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Подтвердить</span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {showReport && (
        <DoctorReportModal
          db={db}
          member={activeMember}
          periodDays={30}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
};
