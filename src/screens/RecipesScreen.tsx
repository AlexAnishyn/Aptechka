import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  PackageCheck,
  Pause,
  Play,
  ShoppingBag,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  ExtractedDiagnosisCandidate,
  FamilyMember,
  PrescribedItemDraft,
  PrescriptionScanResult,
} from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { PrescriptionVerificationModal } from '../components/PrescriptionVerificationModal';
import { DEMO_PRESCRIPTION_IMAGE } from '../data/seedData';
import { compressPhotoDataUrl } from '../data/localDb';
import { scanPrescriptionImage } from '../services/aiClient';
import { enhancePrescriptionImage } from '../utils/imageProcessing';
import { getCourseDayProgress, MEAL_LABELS, toIsoDate } from '../utils/scheduleEngine';

interface RecipesScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  onToggleCourseActive: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onConfirmPrescription: (payload: {
    doctorInfo: string;
    dateIssued: string;
    notes: string;
    imageSrc: string;
    items: PrescribedItemDraft[];
    diagnosesToAdd?: ExtractedDiagnosisCandidate[];
  }) => { adjustments: string[]; addedDiagnoses: number } | void;
}

export const RecipesScreen: React.FC<RecipesScreenProps> = ({
  db,
  activeMember,
  onToggleCourseActive,
  onDeleteCourse,
  onConfirmPrescription,
}) => {
  const [subTab, setSubTab] = useState<'courses' | 'archive'>('courses');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [verifyDraft, setVerifyDraft] = useState<{
    imageSrc: string;
    result: PrescriptionScanResult;
  } | null>(null);

  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const memberCourses = useMemo(
    () => db.courses.filter((c) => !c.member_id || c.member_id === activeMember.id),
    [db.courses, activeMember.id],
  );

  const memberPrescriptions = useMemo(
    () => db.prescriptions.filter((p) => !p.member_id || p.member_id === activeMember.id),
    [db.prescriptions, activeMember.id],
  );

  const prescriptionMap = useMemo(
    () => new Map(memberPrescriptions.map((p) => [p.id, p])),
    [memberPrescriptions],
  );

  const runPrescriptionScan = async (rawImage: string, forceDemo = false) => {
    setScanning(true);
    setScanError(null);
    setSyncNotice(null);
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

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {/* Top action banner — strictly Doctor Prescriptions */}
      <section className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-4 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
              Курсы по рецептам врача
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Загрузите фото врачебного рецепта — назначения автоматически встроятся в график «Сегодня» с безопасными интервалами, проверятся по запасам «Аптечки» и отразятся в разделе «Здоровье».
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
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
              className="btn-glow senior-btn app-btn min-h-[48px] px-4 py-2.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Camera className="w-5 h-5" />
              <span>Демо-рецепт врача</span>
            </button>
          </div>
        </div>

        {scanError && (
          <p className="text-sm font-semibold text-[var(--danger-text)]">{scanError}</p>
        )}

        {syncNotice && (
          <div
            role="status"
            className="app-card-inner bg-[var(--accent-soft)] border-[var(--accent-border)] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[var(--accent-text)] flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{syncNotice}</span>
          </div>
        )}

        {/* Segmented Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-soft)]">
          <div
            className="inline-flex p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] max-w-full"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'courses'}
              onClick={() => setSubTab('courses')}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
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
              className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                subTab === 'archive'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Рецепты врача ({memberPrescriptions.length})
            </button>
          </div>
        </div>
      </section>

      {/* Sub-tab 1: Active Courses with Pharmacy Stock & Doctor Prescription Sync Badges */}
      {subTab === 'courses' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-w-0">
          {memberCourses.length === 0 ? (
            <div className="md:col-span-2 app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-8 text-center">
              <p className="font-display font-bold text-lg text-[var(--text-primary)]">Курсов пока нет</p>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Сфотографируйте рецепт врача выше — курс автоматически появится здесь, в расписании «Сегодня» и в «Аптечке».
              </p>
            </div>
          ) : (
            memberCourses.map((course, idx) => {
              const med = db.medications.find((m) => m.id === course.medication_id);
              if (!med) return null;
              const prog = getCourseDayProgress(course, todayStr);
              const linkedRx = course.prescription_id ? prescriptionMap.get(course.prescription_id) : undefined;
              const inStock = med.in_pharmacy !== false && med.quantity_current > 0;

              return (
                <article
                  key={course.id}
                  data-slot={course.is_active ? idx % 6 : undefined}
                  className={`app-med-card p-4 sm:p-5 space-y-4 transition-colors min-w-0 ${
                    course.is_active
                      ? ''
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <PillAvatar
                      formType={med.form_type}
                      colorPrimary={med.color_primary}
                      colorSecondary={med.color_secondary}
                      hasScoreLine={med.has_score_line}
                      photoPath={med.photo_path}
                      size={56}
                    />
                    <div className="flex-1 min-w-0">
                      <h2 className="font-display text-lg font-bold text-[var(--text-primary)] break-words">
                        {med.name}{' '}
                        <span className="font-normal text-[var(--text-secondary)]">{med.dosage}</span>
                      </h2>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {course.dose_text} · {MEAL_LABELS[course.meal_relation]}
                      </p>
                      <p className="font-mono-num text-sm font-semibold text-[var(--accent-text)] mt-1">
                        Время: {course.times.join(', ')}
                      </p>
                    </div>
                  </div>

                  {/* Cross-tab sync status: Pharmacy stock + Doctor prescription link */}
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    {linkedRx && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)]">
                        <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[200px]">
                          Рецепт: {linkedRx.doctor_info || linkedRx.date_issued}
                        </span>
                      </span>
                    )}
                    {inStock ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
                        <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Есть в аптечке: {med.quantity_current} {med.unit}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span>Нет в аптечке — нужно купить</span>
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs sm:text-sm gap-2">
                      <span className="font-medium text-[var(--text-primary)]">
                        {prog.totalDays
                          ? `День ${prog.currentDay} из ${prog.totalDays}`
                          : `Постоянный приём (день ${prog.currentDay})`}
                      </span>
                      <span className="text-[var(--text-secondary)] shrink-0">
                        {course.is_critical ? 'Будильник' : 'Напоминание'}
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

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)] gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleCourseActive(course.id)}
                      className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
                    >
                      {course.is_active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{course.is_active ? 'Приостановить' : 'Возобновить'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCourse(course.id)}
                      aria-label={`Удалить курс ${med.name}`}
                      className="min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold text-[var(--danger-text)] hover:bg-[var(--danger-soft)] inline-flex items-center gap-1.5 cursor-pointer"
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
          {memberPrescriptions.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-8 text-center">
              <FileText className="w-10 h-10 text-[var(--text-secondary)] mx-auto mb-2" />
              <p className="font-display font-bold text-[var(--text-primary)]">Сохранённых рецептов пока нет</p>
            </div>
          ) : (
            memberPrescriptions.map((rx) => (
              <article
                key={rx.id}
                className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] overflow-hidden flex flex-col min-w-0"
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
          onConfirm={(payload) => {
            const res = onConfirmPrescription(payload);
            const parts: string[] = [
              `Рецепт добавлен: ${payload.items.length} назнач. встроено в «Сегодня» и связано с «Аптечкой»`,
            ];
            if (res && res.addedDiagnoses > 0) {
              parts.push(`диагнозы (${res.addedDiagnoses}) внесены в «Здоровье»`);
            }
            if (res && res.adjustments.length > 0) {
              parts.push(res.adjustments[0]);
            }
            setSyncNotice(parts.join(' · '));
          }}
        />
      )}
    </div>
  );
};
