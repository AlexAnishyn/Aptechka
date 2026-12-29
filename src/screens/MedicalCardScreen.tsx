import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPlus,
  FileDown,
  Loader2,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  ConditionSource,
  ConditionStatus,
  DiagnosisExtractionResult,
  ExtractedDiagnosisCandidate,
  FamilyMember,
  MedicalCondition,
  ProfileSex,
} from '../types/models';
import { DoctorReportModal } from '../components/DoctorReportModal';
import { compressPhotoDataUrl } from '../data/localDb';
import { extractDiagnosesFromInput } from '../services/aiClient';
import {
  filterNewDiagnosisCandidates,
  suggestDiagnosesFromMemberHistory,
} from '../utils/diagnosisExtractor';
import { toIsoDate } from '../utils/scheduleEngine';
import { correctDiagnosisSpeech } from '../utils/speechMedicalCorrector';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

interface MedicalCardScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  aiSyncingHealth?: boolean;
  aiCareFocusSummary?: string;
  onUpdateMember: (memberId: string, patch: Partial<FamilyMember>) => void;
  onAddConditions: (
    memberId: string,
    conditions: Array<Omit<MedicalCondition, 'id' | 'member_id' | 'created_at'>>,
    newAllergies?: string[],
  ) => void;
  onUpdateConditionStatus: (conditionId: string, status: ConditionStatus) => void;
  onConfirmAiCondition?: (conditionId: string) => void;
  onRefreshAiHealthProfile?: () => Promise<number>;
  onDeleteCondition: (conditionId: string) => void;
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
  aiSyncingHealth = false,
  aiCareFocusSummary,
  onUpdateMember,
  onAddConditions,
  onUpdateConditionStatus,
  onConfirmAiCondition,
  onRefreshAiHealthProfile,
  onDeleteCondition,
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

  // Sync draft when profile changes externally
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

  // Voice / text / document extraction state
  const [dictationText, setDictationText] = useState('');
  const [listening, setListening] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractionPreview, setExtractionPreview] = useState<{
    result: DiagnosisExtractionResult;
    source: ConditionSource;
    selectedIndices: number[];
    includeAllergies: boolean;
  } | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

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
    () =>
      (db.medical_conditions || []).filter((c) => c.member_id === activeMember.id),
    [db.medical_conditions, activeMember.id],
  );

  const filteredConditions = useMemo(() => {
    if (statusFilter === 'all') return memberConditions;
    return memberConditions.filter((c) => c.status === statusFilter);
  }, [memberConditions, statusFilter]);

  // Automatic suggestions scanned from member's prescriptions, diary & active courses
  const historySuggestions = useMemo(() => {
    const memberRx = db.prescriptions.filter(
      (p) => !p.member_id || p.member_id === activeMember.id,
    );
    const memberDiary = db.health_diary.filter(
      (d) => !d.member_id || d.member_id === activeMember.id,
    );
    const activeMeds = db.courses
      .filter((c) => c.is_active && (!c.member_id || c.member_id === activeMember.id))
      .map((c) => db.medications.find((m) => m.id === c.medication_id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    const rawSuggestions = suggestDiagnosesFromMemberHistory({
      existingConditions: memberConditions,
      chronicText: activeMember.chronic_conditions,
      prescriptions: memberRx,
      diaryEntries: memberDiary,
      activeMedications: activeMeds,
    });
    const dismissedSet = new Set(db.dismissed_ai_condition_keys || []);
    return rawSuggestions.filter((s) => {
      const icd = (s.icd_code || '').trim().toUpperCase().split('.')[0];
      return !(icd && dismissedSet.has(`icd:${icd}`));
    });
  }, [
    db.prescriptions,
    db.health_diary,
    db.courses,
    db.medications,
    db.dismissed_ai_condition_keys,
    activeMember.id,
    activeMember.chronic_conditions,
    memberConditions,
  ]);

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
    setFeedbackMsg('Профиль сохранён.');
  };

  const handleVoiceDictate = () => {
    if (listening) return;
    setListening(true);
    setFeedbackMsg(null);
    const stop = startRussianVoiceInput(
      (transcript) => {
        const cleaned = correctDiagnosisSpeech(transcript);
        const nextCombined = dictationText ? `${dictationText}. ${cleaned}` : cleaned;
        setDictationText(nextCombined);
        if (nextCombined.trim().length >= 3) {
          void runExtraction({ text: nextCombined, source: 'voice' });
        }
      },
      () => setListening(false),
      {
        apiBaseUrl: db.settings.api_base_url,
        demoMode: db.settings.demo_mode,
      },
    );
    if (!stop) setListening(false);
  };

  const runExtraction = async (params: {
    text?: string;
    image?: string;
    source: ConditionSource;
    forceDemoDoc?: boolean;
  }) => {
    setExtracting(true);
    setFeedbackMsg(null);
    try {
      const { result } = await extractDiagnosesFromInput({
        text: params.text,
        image: params.image,
        demoMode: db.settings.demo_mode,
        apiBaseUrl: db.settings.api_base_url,
        forceDemoDoc: params.forceDemoDoc,
      });

      const freshDiagnoses = filterNewDiagnosisCandidates(result.diagnoses, memberConditions);
      const displayDiagnoses = freshDiagnoses.length > 0 ? freshDiagnoses : result.diagnoses;

      if (displayDiagnoses.length === 0 && result.allergies.length === 0) {
        setFeedbackMsg(
          result.summary ||
            'Не удалось выделить диагнозы из текста — попробуйте указать название болезни явно или добавьте вручную.',
        );
        setExtractionPreview(null);
      } else {
        setExtractionPreview({
          result: { ...result, diagnoses: displayDiagnoses },
          source: params.source,
          selectedIndices: displayDiagnoses.map((_, i) => i),
          includeAllergies: result.allergies.length > 0,
        });
      }
    } finally {
      setExtracting(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      const compressed = await compressPhotoDataUrl(reader.result, 1100, 0.75);
      await runExtraction({ image: compressed, source: 'document_photo' });
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmExtracted = () => {
    if (!extractionPreview) return;
    const chosen: ExtractedDiagnosisCandidate[] = extractionPreview.result.diagnoses.filter(
      (_, i) => extractionPreview.selectedIndices.includes(i),
    );
    const today = toIsoDate(new Date());
    onAddConditions(
      activeMember.id,
      chosen.map((c) => ({
        name: c.name,
        icd_code: c.icd_code,
        status: c.status,
        diagnosed_date: extractionPreview.result.date_issued || today,
        doctor_info: extractionPreview.result.doctor_info || undefined,
        source: extractionPreview.source,
        notes: c.notes,
      })),
      extractionPreview.includeAllergies ? extractionPreview.result.allergies : undefined,
    );
    setExtractionPreview(null);
    setDictationText('');
    setFeedbackMsg(
      `В раздел «Здоровье» добавлено записей: ${chosen.length}${
        extractionPreview.includeAllergies && extractionPreview.result.allergies.length > 0
          ? ' (и обновлены аллергии)'
          : ''
      }.`,
    );
  };

  const handleAcceptHistorySuggestions = () => {
    if (historySuggestions.length === 0) return;
    const today = toIsoDate(new Date());
    onAddConditions(
      activeMember.id,
      historySuggestions.map((s) => ({
        name: s.name,
        icd_code: s.icd_code,
        status: s.status,
        diagnosed_date: today,
        source: 'prescription',
        notes: 'Автоматически определено на основе рецептов и курсов лечения',
      })),
    );
    setFeedbackMsg(`Добавлено из рецептов и истории: ${historySuggestions.length}.`);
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
    setFeedbackMsg('Запись добавлена в раздел «Здоровье».');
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
    <div className="space-y-6">
      {/* Top Banner */}
      <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Здоровье и профиль
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Личные данные, аллергии и особенности здоровья
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowReport(true)}
          data-tone="blue"
          className="btn-glow app-btn senior-btn min-h-[48px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <FileDown className="w-5 h-5" />
          <span>Моя сводка</span>
        </button>
      </section>

      {feedbackMsg && (
        <div
          role="status"
          className="app-card-inner bg-[var(--accent-soft)] border-[var(--accent-border)] px-4 py-3 text-sm font-semibold text-[var(--accent-text)] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Single Personal Profile + Auto-import Suggestions */}
        <div className="lg:col-span-4 space-y-5">
          <section
            aria-label="Мой личный профиль"
            className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-[var(--accent-text)]">
                  <UserRound className="w-5 h-5" />
                  <h2 className="font-display font-bold text-lg text-[var(--text-primary)]">
                    Мой профиль
                  </h2>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Основные данные
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPassport((v) => !v)}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline min-h-[36px] px-2 shrink-0"
              >
                {editingPassport ? 'Отмена' : 'Изменить'}
              </button>
            </div>

            {editingPassport ? (
              <form onSubmit={handleSavePassport} className="space-y-3">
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
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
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
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="mc-sex" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Пол
                    </label>
                    <select
                      id="mc-sex"
                      value={passportDraft.sex}
                      onChange={(e) =>
                        setPassportDraft({ ...passportDraft, sex: e.target.value as ProfileSex })
                      }
                      className="w-full min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                    >
                      <option value="">Не указан</option>
                      <option value="female">Женский</option>
                      <option value="male">Мужской</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mc-height" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Рост (см)
                    </label>
                    <input
                      id="mc-height"
                      type="number"
                      value={passportDraft.height_cm}
                      onChange={(e) => setPassportDraft({ ...passportDraft, height_cm: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="mc-weight" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Вес (кг)
                    </label>
                    <input
                      id="mc-weight"
                      type="number"
                      value={passportDraft.weight_kg}
                      onChange={(e) => setPassportDraft({ ...passportDraft, weight_kg: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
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
                    className="w-full min-h-[42px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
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
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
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
                    placeholder="Например: пью кофе по утрам, гуляю 30 минут, стараюсь есть меньше соли"
                    className="w-full p-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  className="app-btn w-full min-h-[44px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold text-sm"
                >
                  Сохранить профиль
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5">
                  <p className="text-xs text-[var(--text-secondary)]">Имя</p>
                  <p className="font-display font-bold text-base text-[var(--text-primary)] mt-0.5">
                    {activeMember.name || 'Не указано'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Год рождения</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.birth_year ? `${activeMember.birth_year}` : '—'}
                      {ageYears ? (
                        <span className="text-xs font-normal text-[var(--text-secondary)]">
                          {' '}
                          ({ageYears} лет)
                        </span>
                      ) : null}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Пол</p>
                    <p className="font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {sexLabel}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Рост и вес</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.height_cm || activeMember.weight_kg
                        ? `${activeMember.height_cm ? `${activeMember.height_cm} см` : '—'} · ${activeMember.weight_kg ? `${activeMember.weight_kg} кг` : '—'}`
                        : '—'}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Группа крови</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.blood_type || 'Не указана'}
                    </p>
                  </div>
                </div>

                <div className="app-card-inner bg-[var(--danger-soft)] border-[var(--danger-border)] p-3.5">
                  <p className="text-xs font-bold text-[var(--danger-text)] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Аллергии и непереносимость</span>
                  </p>
                  <p className="text-[var(--text-primary)] font-medium mt-1">
                    {activeMember.allergies || 'Не указаны'}
                  </p>
                </div>

                <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3.5">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    Привычки и образ жизни
                  </p>
                  <p className="text-[var(--text-primary)] mt-1 leading-snug">
                    {activeMember.lifestyle_notes || 'Не заполнено'}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Auto-detected suggestions from Prescriptions / Courses / Diary */}
          {historySuggestions.length > 0 && (
            <section className="app-card bg-[var(--warn-soft)] border-[var(--warn-border)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-[var(--warn-text)]">
                <Sparkles className="w-5 h-5 shrink-0" />
                <h2 className="font-display font-bold text-base">
                  Найдено в рецептах и курсах ({historySuggestions.length})
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-primary)]">
                Мы проанализировали ваши рецепты, дневник и принимаемые препараты и нашли возможные состояния, которых ещё нет в карточке:
              </p>
              <ul className="space-y-1.5 text-sm text-[var(--text-primary)]">
                {historySuggestions.map((s, idx) => (
                  <li key={idx} className="font-semibold">
                    • {s.name} {s.icd_code ? `(${s.icd_code})` : ''}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={handleAcceptHistorySuggestions}
                className="app-btn w-full min-h-[44px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ClipboardPlus className="w-4 h-4" />
                <span>Перенести в «Здоровье»</span>
              </button>
            </section>
          )}
        </div>

        {/* Right Column: Auto-Fill from Voice / Photo + Structured Diagnoses List */}
        <div className="lg:col-span-8 space-y-5">
          {/* Smart Auto-fill Card (Voice Dictation + Photo of Doctor's Conclusion) */}
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Автозаполнение из речи, текста или выписки врача
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                  Надиктуйте через микрофон, вставьте текст заключения или сфотографируйте справку — диагнозы и аллергии разнесутся автоматически.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <label htmlFor="mc-dictation" className="sr-only">
                Текст или диктовка диагноза от врача
              </label>
              <textarea
                id="mc-dictation"
                rows={3}
                value={dictationText}
                onChange={(e) => setDictationText(e.target.value)}
                placeholder="Например: «Кардиолог поставил ишемическую болезнь сердца и остеохондроз, аллергия на йод» — или нажмите микрофон и продиктуйте голосом..."
                className="w-full p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm sm:text-base text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />

              <div className="flex flex-wrap items-center gap-2.5">
                {speechOk && (
                  <button
                    type="button"
                    onClick={handleVoiceDictate}
                    aria-label="Надиктовать диагноз через микрофон"
                    data-tone={listening ? 'rose' : 'violet'}
                    className={`btn-glow app-btn senior-btn min-h-[46px] px-4 font-semibold text-sm inline-flex items-center gap-2 border transition-all ${
                      listening
                        ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)]'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{listening ? 'Слушаю...' : 'Надиктовать диагноз'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={extracting || !dictationText.trim()}
                  onClick={() => runExtraction({ text: dictationText, source: 'voice' })}
                  data-tone="emerald"
                  className="btn-glow app-btn senior-btn min-h-[46px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-btn-text)] font-semibold text-sm inline-flex items-center gap-2"
                >
                  {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stethoscope className="w-4 h-4" />}
                  <span>Распознать диагнозы</span>
                </button>

                <label
                  data-tone="teal"
                  className="btn-glow app-btn senior-btn min-h-[46px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Фото выписки врача</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoUpload}
                    className="hidden"
                    disabled={extracting}
                  />
                </label>

                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => runExtraction({ source: 'document_photo', forceDemoDoc: true })}
                  data-tone="amber"
                  className="btn-glow app-btn min-h-[46px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2"
                >
                  <Camera className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Демо-выписка кардиолога</span>
                </button>
              </div>
            </div>

            {/* Extraction Preview Confirmation Box */}
            {extractionPreview && (
              <div className="app-card-inner bg-[var(--accent-soft)] border-[var(--accent)] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display font-bold text-base text-[var(--text-primary)]">
                      Проверьте найденные записи перед добавлением
                    </p>
                    {extractionPreview.result.doctor_info && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Источник: {extractionPreview.result.doctor_info}
                        {extractionPreview.result.date_issued
                          ? ` · ${extractionPreview.result.date_issued}`
                          : ''}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExtractionPreview(null)}
                    className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Скрыть
                  </button>
                </div>

                <div className="space-y-2">
                  {extractionPreview.result.diagnoses.map((d, idx) => {
                    const checked = extractionPreview.selectedIndices.includes(idx);
                    return (
                      <label
                        key={idx}
                        className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setExtractionPreview((prev) => {
                              if (!prev) return prev;
                              const next = e.target.checked
                                ? [...prev.selectedIndices, idx]
                                : prev.selectedIndices.filter((i) => i !== idx);
                              return { ...prev, selectedIndices: next };
                            });
                          }}
                          className="w-5 h-5 mt-0.5 accent-[var(--accent)]"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-[var(--text-primary)]">
                            {d.name}{' '}
                            {d.icd_code && (
                              <span className="font-mono-num text-xs text-[var(--accent-text)]">
                                ({d.icd_code})
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {CONDITION_STATUS_LABELS[d.status]}
                            {d.notes ? ` · ${d.notes}` : ''}
                          </p>
                        </div>
                      </label>
                    );
                  })}

                  {extractionPreview.result.allergies.length > 0 && (
                    <label className="flex items-center gap-3 p-3 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger-border)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={extractionPreview.includeAllergies}
                        onChange={(e) =>
                          setExtractionPreview((prev) =>
                            prev ? { ...prev, includeAllergies: e.target.checked } : prev,
                          )
                        }
                        className="w-5 h-5 accent-[var(--danger)]"
                      />
                      <span className="text-sm font-semibold text-[var(--danger-text)]">
                        Добавить выявленные аллергии: {extractionPreview.result.allergies.join(', ')}
                      </span>
                    </label>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setExtractionPreview(null)}
                    className="app-btn min-h-[42px] px-4 bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmExtracted}
                    className="app-btn min-h-[42px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Добавить в «Здоровье»</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Structured Conditions List */}
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Особенности здоровья и наблюдения ({memberConditions.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Учитываются при проверке совместимости препаратов и составлении рекомендаций
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onRefreshAiHealthProfile && (
                  <button
                    type="button"
                    disabled={aiSyncingHealth}
                    onClick={async () => {
                      const added = await onRefreshAiHealthProfile();
                      setFeedbackMsg(
                        added > 0
                          ? `Карта обновлена по активным курсам (добавлено записей: ${added}).`
                          : 'Карта здоровья актуальна по вашим активным курсам.',
                      );
                    }}
                    data-tone="violet"
                    className="btn-glow app-btn min-h-[42px] px-3.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs sm:text-sm font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {aiSyncingHealth ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>{aiSyncingHealth ? 'Обновление...' : 'Обновить по курсам'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowManualForm((v) => !v)}
                  className="app-btn min-h-[42px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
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
                className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--accent)] p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="man-diag-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Название заболевания *
                    </label>
                    <input
                      id="man-diag-name"
                      type="text"
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Например: Артериальная гипертензия II ст."
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="man-diag-icd" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        МКБ-10 (опц.)
                      </label>
                      <input
                        id="man-diag-icd"
                        type="text"
                        value={manualIcd}
                        onChange={(e) => setManualIcd(e.target.value)}
                        placeholder="I10"
                        className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="man-diag-status" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        Статус
                      </label>
                      <select
                        id="man-diag-status"
                        value={manualStatus}
                        onChange={(e) => setManualStatus(e.target.value as ConditionStatus)}
                        className="w-full min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                      >
                        {(Object.keys(CONDITION_STATUS_LABELS) as ConditionStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {CONDITION_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="man-diag-notes" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Заметка / рекомендации
                    </label>
                    <input
                      id="man-diag-notes"
                      type="text"
                      value={manualNotes}
                      onChange={(e) => setManualNotes(e.target.value)}
                      placeholder="Целевое давление, ограничения..."
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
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
                    Сохранить диагноз
                  </button>
                </div>
              </form>
            )}

            {/* Status filter bar */}
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Фильтр диагнозов">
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
                  className={`app-btn min-h-[40px] px-3.5 text-xs sm:text-sm font-semibold transition-colors ${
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
                Записей в этой категории пока нет. Надиктуйте диагноз голосом, загрузите фото выписки или добавьте вручную.
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredConditions.map((cond, idx) => (
                  <article
                    key={cond.id}
                    data-slot={idx % 6}
                    className="app-med-card p-4 sm:p-5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="font-display text-base sm:text-lg font-bold text-[var(--text-primary)]">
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
                        aria-label={`Удалить диагноз ${cond.name}`}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-soft)] shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {cond.notes && (
                      <p className="text-sm text-[var(--text-primary)] leading-snug">{cond.notes}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)]">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-[var(--text-secondary)]">Статус:</span>
                        <select
                          aria-label={`Статус диагноза ${cond.name}`}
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
                            setFeedbackMsg(`Запись «${cond.name}» подтверждена в вашей медкарте.`);
                          }}
                          data-tone="emerald"
                          className="btn-glow min-h-[36px] px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-xs font-semibold inline-flex items-center gap-1.5"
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
