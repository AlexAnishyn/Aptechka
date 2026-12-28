import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  FileText,
  Leaf,
  Loader2,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  Course,
  ExtractedDiagnosisCandidate,
  FamilyMember,
  MealRelation,
  Medication,
  PillFormType,
  PrescribedItemDraft,
  PrescriptionScanResult,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { PrescriptionVerificationModal } from '../components/PrescriptionVerificationModal';
import { DEMO_PRESCRIPTION_IMAGE } from '../data/seedData';
import { NATURAL_REMEDY_PRESETS, type NaturalRemedyPreset } from '../data/naturalRemedies';
import { compressPhotoDataUrl } from '../data/localDb';
import { scanPrescriptionImage } from '../services/aiClient';
import { enhancePrescriptionImage } from '../utils/imageProcessing';
import { evaluateFullScheduleSafety } from '../utils/safetyEngine';
import { getCourseDayProgress, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';

interface RecipesScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  openNewCourseSignal?: number;
  onAddCourse: (course: Omit<Course, 'id'>) => void;
  onAddNaturalRemedyCourse: (payload: {
    medication: Omit<Medication, 'id' | 'created_at'>;
    course: Omit<Course, 'id' | 'medication_id'>;
  }) => void;
  onToggleCourseActive: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onConfirmPrescription: (payload: {
    doctorInfo: string;
    dateIssued: string;
    notes: string;
    imageSrc: string;
    items: PrescribedItemDraft[];
    diagnosesToAdd?: ExtractedDiagnosisCandidate[];
  }) => void;
}

export const RecipesScreen: React.FC<RecipesScreenProps> = ({
  db,
  activeMember,
  openNewCourseSignal = 0,
  onAddCourse,
  onAddNaturalRemedyCourse,
  onToggleCourseActive,
  onDeleteCourse,
  onConfirmPrescription,
}) => {
  const [subTab, setSubTab] = useState<'courses' | 'archive'>('courses');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [verifyDraft, setVerifyDraft] = useState<{
    imageSrc: string;
    result: PrescriptionScanResult;
  } | null>(null);

  const pharmacyMeds = useMemo(
    () => db.medications.filter((m) => m.in_pharmacy !== false),
    [db.medications],
  );

  const [showNewCourse, setShowNewCourse] = useState(openNewCourseSignal > 0);
  const [courseSource, setCourseSource] = useState<'pharmacy' | 'natural'>(
    pharmacyMeds.length > 0 ? 'pharmacy' : 'natural',
  );
  const [selectedMedId, setSelectedMedId] = useState(pharmacyMeds[0]?.id || '');

  useEffect(() => {
    if (openNewCourseSignal > 0) {
      setSubTab('courses');
      setShowNewCourse(true);
      if (pharmacyMeds.length > 0 && !selectedMedId) {
        setSelectedMedId(pharmacyMeds[0].id);
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  }, [openNewCourseSignal, pharmacyMeds, selectedMedId]);
  const [naturalName, setNaturalName] = useState('');
  const [naturalInn, setNaturalInn] = useState('');
  const [naturalForm, setNaturalForm] = useState<PillFormType>('infusion');
  const [naturalColor, setNaturalColor] = useState('#E9A438');
  const [naturalUnit, setNaturalUnit] = useState('чашка');
  const [naturalPrepNote, setNaturalPrepNote] = useState('');
  const [naturalGuide, setNaturalGuide] = useState<Medication['simple_guide'] | null>(null);
  const [trackInPharmacy, setTrackInPharmacy] = useState(false);
  const [doseText, setDoseText] = useState('1 таблетка');
  const [mealRel, setMealRel] = useState<MealRelation>('after_meal');
  const [timesStr, setTimesStr] = useState('09:00, 21:00');
  const [durationDays, setDurationDays] = useState('14');
  const [isCritical, setIsCritical] = useState(false);

  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const applyNaturalCoursePreset = (preset: NaturalRemedyPreset) => {
    setCourseSource('natural');
    setNaturalName(preset.name);
    setNaturalInn(preset.inn);
    setNaturalForm(preset.form_type);
    setNaturalColor(preset.color_primary);
    setNaturalUnit(preset.unit);
    setNaturalPrepNote(preset.preparation_note);
    setNaturalGuide(preset.simple_guide);
    setDoseText(preset.dose_text);
    setMealRel(preset.meal_relation);
    setTimesStr(preset.suggested_times.join(', '));
    setTrackInPharmacy(false);
    setIsCritical(false);
  };

  const memberCourses = useMemo(
    () => db.courses.filter((c) => !c.member_id || c.member_id === activeMember.id),
    [db.courses, activeMember.id],
  );

  const memberPrescriptions = useMemo(
    () => db.prescriptions.filter((p) => !p.member_id || p.member_id === activeMember.id),
    [db.prescriptions, activeMember.id],
  );

  const newCourseSafetyAlerts = useMemo(() => {
    if (!showNewCourse) return [];
    const activeEntries = memberCourses
      .filter((c) => c.is_active)
      .map((c) => {
        const med = db.medications.find((m) => m.id === c.medication_id);
        if (!med) return null;
        return { medication: med, times: c.times, meal_relation: c.meal_relation };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const memberConditions = (db.medical_conditions || []).filter(
      (c) => !c.member_id || c.member_id === activeMember.id,
    );
    const parsedTimes = timesStr
      .split(',')
      .map((t) => t.trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t));

    if (courseSource === 'natural') {
      if (!naturalName.trim()) return [];
      const draftMed = {
        name: naturalName.trim(),
        inn: naturalInn.trim() || naturalName.trim(),
        category: 'natural_remedy' as const,
        preparation_note: naturalPrepNote.trim() || undefined,
      };
      return evaluateFullScheduleSafety({
        entries: [
          ...activeEntries,
          { medication: draftMed, times: parsedTimes.length ? parsedTimes : ['09:30'], meal_relation: mealRel },
        ],
        conditions: memberConditions,
        member: activeMember,
      }).filter((a) => (a.medications ?? []).includes(draftMed.name));
    }

    if (!selectedMedId) return [];
    const targetMed = db.medications.find((m) => m.id === selectedMedId);
    if (!targetMed) return [];
    return evaluateFullScheduleSafety({
      entries: [
        ...activeEntries,
        { medication: targetMed, times: parsedTimes.length ? parsedTimes : ['09:00'], meal_relation: mealRel },
      ],
      conditions: memberConditions,
      member: activeMember,
    });
  }, [
    showNewCourse,
    courseSource,
    selectedMedId,
    naturalName,
    naturalInn,
    naturalPrepNote,
    timesStr,
    mealRel,
    memberCourses,
    db.medications,
    db.medical_conditions,
    activeMember,
  ]);

  const runPrescriptionScan = async (rawImage: string, forceDemo = false) => {
    setScanning(true);
    setScanError(null);
    try {
      const enhanced = forceDemo
        ? rawImage
        : await compressPhotoDataUrl(await enhancePrescriptionImage(rawImage), 1100, 0.75);
      const { result } = await scanPrescriptionImage(
        enhanced,
        db.settings.demo_mode || forceDemo,
        db.settings.api_base_url,
      );
      setVerifyDraft({ imageSrc: enhanced, result });
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Ошибка распознавания рецепта');
    } finally {
      setScanning(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runPrescriptionScan(reader.result, false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateCourse = (e: React.FormEvent) => {
    e.preventDefault();
    const times = timesStr
      .split(',')
      .map((t) => t.trim())
      .filter((t) => /^\d{2}:\d{2}$/.test(t));
    const days = Number(durationDays);
    let endDate: string | undefined;
    if (!Number.isNaN(days) && days > 0) {
      const dt = new Date();
      dt.setDate(dt.getDate() + days - 1);
      endDate = toIsoDate(dt);
    }

    if (courseSource === 'natural') {
      const cleanName = naturalName.trim();
      if (!cleanName) return;
      const cleanDose = doseText.trim() || `1 ${naturalUnit}`;
      onAddNaturalRemedyCourse({
        medication: {
          name: cleanName,
          inn: naturalInn.trim() || cleanName,
          dosage: cleanDose,
          form_type: naturalForm,
          color_primary: naturalColor,
          has_score_line: false,
          quantity_current: 30,
          quantity_total: 30,
          unit: naturalUnit || 'порц.',
          expiry_date: '2027-12-31',
          category: 'natural_remedy',
          in_pharmacy: trackInPharmacy,
          preparation_note: naturalPrepNote.trim() || undefined,
          indications: 'Народное средство / напиток в расписании',
          simple_guide: naturalGuide || {
            purpose: `Народное средство «${cleanName}» (${cleanDose}).`,
            with_food: naturalPrepNote.trim() || MEAL_LABELS[mealRel],
            avoid: 'Соблюдайте перерыв 1,5–2 часа при сочетании с лекарствами, если это травы или семена.',
            see_doctor: 'При аллергии или ухудшении самочувствия.',
          },
        },
        course: {
          member_id: activeMember.id,
          dose_amount: 1,
          dose_text: cleanDose,
          meal_relation: mealRel,
          times: times.length > 0 ? times : ['08:00'],
          days_of_week: [1, 2, 3, 4, 5, 6, 7],
          start_date: todayStr,
          end_date: endDate,
          is_critical: isCritical,
          is_active: true,
        },
      });
      setNaturalName('');
      setNaturalInn('');
      setNaturalPrepNote('');
      setNaturalGuide(null);
      setShowNewCourse(false);
      return;
    }

    const medId = selectedMedId || db.medications[0]?.id;
    if (!medId) return;
    onAddCourse({
      member_id: activeMember.id,
      medication_id: medId,
      dose_amount: 1,
      dose_text: doseText.trim() || '1 приём',
      meal_relation: mealRel,
      times: times.length > 0 ? times : ['09:00'],
      days_of_week: [1, 2, 3, 4, 5, 6, 7],
      start_date: todayStr,
      end_date: endDate,
      is_critical: isCritical,
      is_active: true,
    });
    setShowNewCourse(false);
  };

  return (
    <div className="space-y-6">
      {/* Top action banner */}
      <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
              Курсы и привычки
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Настройте график лекарств и народных средств или сфотографируйте назначение врача — помощник проверит совместимость и при желании добавит записи в раздел «Здоровье».
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <label
              data-tone="blue"
              className="btn-glow senior-btn app-btn min-h-[48px] px-4 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {scanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
              <span>{scanning ? 'Читаем рецепт...' : 'Сфотографировать рецепт'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileUpload}
                className="hidden"
                disabled={scanning}
              />
            </label>
            <button
              type="button"
              disabled={scanning}
              onClick={() => runPrescriptionScan(DEMO_PRESCRIPTION_IMAGE, true)}
              data-tone="violet"
              className="btn-glow senior-btn app-btn min-h-[48px] px-4 py-2.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Camera className="w-5 h-5" />
              <span>Демо-рецепт врача</span>
            </button>
          </div>
        </div>

        {scanError && (
          <p className="text-sm font-semibold text-[var(--danger-text)]">{scanError}</p>
        )}

        {/* Segmented Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-soft)]">
          <div className="inline-flex p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'courses'}
              onClick={() => setSubTab('courses')}
              className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold transition-colors ${
                subTab === 'courses'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Активные курсы ({memberCourses.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'archive'}
              onClick={() => setSubTab('archive')}
              className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold transition-colors ${
                subTab === 'archive'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Сохранённые назначения ({memberPrescriptions.length})
            </button>
          </div>

          {subTab === 'courses' && (
            <div className="flex flex-wrap gap-2">
              {pharmacyMeds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCourseSource('pharmacy');
                    setSelectedMedId(pharmacyMeds[0].id);
                    setDoseText('1 таблетка');
                    setShowNewCourse(true);
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Курс лекарства</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCourseSource('natural');
                  if (!naturalName) {
                    applyNaturalCoursePreset(NATURAL_REMEDY_PRESETS[0]);
                  }
                  setShowNewCourse(true);
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:bg-[var(--bg-surface-hover)] text-sm font-semibold text-[var(--accent-text)] inline-flex items-center gap-2"
              >
                <Leaf className="w-4 h-4" />
                <span>Народное средство / напиток</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Inline Manual New Course Form */}
      {showNewCourse && subTab === 'courses' && (
        <form
          onSubmit={handleCreateCourse}
          className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--accent)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Добавить в расписание
            </h2>
            <div className="inline-flex p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]">
              {db.medications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCourseSource('pharmacy')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    courseSource === 'pharmacy'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Из аптечки
                </button>
              )}
              <button
                type="button"
                onClick={() => setCourseSource('natural')}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                  courseSource === 'natural'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Leaf className="w-3.5 h-3.5" />
                <span>Народное / травы</span>
              </button>
            </div>
          </div>

          {courseSource === 'natural' && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] p-3.5 space-y-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Добавьте в расписание чай с мёдом, травы, семена или чеснок — алгоритмы и ИИ-помощник учтут их вместе с вашими таблетками и диагнозами (не засоряя «Аптечку»):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {NATURAL_REMEDY_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyNaturalCoursePreset(preset)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      naturalName === preset.name
                        ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {newCourseSafetyAlerts.length > 0 && (
            <div
              className={`rounded-xl p-3.5 text-sm text-[var(--text-primary)] flex items-start gap-2.5 border ${
                newCourseSafetyAlerts.some((a) => a.severity === 'critical')
                  ? 'bg-[var(--danger-soft)] border-[var(--danger-border)]'
                  : newCourseSafetyAlerts.some((a) => a.severity === 'warning')
                    ? 'bg-[var(--warn-soft)] border-[var(--warn-border)]'
                    : 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
              }`}
            >
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  newCourseSafetyAlerts.some((a) => a.severity === 'critical')
                    ? 'text-[var(--danger-text)]'
                    : newCourseSafetyAlerts.some((a) => a.severity === 'warning')
                      ? 'text-[var(--warn-text)]'
                      : 'text-[var(--accent-text)]'
                }`}
              />
              <div className="space-y-1.5">
                {newCourseSafetyAlerts.map((a) => (
                  <p key={a.id}>
                    <strong
                      className={
                        a.severity === 'critical'
                          ? 'text-[var(--danger-text)]'
                          : a.severity === 'warning'
                            ? 'text-[var(--warn-text)]'
                            : 'text-[var(--accent-text)]'
                      }
                    >
                      {a.title}:
                    </strong>{' '}
                    {a.description}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {courseSource === 'pharmacy' ? (
              <div>
                <label htmlFor="course-med" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  Препарат или средство из аптечки
                </label>
                <select
                  id="course-med"
                  value={selectedMedId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedMedId(nextId);
                    const found = pharmacyMeds.find((m) => m.id === nextId);
                    if (found?.category === 'natural_remedy') {
                      setDoseText(found.dosage || `1 ${found.unit}`);
                    }
                  }}
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                >
                  {pharmacyMeds.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.dosage}){m.category === 'natural_remedy' ? ' · народное' : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="course-natural-name" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                    Название средства *
                  </label>
                  <input
                    id="course-natural-name"
                    type="text"
                    required
                    value={naturalName}
                    onChange={(e) => setNaturalName(e.target.value)}
                    placeholder="Например: Семена льна, Чеснок, Куркума"
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor="course-natural-form" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                    Вид средства
                  </label>
                  <select
                    id="course-natural-form"
                    value={naturalForm}
                    onChange={(e) => setNaturalForm(e.target.value as PillFormType)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                  >
                    <option value="herbs">Травы / семена</option>
                    <option value="infusion">Отвар / настой / чай</option>
                    <option value="food_remedy">Натуральный продукт (чеснок, мёд, масло)</option>
                  </select>
                </div>
              </>
            )}
            <div>
              <label htmlFor="course-dose" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                {courseSource === 'natural' ? 'Порция на 1 приём' : 'Доза на 1 приём'}
              </label>
              <input
                id="course-dose"
                type="text"
                value={doseText}
                onChange={(e) => setDoseText(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="course-times" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                Время приёма (ЧЧ:ММ)
              </label>
              <input
                id="course-times"
                type="text"
                value={timesStr}
                onChange={(e) => setTimesStr(e.target.value)}
                placeholder="08:00, 20:00"
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="course-meal" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                Связь с едой
              </label>
              <select
                id="course-meal"
                value={mealRel}
                onChange={(e) => setMealRel(e.target.value as MealRelation)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              >
                {Object.entries(MEAL_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="course-days" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                Длительность (дней, пусто = постоянный)
              </label>
              <input
                id="course-days"
                type="number"
                min={1}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
            <label className="flex items-center gap-3 min-h-[46px] mt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={isCritical}
                onChange={(e) => setIsCritical(e.target.checked)}
                className="w-5 h-5 accent-[var(--danger)]"
              />
              <span className="text-sm font-medium text-[var(--text-primary)]">Критичный (будильник)</span>
            </label>
          </div>

          {courseSource === 'natural' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="course-natural-prep" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  Памятка по приготовлению (отобразится в расписании)
                </label>
                <input
                  id="course-natural-prep"
                  type="text"
                  value={naturalPrepNote}
                  onChange={(e) => setNaturalPrepNote(e.target.value)}
                  placeholder="Например: добавлять 1 ч. л. мёда в тёплый чай, не в кипяток"
                  className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
              </div>
              <label className="inline-flex items-center gap-2.5 text-sm text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={trackInPharmacy}
                  onChange={(e) => setTrackInPharmacy(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>Также вести учёт упаковки/запаса во вкладке «Аптечка»</span>
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewCourse(false)}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] text-sm font-semibold"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold"
            >
              Создать курс
            </button>
          </div>
        </form>
      )}

      {/* Sub-tab 1: Active Courses */}
      {subTab === 'courses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {memberCourses.length === 0 ? (
            <div className="md:col-span-2 app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-8 text-center">
              <p className="font-display font-bold text-lg text-[var(--text-primary)]">Курсов пока нет</p>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Сфотографируйте рецепт врача или добавьте курс вручную.
              </p>
            </div>
          ) : (
            memberCourses.map((course, idx) => {
              const med = db.medications.find((m) => m.id === course.medication_id);
              if (!med) return null;
              const prog = getCourseDayProgress(course, todayStr);

              return (
                <article
                  key={course.id}
                  data-slot={course.is_active ? idx % 6 : undefined}
                  className={`app-med-card p-5 space-y-4 transition-colors ${
                    course.is_active
                      ? ''
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <PillAvatar
                      formType={med.form_type}
                      colorPrimary={med.color_primary}
                      colorSecondary={med.color_secondary}
                      hasScoreLine={med.has_score_line}
                      photoPath={med.photo_path}
                      size={58}
                    />
                    <div className="flex-1 min-w-0">
                      <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                        {med.name} <span className="font-normal text-[var(--text-secondary)]">{med.dosage}</span>
                      </h2>
                      <p className="text-sm text-[var(--text-secondary)]">{course.dose_text} · {MEAL_LABELS[course.meal_relation]}</p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--accent-text)] mt-1">
                        Время: {course.times.join(', ')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-[var(--text-primary)]">
                        {prog.totalDays
                          ? `День ${prog.currentDay} из ${prog.totalDays}`
                          : `Постоянный приём (день ${prog.currentDay})`}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {course.is_critical ? 'Усиленный будильник' : 'Обычное напоминание'}
                      </span>
                    </div>
                    {prog.percent !== null && (
                      <div className="h-2.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${prog.percent}%`, backgroundColor: 'var(--accent)' }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)]">
                    <button
                      type="button"
                      onClick={() => onToggleCourseActive(course.id)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
                    >
                      {course.is_active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{course.is_active ? 'Приостановить' : 'Возобновить'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCourse(course.id)}
                      aria-label={`Удалить курс ${med.name}`}
                      className="min-h-[42px] px-3 rounded-xl text-sm font-semibold text-[var(--danger-text)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Удалить</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Sub-tab 2: Prescriptions Archive */}
      {subTab === 'archive' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {memberPrescriptions.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-8 text-center">
              <FileText className="w-10 h-10 text-[var(--text-secondary)] mx-auto mb-2" />
              <p className="font-display font-bold text-[var(--text-primary)]">Сохранённых назначений пока нет</p>
            </div>
          ) : (
            memberPrescriptions.map((rx) => (
              <article
                key={rx.id}
                className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[var(--bg-surface-muted)] border-b border-[var(--border-soft)] overflow-hidden">
                  {rx.image_path ? (
                    <img
                      src={rx.image_path}
                      alt={`Рецепт: ${rx.title}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[var(--text-secondary)]">
                      <FileText className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-4 space-y-1.5 flex-1">
                  <p className="text-xs font-mono-num text-[var(--text-secondary)]">{rx.date_issued}</p>
                  <h2 className="font-display font-bold text-[var(--text-primary)]">{rx.title}</h2>
                  <p className="text-sm text-[var(--text-secondary)]">{rx.doctor_info}</p>
                  {rx.notes && <p className="text-sm text-[var(--text-primary)] pt-1">{rx.notes}</p>}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* Human-in-the-loop Verification Modal */}
      {verifyDraft && (
        <PrescriptionVerificationModal
          imageSrc={verifyDraft.imageSrc}
          initialResult={verifyDraft.result}
          medications={db.medications}
          onClose={() => setVerifyDraft(null)}
          onConfirm={onConfirmPrescription}
        />
      )}
    </div>
  );
};
