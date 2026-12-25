import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  FileText,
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
  MealRelation,
  PrescribedItemDraft,
  PrescriptionScanResult,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { PrescriptionVerificationModal } from '../components/PrescriptionVerificationModal';
import { DEMO_PRESCRIPTION_IMAGE } from '../data/seedData';
import { scanPrescriptionImage } from '../services/aiClient';
import { enhancePrescriptionImage } from '../utils/imageProcessing';
import { evaluateMedicationSafety } from '../utils/safetyEngine';
import { getCourseDayProgress, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';

interface RecipesScreenProps {
  db: AptetchkaDatabase;
  onAddCourse: (course: Omit<Course, 'id'>) => void;
  onToggleCourseActive: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onConfirmPrescription: (payload: {
    doctorInfo: string;
    dateIssued: string;
    notes: string;
    imageSrc: string;
    items: PrescribedItemDraft[];
  }) => void;
}

export const RecipesScreen: React.FC<RecipesScreenProps> = ({
  db,
  onAddCourse,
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

  const [showNewCourse, setShowNewCourse] = useState(false);
  const [selectedMedId, setSelectedMedId] = useState(db.medications[0]?.id || '');
  const [doseText, setDoseText] = useState('1 таблетка');
  const [mealRel, setMealRel] = useState<MealRelation>('after_meal');
  const [timesStr, setTimesStr] = useState('09:00, 21:00');
  const [durationDays, setDurationDays] = useState('10');
  const [isCritical, setIsCritical] = useState(false);

  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const newCourseSafetyAlerts = useMemo(() => {
    if (!showNewCourse || !selectedMedId) return [];
    const targetMed = db.medications.find((m) => m.id === selectedMedId);
    if (!targetMed) return [];
    const activeMeds = db.courses
      .filter((c) => c.is_active)
      .map((c) => db.medications.find((m) => m.id === c.medication_id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m));
    return evaluateMedicationSafety([...activeMeds, targetMed]);
  }, [showNewCourse, selectedMedId, db.courses, db.medications]);

  const runPrescriptionScan = async (rawImage: string, forceDemo = false) => {
    setScanning(true);
    setScanError(null);
    try {
      const enhanced = forceDemo ? rawImage : await enhancePrescriptionImage(rawImage);
      const { result } = await scanPrescriptionImage(enhanced, db.settings.demo_mode || forceDemo);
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
    const medId = selectedMedId || db.medications[0]?.id;
    if (!medId) return;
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
    onAddCourse({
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
      <section className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1C2421]">Курсы и рецепты</h1>
            <p className="text-sm text-[#52605A] mt-0.5">
              Сфотографируйте бумажный рецепт врача — ИИ расшифрует почерк, проверит совместимость и сверит с домашней аптечкой.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <label className="senior-btn min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap">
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
              className="senior-btn min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#E7F4EE] hover:bg-[#D5ECE1] text-[#2E7D5B] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Camera className="w-5 h-5" />
              <span>Демо-рецепт врача</span>
            </button>
          </div>
        </div>

        {scanError && (
          <p className="text-sm font-semibold text-[#C94436]">{scanError}</p>
        )}

        {/* Segmented Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6E1D8]">
          <div className="inline-flex p-1 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'courses'}
              onClick={() => setSubTab('courses')}
              className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold transition-colors ${
                subTab === 'courses'
                  ? 'bg-white text-[#1C2421] shadow-xs'
                  : 'text-[#52605A] hover:text-[#1C2421]'
              }`}
            >
              Активные курсы ({db.courses.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'archive'}
              onClick={() => setSubTab('archive')}
              className={`min-h-[42px] px-4 rounded-lg text-sm font-semibold transition-colors ${
                subTab === 'archive'
                  ? 'bg-white text-[#1C2421] shadow-xs'
                  : 'text-[#52605A] hover:text-[#1C2421]'
              }`}
            >
              Архив рецептов ({db.prescriptions.length})
            </button>
          </div>

          {subTab === 'courses' && db.medications.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedMedId(db.medications[0].id);
                setShowNewCourse((s) => !s);
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EFEAE0] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4 text-[#2E7D5B]" />
              <span>Создать курс вручную</span>
            </button>
          )}
        </div>
      </section>

      {/* Inline Manual New Course Form */}
      {showNewCourse && subTab === 'courses' && (
        <form
          onSubmit={handleCreateCourse}
          className="rounded-[20px] bg-white border border-[#2E7D5B]/40 p-5 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-[#1C2421]">Новый курс приёма</h2>

          {newCourseSafetyAlerts.some((a) => a.severity === 'critical') && (
            <div className="rounded-xl bg-[#FDECE9] border border-[#EABAB4] p-3.5 text-sm text-[#1C2421] flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#C94436] shrink-0 mt-0.5" />
              <div>
                {newCourseSafetyAlerts
                  .filter((a) => a.severity === 'critical')
                  .map((a) => (
                    <p key={a.id}>
                      <strong className="text-[#C94436]">{a.title}:</strong> {a.description}
                    </p>
                  ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="course-med" className="block text-sm font-medium text-[#1C2421] mb-1">
                Препарат из аптечки
              </label>
              <select
                id="course-med"
                value={selectedMedId}
                onChange={(e) => setSelectedMedId(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              >
                {db.medications.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.dosage})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="course-dose" className="block text-sm font-medium text-[#1C2421] mb-1">
                Доза на 1 приём
              </label>
              <input
                id="course-dose"
                type="text"
                value={doseText}
                onChange={(e) => setDoseText(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>
            <div>
              <label htmlFor="course-times" className="block text-sm font-medium text-[#1C2421] mb-1">
                Время приёма (ЧЧ:ММ)
              </label>
              <input
                id="course-times"
                type="text"
                value={timesStr}
                onChange={(e) => setTimesStr(e.target.value)}
                placeholder="08:00, 20:00"
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
              />
            </div>
            <div>
              <label htmlFor="course-meal" className="block text-sm font-medium text-[#1C2421] mb-1">
                Связь с едой
              </label>
              <select
                id="course-meal"
                value={mealRel}
                onChange={(e) => setMealRel(e.target.value as MealRelation)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              >
                {Object.entries(MEAL_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="course-days" className="block text-sm font-medium text-[#1C2421] mb-1">
                Длительность (дней, пусто = постоянный)
              </label>
              <input
                id="course-days"
                type="number"
                min={1}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
              />
            </div>
            <label className="flex items-center gap-3 min-h-[46px] mt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={isCritical}
                onChange={(e) => setIsCritical(e.target.checked)}
                className="w-5 h-5 accent-[#C94436]"
              />
              <span className="text-sm font-medium text-[#1C2421]">Критичный (будильник)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewCourse(false)}
              className="min-h-[44px] px-4 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] text-sm font-semibold"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#2E7D5B] text-white text-sm font-semibold"
            >
              Создать курс
            </button>
          </div>
        </form>
      )}

      {/* Sub-tab 1: Active Courses */}
      {subTab === 'courses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {db.courses.length === 0 ? (
            <div className="md:col-span-2 rounded-[20px] bg-white border border-[#E6E1D8] p-8 text-center">
              <p className="font-display font-bold text-lg text-[#1C2421]">Курсов пока нет</p>
              <p className="text-sm text-[#52605A] mt-1">
                Сфотографируйте рецепт врача или добавьте курс вручную.
              </p>
            </div>
          ) : (
            db.courses.map((course) => {
              const med = db.medications.find((m) => m.id === course.medication_id);
              if (!med) return null;
              const prog = getCourseDayProgress(course, todayStr);

              return (
                <article
                  key={course.id}
                  className={`rounded-[20px] border p-5 space-y-4 ${
                    course.is_active
                      ? 'bg-white border-[#E6E1D8]'
                      : 'bg-[#FAF8F5] border-[#E6E1D8] opacity-75'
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
                      <h2 className="font-display text-lg font-bold text-[#1C2421]">
                        {med.name} <span className="font-normal text-[#52605A]">{med.dosage}</span>
                      </h2>
                      <p className="text-sm text-[#52605A]">{course.dose_text} · {MEAL_LABELS[course.meal_relation]}</p>
                      <p className="font-mono-num text-sm font-semibold text-[#2E7D5B] mt-1">
                        Время: {course.times.join(', ')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-[#1C2421]">
                        {prog.totalDays
                          ? `День ${prog.currentDay} из ${prog.totalDays}`
                          : `Постоянный приём (день ${prog.currentDay})`}
                      </span>
                      <span className="text-[#52605A]">
                        {course.is_critical ? 'Усиленный будильник' : 'Обычное напоминание'}
                      </span>
                    </div>
                    {prog.percent !== null && (
                      <div className="h-2.5 rounded-full bg-[#EFECE6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#2E7D5B]"
                          style={{ width: `${prog.percent}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E6E1D8]/80">
                    <button
                      type="button"
                      onClick={() => onToggleCourseActive(course.id)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2"
                    >
                      {course.is_active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{course.is_active ? 'Приостановить' : 'Возобновить'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCourse(course.id)}
                      aria-label={`Удалить курс ${med.name}`}
                      className="min-h-[42px] px-3 rounded-xl text-sm font-semibold text-[#C94436] hover:bg-[#FDECE9] inline-flex items-center gap-1.5"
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
          {db.prescriptions.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 rounded-[20px] bg-white border border-[#E6E1D8] p-8 text-center">
              <FileText className="w-10 h-10 text-[#52605A] mx-auto mb-2" />
              <p className="font-display font-bold text-[#1C2421]">Архив рецептов пуст</p>
            </div>
          ) : (
            db.prescriptions.map((rx) => (
              <article
                key={rx.id}
                className="rounded-[20px] bg-white border border-[#E6E1D8] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#FAF8F5] border-b border-[#E6E1D8] overflow-hidden">
                  <img
                    src={rx.image_path}
                    alt={`Рецепт: ${rx.title}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-1.5 flex-1">
                  <p className="text-xs font-mono-num text-[#52605A]">{rx.date_issued}</p>
                  <h2 className="font-display font-bold text-[#1C2421]">{rx.title}</h2>
                  <p className="text-sm text-[#52605A]">{rx.doctor_info}</p>
                  {rx.notes && <p className="text-sm text-[#1C2421] pt-1">{rx.notes}</p>}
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
