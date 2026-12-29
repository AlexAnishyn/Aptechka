import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Clock,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  Course,
  MealRelation,
  Medication,
  MedicationLookupResult,
  PillFormType,
} from '../types/models';
import { lookupMedicationByName } from '../services/aiClient';
import {
  FORM_MEASURE_PRESETS,
  formatDoseTextForForm,
  getDefaultAvailableFormsFor,
  lookupMedicationOffline,
  normalizeAvailableForms,
  parseScheduleVoiceInput,
} from '../utils/medicationLookup';
import { MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';
import { DesignerTimePicker } from './DesignerTimePicker';
import { PillAvatar } from './PillAvatar';

interface QuickAddScheduleModalProps {
  existingMedications: Medication[];
  activeMemberId: string;
  apiBaseUrl?: string;
  onSave: (payload: {
    newMedication?: Omit<Medication, 'id' | 'created_at'>;
    existingMedicationId?: string;
    course: Omit<Course, 'id' | 'medication_id'>;
  }) => void;
  onClose: () => void;
}

const FORM_CHOICES: PillFormType[] = [
  'tablet_round',
  'tablet_oval',
  'capsule',
  'drops',
  'syrup',
  'spray',
  'sachet',
  'effervescent',
  'ointment',
  'inhaler',
  'infusion',
  'herbs',
];

const MEAL_CHOICES: MealRelation[] = ['before_meal', 'with_meal', 'after_meal', 'anytime'];

export const QuickAddScheduleModal: React.FC<QuickAddScheduleModalProps> = ({
  existingMedications,
  activeMemberId,
  apiBaseUrl,
  onSave,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [lookingUp, setLookingUp] = useState(false);
  const [aiResult, setAiResult] = useState<MedicationLookupResult | null>(null);
  const [aiBadgeText, setAiBadgeText] = useState<string | null>(null);

  const [formType, setFormType] = useState<PillFormType>('tablet_round');
  const [availableForms, setAvailableForms] = useState<PillFormType[]>([]);
  const [meaningSuggestion, setMeaningSuggestion] = useState<string | null>(null);
  const [dosage, setDosage] = useState('');
  const [dosageOptions, setDosageOptions] = useState<string[]>([]);
  const [doseAmount, setDoseAmount] = useState<number>(1);
  const [unit, setUnit] = useState<string>('табл.');
  const [mealRelation, setMealRelation] = useState<MealRelation>('after_meal');
  const [times, setTimes] = useState<string[]>(['09:00']);
  const [durationDays, setDurationDays] = useState<string>('');
  const [isCritical, setIsCritical] = useState<boolean>(true);
  const [colorPrimary, setColorPrimary] = useState<string>('#FFFFFF');
  const [tipNote, setTipNote] = useState<string>('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const speechOk = isSpeechRecognitionSupported();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pharmacyMeds = useMemo(
    () => existingMedications.filter((m) => m.in_pharmacy !== false),
    [existingMedications],
  );

  // Check if typed name already exists in pharmacy (case-insensitive)
  const matchedExistingMed = useMemo(() => {
    if (selectedExistingId) {
      return existingMedications.find((m) => m.id === selectedExistingId) || null;
    }
    const clean = nameInput.trim().toLowerCase();
    if (!clean) return null;
    return existingMedications.find((m) => m.name.trim().toLowerCase() === clean) || null;
  }, [selectedExistingId, nameInput, existingMedications]);

  const applyLookupResult = (res: MedicationLookupResult) => {
    setAiResult(res);
    setFormType(res.form_type);
    setAvailableForms(normalizeAvailableForms(res.form_type, res.available_forms, res.category));
    setMeaningSuggestion(
      res.matched_by_meaning && res.name.toLowerCase() !== nameInput.trim().toLowerCase()
        ? res.name
        : null,
    );
    setDosage(res.dosage);
    setDosageOptions(res.dosage_options);
    setDoseAmount(res.default_dose_amount);
    setUnit(res.unit);
    setMealRelation(res.meal_relation);
    setColorPrimary(res.suggested_color || '#FFFFFF');
    setTipNote(res.simple_guide.with_food || '');
    setAiBadgeText(
      `Подобрано: ${FORM_MEASURE_PRESETS[res.form_type]?.label || res.form_type}, ${res.dosage}`,
    );
  };

  // Debounced auto-lookup when user types a new medicine name
  useEffect(() => {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed.length < 2 || matchedExistingMed) {
      return;
    }
    // Instant local pre-fill so fields adapt immediately while AI finishes
    const instant = lookupMedicationOffline(trimmed);
    setFormType(instant.form_type);
    setAvailableForms(normalizeAvailableForms(instant.form_type, instant.available_forms, instant.category));
    setUnit(instant.unit);
    setDoseAmount(instant.default_dose_amount);
    if (instant.dosage_options.length > 0) {
      setDosageOptions(instant.dosage_options);
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLookingUp(true);
      try {
        const res = await lookupMedicationByName(trimmed, apiBaseUrl);
        if (!cancelled) {
          applyLookupResult(res);
        }
      } finally {
        if (!cancelled) setLookingUp(false);
      }
    }, 550);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [nameInput, matchedExistingMed, apiBaseUrl]);

  const handlePickExisting = (med: Medication) => {
    setSelectedExistingId(med.id);
    setNameInput(med.name);
    setFormType(med.form_type);
    setAvailableForms(getDefaultAvailableFormsFor(med.form_type, med.category || 'medication'));
    setMeaningSuggestion(null);
    setDosage(med.dosage);
    setDosageOptions(med.dosage ? [med.dosage] : []);
    setUnit(med.unit || FORM_MEASURE_PRESETS[med.form_type]?.unit || 'табл.');
    setDoseAmount(FORM_MEASURE_PRESETS[med.form_type]?.defaultAmount || 1);
    setColorPrimary(med.color_primary || '#FFFFFF');
    setTipNote(med.simple_guide?.with_food || '');
    setAiBadgeText(`Выбрано из вашей Аптечки (${med.dosage}) · остаток ${med.quantity_current} ${med.unit}`);
    setErrorText(null);
  };

  const handleFormChange = (nextForm: PillFormType) => {
    setFormType(nextForm);
    const preset = FORM_MEASURE_PRESETS[nextForm];
    setUnit(preset.unit);
    setDoseAmount(preset.defaultAmount);
  };

  const preset = FORM_MEASURE_PRESETS[formType] || FORM_MEASURE_PRESETS.tablet_round;
  const formattedDosePreview = formatDoseTextForForm(doseAmount, formType, dosage);

  const handleStepDose = (dir: -1 | 1) => {
    const next = Math.max(preset.min, Number((doseAmount + dir * preset.step).toFixed(2)));
    setDoseAmount(next);
  };

  const handleUpdateTime = (idx: number, val: string) => {
    setTimes((prev) => prev.map((t, i) => (i === idx ? val : t)));
  };

  const handleAddTime = () => {
    const defaults = ['09:00', '14:00', '20:00', '22:00'];
    const next = defaults.find((d) => !times.includes(d)) || '13:00';
    setTimes((prev) => [...prev, next]);
  };

  const handleRemoveTime = (idx: number) => {
    setTimes((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleVoiceFill = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    setErrorText(null);
    setListening(true);
    stopVoiceRef.current = startRussianVoiceInput(
      (spoken) => {
        const parsed = parseScheduleVoiceInput(spoken);
        setNameInput(parsed.name);
        setSelectedExistingId('');
        if (parsed.dosage) setDosage(parsed.dosage);
        if (parsed.times.length > 0) setTimes(parsed.times);
        if (parsed.mealRelation) setMealRelation(parsed.mealRelation);
        const instant = lookupMedicationOffline(parsed.name);
        setAiResult(instant);
        setFormType(instant.form_type);
        setAvailableForms(
          normalizeAvailableForms(instant.form_type, instant.available_forms, instant.category),
        );
        setUnit(instant.unit);
        setDoseAmount(instant.default_dose_amount);
        if (!parsed.dosage) setDosage(instant.dosage);
        setDosageOptions(instant.dosage_options);
        setAiBadgeText(`Заполнено голосом: «${spoken}»`);
      },
      () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
      {
        extraVocab: existingMedications.map((m) => m.name),
        apiBaseUrl,
        onError: (msg) => setErrorText(msg),
      },
    );
    if (!stopVoiceRef.current) setListening(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setErrorText('Укажите название лекарства или народного средства.');
      return;
    }

    const validTimes = Array.from(
      new Set(times.map((t) => t.trim()).filter((t) => /^\d{2}:\d{2}$/.test(t))),
    ).sort();

    if (validTimes.length === 0) {
      setErrorText('Добавьте хотя бы одно время приёма.');
      return;
    }

    const today = new Date();
    const startDate = toIsoDate(today);
    const daysNum = Number(durationDays);
    let endDate: string | undefined;
    if (Number.isFinite(daysNum) && daysNum > 0) {
      const end = new Date(today);
      end.setDate(end.getDate() + Math.round(daysNum) - 1);
      endDate = toIsoDate(end);
    }

    const coursePayload: Omit<Course, 'id' | 'medication_id'> = {
      member_id: activeMemberId,
      dose_amount: doseAmount,
      dose_text: formattedDosePreview,
      meal_relation: mealRelation,
      times: validTimes,
      days_of_week: [1, 2, 3, 4, 5, 6, 7],
      start_date: startDate,
      end_date: endDate,
      is_critical: isCritical,
      is_active: true,
    };

    if (matchedExistingMed) {
      onSave({
        existingMedicationId: matchedExistingMed.id,
        course: coursePayload,
      });
      onClose();
      return;
    }

    const resolvedMedName = meaningSuggestion || trimmedName;
    const baseInfo = aiResult || lookupMedicationOffline(trimmedName);
    const expDate = new Date(today);
    expDate.setFullYear(expDate.getFullYear() + 2);

    const newMedication: Omit<Medication, 'id' | 'created_at'> = {
      name: resolvedMedName,
      inn: baseInfo.inn,
      dosage: dosage.trim() || baseInfo.dosage,
      form_type: formType,
      color_primary: colorPrimary,
      has_score_line: formType === 'tablet_round' || formType === 'tablet_oval',
      quantity_current: baseInfo.quantity_in_pack || preset.defaultPackQty,
      quantity_total: baseInfo.quantity_in_pack || preset.defaultPackQty,
      unit: unit.trim() || preset.unit,
      expiry_date: toIsoDate(expDate),
      indications: baseInfo.indications,
      category: baseInfo.category,
      preparation_note: baseInfo.preparation_note,
      in_pharmacy: true,
      simple_guide: {
        ...baseInfo.simple_guide,
        with_food: tipNote.trim() || baseInfo.simple_guide.with_food,
      },
      storage_notes: 'Хранить в сухом, защищённом от света месте',
    };

    onSave({
      newMedication,
      course: coursePayload,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-add-schedule-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 sm:p-6 shadow-xl space-y-4 min-w-0"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-soft)] min-w-0">
          <div className="min-w-0">
            <h2
              id="quick-add-schedule-title"
              className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)] leading-tight"
            >
              Добавить в график приёма
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Введите или продиктуйте — форма, доза и время подберутся автоматически
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть форму добавления в график"
            className="w-10 h-10 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Medication name + Voice Dictation + quick select from existing pharmacy */}
        <div className="space-y-2.5 min-w-0">
          <label
            htmlFor="quick-med-name"
            className="block text-sm font-semibold text-[var(--text-primary)]"
          >
            Название лекарства или средства
          </label>
          <div className="flex items-center gap-2 min-w-0">
            <input
              id="quick-med-name"
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setSelectedExistingId('');
                setErrorText(null);
              }}
              placeholder="Анальгин, Креатин, Магне B6, Чай с мёдом..."
              autoFocus
              className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm sm:text-base font-medium text-[var(--text-primary)]"
            />
            {speechOk && (
              <button
                type="button"
                onClick={handleVoiceFill}
                aria-label="Продиктовать препарат и время приёма"
                title="Продиктовать: например, Анальгин 500 мг в 9 и 21"
                className={`min-h-[46px] px-3 rounded-xl border font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                  listening
                    ? 'bg-[var(--danger)] text-white border-[var(--danger)] animate-pulse'
                    : 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)]'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span className="hidden sm:inline">{listening ? 'Слушаю...' : 'Голосом'}</span>
              </button>
            )}
          </div>

          {pharmacyMeds.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Или выберите из вашей Аптечки:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {pharmacyMeds.slice(0, 8).map((med) => {
                  const picked = matchedExistingMed?.id === med.id;
                  return (
                    <button
                      key={med.id}
                      type="button"
                      onClick={() => handlePickExisting(med)}
                      className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                        picked
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-soft)]'
                      }`}
                    >
                      {picked && <Check className="w-3.5 h-3.5" />}
                      <span>
                        {med.name} ({med.dosage})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(aiBadgeText || lookingUp) && (
            <div className="rounded-xl px-3.5 py-2.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] space-y-2">
              <div className="flex items-center gap-2">
                {lookingUp ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Определяю форму выпуска, дозировки и единицы измерения...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {aiBadgeText}
                      {!matchedExistingMed && nameInput.trim().length >= 2
                        ? ' · Также добавится в «Аптечку»'
                        : ''}
                    </span>
                  </>
                )}
              </div>
              {meaningSuggestion && !lookingUp && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--accent-border)]">
                  <span>По смыслу подобрано: <strong>{meaningSuggestion}</strong></span>
                  <button
                    type="button"
                    onClick={() => {
                      setNameInput(meaningSuggestion);
                      setMeaningSuggestion(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold"
                  >
                    Подставить название
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Form, Dosage & Quantity (all user-editable!) */}
        <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-4">
          <div className="flex items-center gap-3">
            <PillAvatar
              formType={formType}
              colorPrimary={colorPrimary}
              hasScoreLine={formType === 'tablet_round' || formType === 'tablet_oval'}
              size={52}
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Форма и доза на один приём (можно изменить)
              </p>
              <p className="font-display font-bold text-base text-[var(--text-primary)] truncate">
                {formattedDosePreview}
              </p>
            </div>
          </div>

          {availableForms.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Доступные формы выпуска этого средства:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableForms.map((f) => {
                  const active = formType === f;
                  const fPreset = FORM_MEASURE_PRESETS[f];
                  if (!fPreset) return null;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleFormChange(f)}
                      className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1 ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                      <span>{fPreset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="quick-med-form"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Форма выпуска
              </label>
              <select
                id="quick-med-form"
                value={formType}
                onChange={(e) => handleFormChange(e.target.value as PillFormType)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
              >
                {FORM_CHOICES.map((f) => (
                  <option key={f} value={f}>
                    {FORM_MEASURE_PRESETS[f].label} ({FORM_MEASURE_PRESETS[f].unit})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="quick-med-dosage"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Дозировка препарата
              </label>
              <input
                id="quick-med-dosage"
                type="text"
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
                placeholder="Например: 5 мг, 500 мг, 5 мл"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
              />
              {dosageOptions.length > 1 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {dosageOptions.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setDosage(opt)}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                        dosage === opt
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-soft)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label
                htmlFor="quick-dose-amount"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Количество на 1 приём ({unit})
              </label>
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => handleStepDose(-1)}
                  aria-label="Уменьшить дозу"
                  className="w-11 h-11 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  id="quick-dose-amount"
                  type="number"
                  min={0.1}
                  step="any"
                  value={doseAmount}
                  onChange={(e) => setDoseAmount(Math.max(0.1, Number(e.target.value) || 1))}
                  className="flex-1 min-w-0 w-0 min-h-[44px] px-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num font-bold text-center text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => handleStepDose(1)}
                  aria-label="Увеличить дозу"
                  className="w-11 h-11 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-meal-rel"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                Связь с едой
              </label>
              <select
                id="quick-meal-rel"
                value={mealRelation}
                onChange={(e) => setMealRelation(e.target.value as MealRelation)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
              >
                {MEAL_CHOICES.map((m) => (
                  <option key={m} value={m}>
                    {MEAL_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 3. Designer Colorful Multi-Period Time Picker */}
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
              <span>Время приёма</span>
            </span>
            <button
              type="button"
              onClick={handleAddTime}
              className="min-h-[34px] px-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Ещё время</span>
            </button>
          </div>

          <div className="space-y-2.5 min-w-0">
            {times.map((t, idx) => (
              <DesignerTimePicker
                key={idx}
                value={t}
                onChange={(nextVal) => handleUpdateTime(idx, nextVal)}
                canRemove={times.length > 1}
                onRemove={() => handleRemoveTime(idx)}
              />
            ))}
          </div>
        </div>

        {/* 4. Optional duration, helpful tip, and alarm toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="quick-duration"
              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
            >
              Длительность курса в днях (пусто = постоянно)
            </label>
            <input
              id="quick-duration"
              type="number"
              min={1}
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              placeholder="Например: 14"
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
            />
          </div>

          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-[var(--warn-text)] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-primary)]">Будильник и уведомление</p>
                <p className="text-[11px] text-[var(--text-secondary)]">Полноэкранный сигнал в указанное время</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isCritical}
              onChange={(e) => setIsCritical(e.target.checked)}
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>
        </div>

        {tipNote && (
          <div className="rounded-xl p-3 bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-1.5">
            <label
              htmlFor="quick-tip-note"
              className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
            >
              <Lightbulb className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Полезная подсказка под карточкой в расписании</span>
            </label>
            <input
              id="quick-tip-note"
              type="text"
              value={tipNote}
              onChange={(e) => setTipNote(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
            />
          </div>
        )}

        {errorText && (
          <p role="alert" className="text-sm font-semibold text-[var(--danger-text)]">
            {errorText}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            className="min-h-[46px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить в расписание</span>
          </button>
        </div>
      </form>
    </div>
  );
};
