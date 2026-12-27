import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ClipboardPlus,
  FileDown,
  HeartPulse,
  Loader2,
  Lock,
  Mic,
  MicOff,
  PhoneCall,
  Plus,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  ConditionSource,
  ConditionStatus,
  DiagnosisExtractionResult,
  ExtractedDiagnosisCandidate,
  FamilyMember,
  MedicalCondition,
  MemberAccessLevel,
} from '../types/models';
import {
  ACCESS_LEVEL_LABELS,
  cleanTelHref,
  FamilySwitcher,
} from '../components/FamilySwitcher';
import { DoctorReportModal } from '../components/DoctorReportModal';
import { compressPhotoDataUrl } from '../data/localDb';
import { extractDiagnosesFromInput } from '../services/aiClient';
import {
  filterNewDiagnosisCandidates,
  suggestDiagnosesFromMemberHistory,
} from '../utils/diagnosisExtractor';
import { toIsoDate } from '../utils/scheduleEngine';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

interface MedicalCardScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  onSelectMember: (memberId: string) => void;
  onOpenFamilyManager: () => void;
  onUpdateMember: (memberId: string, patch: Partial<FamilyMember>) => void;
  onAddConditions: (
    memberId: string,
    conditions: Array<Omit<MedicalCondition, 'id' | 'member_id' | 'created_at'>>,
    newAllergies?: string[],
  ) => void;
  onUpdateConditionStatus: (conditionId: string, status: ConditionStatus) => void;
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
};

export const MedicalCardScreen: React.FC<MedicalCardScreenProps> = ({
  db,
  activeMember,
  onSelectMember,
  onOpenFamilyManager,
  onUpdateMember,
  onAddConditions,
  onUpdateConditionStatus,
  onDeleteCondition,
}) => {
  const [editingPassport, setEditingPassport] = useState(false);
  const [passportDraft, setPassportDraft] = useState({
    birth_year: activeMember.birth_year ? String(activeMember.birth_year) : '',
    blood_type: activeMember.blood_type || '',
    height_cm: activeMember.height_cm ? String(activeMember.height_cm) : '',
    weight_kg: activeMember.weight_kg ? String(activeMember.weight_kg) : '',
    allergies: activeMember.allergies || '',
  });

  // Sync passport draft when switching member
  React.useEffect(() => {
    setPassportDraft({
      birth_year: activeMember.birth_year ? String(activeMember.birth_year) : '',
      blood_type: activeMember.blood_type || '',
      height_cm: activeMember.height_cm ? String(activeMember.height_cm) : '',
      weight_kg: activeMember.weight_kg ? String(activeMember.weight_kg) : '',
      allergies: activeMember.allergies || '',
    });
    setEditingPassport(false);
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

    return suggestDiagnosesFromMemberHistory({
      existingConditions: memberConditions,
      chronicText: activeMember.chronic_conditions,
      prescriptions: memberRx,
      diaryEntries: memberDiary,
      activeMedications: activeMeds,
    });
  }, [
    db.prescriptions,
    db.health_diary,
    db.courses,
    db.medications,
    activeMember.id,
    activeMember.chronic_conditions,
    memberConditions,
  ]);

  const handleSavePassport = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMember(activeMember.id, {
      birth_year: passportDraft.birth_year ? Number(passportDraft.birth_year) : null,
      blood_type: passportDraft.blood_type || undefined,
      height_cm: passportDraft.height_cm ? Number(passportDraft.height_cm) : null,
      weight_kg: passportDraft.weight_kg ? Number(passportDraft.weight_kg) : null,
      allergies: passportDraft.allergies.trim(),
    });
    setEditingPassport(false);
    setFeedbackMsg('Данные медкарты обновлены.');
  };

  const handleVoiceDictate = () => {
    if (listening) return;
    setListening(true);
    setFeedbackMsg(null);
    const stop = startRussianVoiceInput(
      (transcript) => {
        setDictationText((prev) => (prev ? `${prev}. ${transcript}` : transcript));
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
      `В медкарту «${activeMember.name}» добавлено записей: ${chosen.length}${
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
    setFeedbackMsg('Диагноз добавлен в медицинскую карту.');
  };

  const canViewMedicalCard =
    activeMember.relation === 'self' || activeMember.their_access_granted_to_me === 'full_card';
  const selfMember = db.family_members.find((m) => m.relation === 'self') || db.family_members[0];
  const emergencyPhone = db.settings.care.emergency_phone || '103';

  if (!canViewMedicalCard) {
    const theirAccess = activeMember.their_access_granted_to_me || 'none';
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
          aria-label="Доступ к медицинской карте ограничен"
          className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-6 sm:p-8 max-w-2xl mx-auto space-y-6"
        >
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn-text)] flex items-center justify-center shrink-0">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                Медкарта «{activeMember.name}» скрыта
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-secondary)]">
                {theirAccess === 'schedule'
                  ? 'Этот член семьи открыл для вас только свой график приёма лекарств. Просмотр медицинской карты и диагнозов ограничен настройками приватности.'
                  : 'Этот член семьи пока не открыл вам доступ к своим медицинским данным и графику приёма.'}
              </p>
            </div>
          </div>

          <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <UserCheck className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Ваш доступ для {activeMember.name}</span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Выберите, какие ваши данные может просматривать {activeMember.name}:
            </p>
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
                Вернуться к моей медкарте
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FamilySwitcher
        members={db.family_members}
        activeMemberId={activeMember.id}
        emergencyPhone={emergencyPhone}
        onSelectMember={onSelectMember}
        onOpenFamilyManager={onOpenFamilyManager}
      />

      {/* Top Banner */}
      <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Медицинская карточка · {activeMember.name}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Личная карточка в приложении: болезни, аллергии и базовые параметры — всегда под рукой.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowReport(true)}
          className="app-btn senior-btn min-h-[48px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <FileDown className="w-5 h-5" />
          <span>PDF-выписка врачу</span>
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
        {/* Left Column: Patient Health Passport + Auto-import Suggestions */}
        <div className="lg:col-span-4 space-y-5">
          <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[var(--accent-text)]">
                <HeartPulse className="w-5 h-5" />
                <h2 className="font-display font-bold text-lg text-[var(--text-primary)]">
                  Паспорт здоровья
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingPassport((v) => !v)}
                className="text-xs font-semibold text-[var(--accent-text)] hover:underline min-h-[36px] px-2"
              >
                {editingPassport ? 'Отмена' : 'Изменить'}
              </button>
            </div>

            {editingPassport ? (
              <form onSubmit={handleSavePassport} className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="mc-year" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Год рождения
                    </label>
                    <input
                      id="mc-year"
                      type="number"
                      value={passportDraft.birth_year}
                      onChange={(e) => setPassportDraft({ ...passportDraft, birth_year: e.target.value })}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="mc-blood" className="block text-xs text-[var(--text-secondary)] mb-1">
                      Группа крови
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
                  <label htmlFor="mc-allergy" className="block text-xs text-[var(--text-secondary)] mb-1">
                    Аллергии и непереносимость
                  </label>
                  <input
                    id="mc-allergy"
                    type="text"
                    value={passportDraft.allergies}
                    onChange={(e) => setPassportDraft({ ...passportDraft, allergies: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  className="app-btn w-full min-h-[44px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold text-sm"
                >
                  Сохранить данные
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Группа крови</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.blood_type || 'Не указана'}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Год рождения</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.birth_year || '—'}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Рост</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.height_cm ? `${activeMember.height_cm} см` : '—'}
                    </p>
                  </div>
                  <div className="app-card-inner bg-[var(--bg-surface-muted)] border-[var(--border-soft)] p-3">
                    <p className="text-xs text-[var(--text-secondary)]">Вес</p>
                    <p className="font-mono-num font-bold text-base text-[var(--text-primary)] mt-0.5">
                      {activeMember.weight_kg ? `${activeMember.weight_kg} кг` : '—'}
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
                <span>Перенести в медкарту</span>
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
                    className={`app-btn senior-btn min-h-[46px] px-4 font-semibold text-sm inline-flex items-center gap-2 border transition-colors ${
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
                  className="app-btn senior-btn min-h-[46px] px-5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-btn-text)] font-semibold text-sm inline-flex items-center gap-2"
                >
                  {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stethoscope className="w-4 h-4" />}
                  <span>Распознать диагнозы</span>
                </button>

                <label className="app-btn senior-btn min-h-[46px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer">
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
                  className="app-btn min-h-[46px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2"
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
                    <span>Добавить в медкарту</span>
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
                  Диагнозы и заболевания ({memberConditions.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Каждый диагноз выделен отдельным блоком и автоматически включается в PDF-отчёт врачу и подсказки помощника.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowManualForm((v) => !v)}
                className="app-btn min-h-[42px] px-4 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Добавить вручную</span>
              </button>
            </div>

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
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {SOURCE_LABELS[cond.source]}
                          {cond.doctor_info ? ` · ${cond.doctor_info}` : ''}
                          {cond.diagnosed_date ? ` · ${cond.diagnosed_date}` : ''}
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
