import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Settings, Sun } from 'lucide-react';
import type {
  AppSettings,
  AptetchkaDatabase,
  ConditionStatus,
  Course,
  ExtractedDiagnosisCandidate,
  FamilyMember,
  HealthDiaryEntry,
  MedicalCondition,
  Medication,
  PrescribedItemDraft,
  RelativeShareGrant,
  ScheduledDoseItem,
  SharedProfileSnapshot,
} from './types/models';
import {
  createEmptyDatabase,
  createSeedDatabase,
  loadDatabase,
  loadDatabaseAsync,
  saveDatabase,
} from './data/localDb';
import { DEFAULT_FAMILY_MEMBER } from './data/seedData';
import { evaluateFullScheduleSafety } from './utils/safetyEngine';
import {
  buildDailySchedule,
  checkDoubleIntakeRisk,
  computePrnStockDeduction,
  computeSnoozedTime,
  toIsoDate,
} from './utils/scheduleEngine';
import { filterNewDiagnosisCandidates } from './utils/diagnosisExtractor';
import {
  registerNativeAlarmListener,
  showWebAlarmNotification,
  syncNativeAlarms,
} from './utils/nativeBridge';
import { fetchSharedProfileByCode } from './utils/relativeShare';
import { TodayScreen } from './screens/TodayScreen';
import { PharmacyScreen } from './screens/PharmacyScreen';
import { RecipesScreen } from './screens/RecipesScreen';
import { MedicalCardScreen } from './screens/MedicalCardScreen';
import { AssistantScreen } from './screens/AssistantScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { AddMedicationModal } from './components/AddMedicationModal';
import { QuickAddScheduleModal } from './components/QuickAddScheduleModal';
import { AlarmSettingsModal } from './components/AlarmSettingsModal';
import { SharedProfileViewerModal } from './components/SharedProfileViewerModal';
import { DoubleIntakeDialog } from './components/DoubleIntakeDialog';
import { AlarmOverlay } from './components/AlarmOverlay';
import { SettingsModal } from './components/SettingsModal';
import { AptechkaLogo } from './components/AptechkaLogo';
import { NavCategoryIcon, type NavTabId } from './components/NavCategoryIcon';
import {
  detectEmergencyByIp,
  resolveActiveEmergencyInfo,
  type EmergencyCountryInfo,
} from './utils/emergencyGeo';
import { resolveMedicationImage } from './utils/medicationImageResolver';
import {
  AUTO_BACKUP_INTERVAL_MS,
  performAutoBackup,
  type AutoBackupStatus,
} from './utils/autoBackup';
import {
  buildScheduleInferenceSignature,
  filterAndDeduplicateCandidates,
  getConditionDismissKey,
  inferHealthProfileOffline,
  type HealthProfileInferenceResult,
} from './utils/healthProfileInference';
import { buildSmartPrescriptionTimes } from './utils/prescriptionScheduler';

type TabId = NavTabId;

const NAV_ITEMS: Array<{ id: TabId; label: string }> = [
  { id: 'today', label: 'Сегодня' },
  { id: 'pharmacy', label: 'Аптечка' },
  { id: 'recipes', label: 'Курсы' },
  { id: 'card', label: 'Здоровье' },
  { id: 'assistant', label: 'Помощник' },
];

export default function App() {
  const [db, setDb] = useState<AptetchkaDatabase | null>(() => {
    const existing = loadDatabase();
    if (existing && existing.settings.onboarding_completed) {
      return existing;
    }
    // Support ?autostart=1 for automated testing & direct entry
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      const seeded = createSeedDatabase(false);
      saveDatabase(seeded);
      return seeded;
    }
    return null;
  });

  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [showAddMed, setShowAddMed] = useState(false);
  const [showQuickAddSchedule, setShowQuickAddSchedule] = useState(false);
  const [showAlarmSettings, setShowAlarmSettings] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [sharedProfileSnapshot, setSharedProfileSnapshot] =
    useState<SharedProfileSnapshot | null>(null);
  const [geoEmergency, setGeoEmergency] = useState<EmergencyCountryInfo | null>(null);
  const [alarmDose, setAlarmDose] = useState<ScheduledDoseItem | null>(null);
  const [doubleIntakeCheck, setDoubleIntakeCheck] = useState<{
    dose: ScheduledDoseItem;
    minutesAgo: number;
  } | null>(null);
  const [loadingImageMedIds, setLoadingImageMedIds] = useState<string[]>([]);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus | null>(null);
  const [aiCareFocusSummary, setAiCareFocusSummary] = useState<string | undefined>(undefined);
  const [extraDoseAlert, setExtraDoseAlert] = useState<{ id: string; text: string } | null>(null);
  const firedAlarmKeysRef = useRef<Set<string>>(new Set());
  const attemptedMedImageIdsRef = useRef<Set<string>>(new Set());
  const latestDbRef = useRef<AptetchkaDatabase | null>(db);
  const lastHealthSigRef = useRef<string>('');

  // Reset scroll to top cleanly whenever switching between main tabs
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  // Detect user's country & local emergency number by IP once on mount
  useEffect(() => {
    let active = true;
    detectEmergencyByIp(db?.settings.api_base_url)
      .then((info) => {
        if (active) setGeoEmergency(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [db?.settings.api_base_url]);

  // Hydrate full snapshot (including compressed photos) from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadDatabaseAsync()
      .then((full) => {
        if (active && full && full.settings.onboarding_completed) {
          setDb(full);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Persist every update to IndexedDB (+ lightweight mirror) immediately
  useEffect(() => {
    latestDbRef.current = db;
    if (!db) return;
    saveDatabase(db);
  }, [db]);

  // Strict 10-minute automatic rolling backup (initial snapshot on entry + every 10 minutes)
  const onboardingReady = Boolean(db?.settings.onboarding_completed);
  useEffect(() => {
    if (!onboardingReady) return;
    let active = true;

    const runSnapshot = () => {
      const current = latestDbRef.current;
      if (!current || !current.settings.onboarding_completed) return;
      performAutoBackup(current, current.settings.api_base_url)
        .then((status) => {
          if (active && status) setAutoBackupStatus(status);
        })
        .catch(() => {});
    };

    const initialTimer = window.setTimeout(runSnapshot, 2500);
    const intervalId = window.setInterval(runSnapshot, AUTO_BACKUP_INTERVAL_MS);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [onboardingReady]);

  // Automatically resolve real internet photos (or AI-synthesized pack images) for pharmacy medications missing a photo
  useEffect(() => {
    if (!db) return;
    const missing = db.medications.filter(
      (m) => m.in_pharmacy !== false && !m.photo_path && !attemptedMedImageIdsRef.current.has(m.id),
    );
    if (missing.length === 0) return;

    const apiBase = db.settings.api_base_url;
    for (const med of missing) {
      attemptedMedImageIdsRef.current.add(med.id);
      setLoadingImageMedIds((prev) => (prev.includes(med.id) ? prev : [...prev, med.id]));
      resolveMedicationImage(med, apiBase)
        .then((resolved) => {
          setDb((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              medications: prev.medications.map((item) =>
                item.id === med.id && !item.photo_path
                  ? { ...item, photo_path: resolved.photoPath, photo_source: resolved.source }
                  : item,
              ),
            };
          });
        })
        .catch(() => {})
        .finally(() => {
          setLoadingImageMedIds((prev) => prev.filter((id) => id !== med.id));
        });
    }
  }, [db?.medications, db?.settings.api_base_url]);

  // Synchronize Dark/Light class, Senior Mode root font scale, and 6 world visual style tokens on <html>
  useEffect(() => {
    const mode = db?.settings.theme_mode ?? 'light';
    const style = db?.settings.theme_style ?? 'mosaic';
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.dataset.style = style;
    if (db) {
      root.classList.toggle('senior-mode', Boolean(db.settings.senior_mode));
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', mode === 'dark' ? '#0E121B' : '#F4F6FA');
    }
  }, [db?.settings.theme_mode, db?.settings.theme_style, db?.settings.senior_mode]);

  // Synchronize native Android LocalNotifications inside APK (always active for open & closed states)
  useEffect(() => {
    if (!db) return;
    syncNativeAlarms(db.courses, db.medications, {
      alarmTheme: db.settings.alarm_theme,
      alarmSound: db.settings.alarm_sound,
      fullscreenOverride: true,
    }).catch(() => {});
  }, [
    db?.courses,
    db?.medications,
    db?.settings.alarm_theme,
    db?.settings.alarm_sound,
  ]);

  // Deep-link support for cold launch from closed state (?alarm=<courseId>&time=HH:mm and ?share=APT-...)
  useEffect(() => {
    if (!db || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const alarmCourseId = params.get('alarm');
    const alarmTime = params.get('time') || '';
    const shareCode = params.get('share');

    const openAlarmByCourse = (courseId: string, time: string) => {
      const todayStr = toIsoDate(new Date());
      const schedule = buildDailySchedule(db.courses, db.medications, db.intake_logs, todayStr);
      const match =
        schedule.find((d) => d.course.id === courseId && (!time || d.time === time)) ||
        schedule.find((d) => d.course.id === courseId) ||
        schedule[0];
      if (match) {
        setAlarmDose(match);
      }
    };

    if (alarmCourseId) {
      openAlarmByCourse(alarmCourseId, alarmTime);
    }

    if (shareCode) {
      fetchSharedProfileByCode(shareCode, db.settings.api_base_url)
        .then((res) => {
          if (res.ok) setSharedProfileSnapshot(res.snapshot);
        })
        .catch(() => {});
    }

    const unsubNative = registerNativeAlarmListener(({ courseId, time }) => {
      openAlarmByCourse(courseId, time);
    });

    const onCustomAlarm = (ev: Event) => {
      const detail = (ev as CustomEvent<{ courseId?: string; time?: string }>).detail;
      if (detail?.courseId) {
        openAlarmByCourse(detail.courseId, detail.time || '');
      }
    };
    window.addEventListener('aptechka:open-alarm', onCustomAlarm);

    const onSwMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'APTECHKA_OPEN_ALARM' && ev.data?.courseId) {
        openAlarmByCourse(String(ev.data.courseId), String(ev.data.time || ''));
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    return () => {
      unsubNative();
      window.removeEventListener('aptechka:open-alarm', onCustomAlarm);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [db]);

  // Live minute-by-minute scheduler: fires system notification popup + full-screen AlarmOverlay on exact dose time
  useEffect(() => {
    if (!db) return;
    const checkDueAlarms = () => {
      const now = new Date();
      const todayStr = toIsoDate(now);
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const currentHHMM = `${hh}:${mm}`;

      const schedule = buildDailySchedule(db.courses, db.medications, db.intake_logs, todayStr);
      for (const dose of schedule) {
        if (dose.status === 'taken' || dose.status === 'skipped') continue;
        const dueBySchedule = dose.status === 'pending' && dose.time === currentHHMM;
        const dueBySnooze = dose.status === 'snoozed' && dose.log?.snoozed_until === currentHHMM;
        if (!dueBySchedule && !dueBySnooze) continue;

        const fireId = `${dose.key}__${currentHHMM}`;
        if (firedAlarmKeysRef.current.has(fireId)) continue;
        firedAlarmKeysRef.current.add(fireId);

        // Always trigger both system notification and full-screen alarm overlay automatically
        showWebAlarmNotification(dose).catch(() => {});
        setAlarmDose(dose);
        break;
      }
    };

    checkDueAlarms();
    const interval = window.setInterval(checkDueAlarms, 15_000);
    return () => window.clearInterval(interval);
  }, [db]);

  const activeMember: FamilyMember = useMemo(() => {
    if (!db) return DEFAULT_FAMILY_MEMBER;
    return (
      db.family_members.find((m) => m.id === db.active_member_id) ||
      db.family_members[0] ||
      DEFAULT_FAMILY_MEMBER
    );
  }, [db]);

  const scheduleInferenceSig = useMemo(() => {
    if (!db || !db.settings.onboarding_completed) return '';
    const memberCourses = db.courses.filter(
      (c) => c.is_active && (!c.member_id || c.member_id === activeMember.id),
    );
    const memberDiary = db.health_diary.filter(
      (d) => !d.member_id || d.member_id === activeMember.id,
    );
    return buildScheduleInferenceSignature(memberCourses, db.medications, memberDiary);
  }, [db, activeMember.id]);

  const applyHealthInferenceResult = (result: HealthProfileInferenceResult, memberId: string) => {
    if (result.careFocusSummary) {
      setAiCareFocusSummary(result.careFocusSummary);
    }
    if (result.newConditions.length === 0 && !result.lifestyleNoteAddition) return;

    setDb((prev) => {
      if (!prev) return prev;
      const member = prev.family_members.find((m) => m.id === memberId) || prev.family_members[0];
      const existingMemberConds = (prev.medical_conditions || []).filter(
        (c) => !c.member_id || c.member_id === memberId,
      );
      const dismissedKeys = prev.dismissed_ai_condition_keys || [];
      const fresh = filterAndDeduplicateCandidates({
        candidates: result.newConditions,
        existingConditions: existingMemberConds,
        dismissedKeys,
        chronicConditionsText: member?.chronic_conditions,
      });

      const nowIso = new Date().toISOString();
      const todayStr = toIsoDate(new Date());
      const createdConditions: MedicalCondition[] = fresh.map((item, idx) => ({
        id: `cond-ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        member_id: memberId,
        name: item.name,
        icd_code: item.icd_code,
        status: item.status,
        diagnosed_date: todayStr,
        source: 'schedule_ai',
        notes: item.notes,
        ai_inferred: true,
        inferred_from: item.inferred_from,
        created_at: nowIso,
      }));

      let nextMembers = prev.family_members;
      let nextProfile = prev.profile;
      const lifestyleAddition = result.lifestyleNoteAddition?.trim();
      if (lifestyleAddition && member) {
        const currentNotes = (member.lifestyle_notes || '').trim();
        if (!currentNotes.toLowerCase().includes(lifestyleAddition.toLowerCase())) {
          const updatedLifestyle = currentNotes
            ? `${currentNotes}. ${lifestyleAddition}`
            : lifestyleAddition;
          nextMembers = prev.family_members.map((m) =>
            m.id === member.id ? { ...m, lifestyle_notes: updatedLifestyle } : m,
          );
          nextProfile = { ...prev.profile, lifestyle_notes: updatedLifestyle };
        }
      }

      if (createdConditions.length === 0 && nextMembers === prev.family_members) {
        return prev;
      }

      return {
        ...prev,
        family_members: nextMembers,
        profile: nextProfile,
        medical_conditions: [...createdConditions, ...(prev.medical_conditions || [])],
      };
    });
  };

  // Automatically & carefully enrich the «Здоровье» health profile whenever active schedules or vitals change
  useEffect(() => {
    if (!db || !db.settings.onboarding_completed || !scheduleInferenceSig) return;
    if (lastHealthSigRef.current === scheduleInferenceSig) return;
    lastHealthSigRef.current = scheduleInferenceSig;

    const memberId = activeMember.id;
    const memberCourses = db.courses.filter(
      (c) => c.is_active && (!c.member_id || c.member_id === memberId),
    );
    const memberDiary = db.health_diary.filter((d) => !d.member_id || d.member_id === memberId);
    const existingMemberConds = (db.medical_conditions || []).filter(
      (c) => !c.member_id || c.member_id === memberId,
    );

    // Real-time automatic clinical profile sync whenever courses/prescriptions/vitals change
    const instant = inferHealthProfileOffline({
      courses: memberCourses,
      medications: db.medications,
      prescriptions: db.prescriptions,
      diaryEntries: memberDiary,
      existingConditions: existingMemberConds,
      dismissedKeys: db.dismissed_ai_condition_keys || [],
      member: activeMember,
    });
    applyHealthInferenceResult(instant, memberId);
  }, [scheduleInferenceSig]);

  const emergencyInfo = useMemo(
    () => resolveActiveEmergencyInfo(geoEmergency, db?.settings.care.emergency_phone),
    [geoEmergency, db?.settings.care.emergency_phone],
  );

  const safetyAlerts = useMemo(() => {
    if (!db) return [];
    const entries = db.courses
      .filter((c) => c.is_active && (!c.member_id || c.member_id === activeMember.id))
      .map((c) => {
        const med = db.medications.find((m) => m.id === c.medication_id);
        if (!med) return null;
        return {
          medication: med,
          times: c.times,
          meal_relation: c.meal_relation,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const memberConditions = (db.medical_conditions || []).filter(
      (c) => !c.member_id || c.member_id === activeMember.id,
    );

    return evaluateFullScheduleSafety({
      entries,
      conditions: memberConditions,
      member: activeMember,
    });
  }, [db, activeMember]);

  const previewAlarmDose = useMemo(() => {
    if (!db) return null;
    const todayStr = toIsoDate(new Date());
    const memberCourses = db.courses.filter(
      (c) => !c.member_id || c.member_id === activeMember.id,
    );
    const memberLogs = db.intake_logs.filter(
      (l) => !l.member_id || l.member_id === activeMember.id,
    );
    const sched = buildDailySchedule(memberCourses, db.medications, memberLogs, todayStr);
    return sched.find((d) => d.status !== 'taken') || sched[0] || null;
  }, [db, activeMember.id]);

  if (!db) {
    return (
      <OnboardingModal
        onComplete={({ seniorMode, loadDemoData }) => {
          const initial = loadDemoData
            ? createSeedDatabase(seniorMode)
            : createEmptyDatabase(seniorMode);
          saveDatabase(initial);
          setDb(initial);
        }}
      />
    );
  }

  const recordTaken = (dose: ScheduledDoseItem, isExtraDose = false) => {
    const nowIso = new Date().toISOString();
    const timeStr = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

    if (isExtraDose) {
      setExtraDoseAlert({
        id: `extra-${Date.now()}`,
        text: `${dose.medication.name} (${dose.course.dose_text}) в ${timeStr}. Запись добавлена в раздел «Здоровье» и списана из аптечки. Не принимайте ещё одну дозу до следующего планового времени и следите за самочувствием.`,
      });
    }

    setDb((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.intake_logs.findIndex(
        (l) =>
          l.course_id === dose.course.id &&
          l.scheduled_at === dose.scheduled_at &&
          (!l.member_id || l.member_id === activeMember.id),
      );

      const nextLogs = [...prev.intake_logs];
      if (isExtraDose) {
        nextLogs.push({
          id: `log-extra-${Date.now()}`,
          member_id: activeMember.id,
          course_id: dose.course.id,
          medication_id: dose.medication.id,
          scheduled_at: dose.scheduled_at,
          taken_at: nowIso,
          status: 'taken',
          note: 'Дополнительный приём подтверждён пользователем',
        });
      } else if (existingIdx >= 0) {
        nextLogs[existingIdx] = {
          ...nextLogs[existingIdx],
          status: 'taken',
          taken_at: nowIso,
          snoozed_until: undefined,
        };
      } else {
        nextLogs.push({
          id: `log-${Date.now()}`,
          member_id: activeMember.id,
          course_id: dose.course.id,
          medication_id: dose.medication.id,
          scheduled_at: dose.scheduled_at,
          taken_at: nowIso,
          status: 'taken',
        });
      }

      const nextMeds = prev.medications.map((m) =>
        m.id === dose.medication.id && m.in_pharmacy !== false
          ? {
              ...m,
              quantity_current: Math.max(
                0,
                Number((m.quantity_current - computePrnStockDeduction(m, dose.course.dose_amount)).toFixed(2)),
              ),
            }
          : m,
      );

      const nextDiary = isExtraDose
        ? [
            {
              id: `diary-extra-${Date.now()}`,
              member_id: activeMember.id,
              type: 'symptom' as const,
              value_primary: 0,
              note: `Дополнительный приём: ${dose.medication.name} (${dose.course.dose_text}) в ${timeStr}`,
              recorded_at: nowIso,
            },
            ...prev.health_diary,
          ]
        : prev.health_diary;

      return { ...prev, intake_logs: nextLogs, medications: nextMeds, health_diary: nextDiary };
    });
  };

  const undoTaken = (dose: ScheduledDoseItem) => {
    setDb((prev) => {
      if (!prev) return prev;
      const nextLogs = prev.intake_logs.filter(
        (l) =>
          !(
            l.course_id === dose.course.id &&
            l.scheduled_at === dose.scheduled_at &&
            (!l.member_id || l.member_id === activeMember.id)
          ),
      );
      const nextMeds = prev.medications.map((m) =>
        m.id === dose.medication.id && m.in_pharmacy !== false
          ? {
              ...m,
              quantity_current: Math.min(
                m.quantity_total,
                m.quantity_current + dose.course.dose_amount,
              ),
            }
          : m,
      );
      return { ...prev, intake_logs: nextLogs, medications: nextMeds };
    });
  };

  const handleTakeDoseClick = (dose: ScheduledDoseItem) => {
    const risk = checkDoubleIntakeRisk(dose.log, Date.now());
    if (dose.status === 'taken' || risk.isRecentTaken) {
      setDoubleIntakeCheck({ dose, minutesAgo: risk.minutesAgo });
      return;
    }
    recordTaken(dose, false);
  };

  const handleTakePeriod = (doses: ScheduledDoseItem[]) => {
    if (doses.length === 0) return;
    setDb((prev) => {
      if (!prev) return prev;
      const nowIso = new Date().toISOString();
      const nextLogs = [...prev.intake_logs];
      const deductMap = new Map<string, number>();

      for (const dose of doses) {
        const existingIdx = nextLogs.findIndex(
          (l) =>
            l.course_id === dose.course.id &&
            l.scheduled_at === dose.scheduled_at &&
            (!l.member_id || l.member_id === activeMember.id),
        );
        if (existingIdx >= 0) {
          if (nextLogs[existingIdx].status === 'taken') continue;
          nextLogs[existingIdx] = {
            ...nextLogs[existingIdx],
            status: 'taken',
            taken_at: nowIso,
            snoozed_until: undefined,
          };
        } else {
          nextLogs.push({
            id: `log-period-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            member_id: activeMember.id,
            course_id: dose.course.id,
            medication_id: dose.medication.id,
            scheduled_at: dose.scheduled_at,
            taken_at: nowIso,
            status: 'taken',
          });
        }
        deductMap.set(
          dose.medication.id,
          (deductMap.get(dose.medication.id) || 0) + dose.course.dose_amount,
        );
      }

      const nextMeds = prev.medications.map((m) => {
        const deduct = deductMap.get(m.id);
        return deduct
          ? { ...m, quantity_current: Math.max(0, m.quantity_current - deduct) }
          : m;
      });

      return { ...prev, intake_logs: nextLogs, medications: nextMeds };
    });
  };

  const handleRecordPrnIntake = (medicationId: string, amount = 1, doseUnit = 'доза') => {
    setDb((prev) => {
      if (!prev) return prev;
      const nowIso = new Date().toISOString();
      const prnLog = {
        id: `log-prn-${Date.now()}`,
        member_id: activeMember.id,
        course_id: 'prn',
        medication_id: medicationId,
        scheduled_at: nowIso.slice(0, 16),
        taken_at: nowIso,
        status: 'taken' as const,
        note: `Внеплановый приём: ${amount} ${doseUnit}`,
      };
      const nextMeds = prev.medications.map((m) => {
        if (m.id !== medicationId) return m;
        const deduct = computePrnStockDeduction(m, amount);
        return deduct > 0
          ? { ...m, quantity_current: Math.max(0, Number((m.quantity_current - deduct).toFixed(2))) }
          : m;
      });
      return {
        ...prev,
        intake_logs: [...prev.intake_logs, prnLog],
        medications: nextMeds,
      };
    });
  };

  const handleSnoozeDose = (dose: ScheduledDoseItem) => {
    const hhmm = computeSnoozedTime(dose.time, dose.log?.snoozed_until, new Date(), 15);
    setDb((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.intake_logs.findIndex(
        (l) =>
          l.course_id === dose.course.id &&
          l.scheduled_at === dose.scheduled_at &&
          (!l.member_id || l.member_id === activeMember.id),
      );
      const nextLogs = [...prev.intake_logs];
      if (existingIdx >= 0) {
        nextLogs[existingIdx] = {
          ...nextLogs[existingIdx],
          status: 'snoozed',
          snoozed_until: hhmm,
        };
      } else {
        nextLogs.push({
          id: `log-snooze-${Date.now()}`,
          member_id: activeMember.id,
          course_id: dose.course.id,
          medication_id: dose.medication.id,
          scheduled_at: dose.scheduled_at,
          status: 'snoozed',
          snoozed_until: hhmm,
        });
      }
      return { ...prev, intake_logs: nextLogs };
    });
  };

  const handleAddMedication = (medInput: Omit<Medication, 'id' | 'created_at'>) => {
    const newMed: Medication = {
      ...medInput,
      id: `med-${Date.now()}`,
      created_at: new Date().toISOString(),
    };
    setDb((prev) => (prev ? { ...prev, medications: [newMed, ...prev.medications] } : prev));
    setShowAddMed(false);
  };

  const handleAdjustQuantity = (medId: string, delta: number) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        medications: prev.medications.map((m) =>
          m.id === medId
            ? {
                ...m,
                quantity_current: Math.max(0, m.quantity_current + delta),
                quantity_total: Math.max(m.quantity_total, m.quantity_current + delta),
              }
            : m,
        ),
      };
    });
  };

  const handleUpdateMedication = (medId: string, patch: Partial<Medication>) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        medications: prev.medications.map((m) => (m.id === medId ? { ...m, ...patch } : m)),
      };
    });
  };

  const handleDeleteMedication = (medId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        medications: prev.medications.filter((m) => m.id !== medId),
        courses: prev.courses.filter((c) => c.medication_id !== medId),
      };
    });
  };

  const handleRefreshMedicationImage = (medId: string) => {
    if (!db) return;
    const med = db.medications.find((m) => m.id === medId);
    if (!med) return;
    attemptedMedImageIdsRef.current.add(medId);
    setLoadingImageMedIds((prev) => (prev.includes(medId) ? prev : [...prev, medId]));
    resolveMedicationImage(med, db.settings.api_base_url, { forceRefresh: true })
      .then((resolved) => {
        setDb((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            medications: prev.medications.map((item) =>
              item.id === medId
                ? { ...item, photo_path: resolved.photoPath, photo_source: resolved.source }
                : item,
            ),
          };
        });
      })
      .catch(() => {})
      .finally(() => {
        setLoadingImageMedIds((prev) => prev.filter((id) => id !== medId));
      });
  };

  const handleToggleCourseActive = (courseId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        courses: prev.courses.map((c) =>
          c.id === courseId ? { ...c, is_active: !c.is_active } : c,
        ),
      };
    });
  };

  const handleDeleteCourse = (courseId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        courses: prev.courses.filter((c) => c.id !== courseId),
      };
    });
  };

  const handleConfirmPrescription = (payload: {
    doctorInfo: string;
    dateIssued: string;
    notes: string;
    imageSrc: string;
    items: PrescribedItemDraft[];
    diagnosesToAdd?: ExtractedDiagnosisCandidate[];
  }): { adjustments: string[]; addedDiagnoses: number } => {
    const collectedAdjustments: string[] = [];
    let addedDiagnosesCount = 0;

    if (db) {
      const existingMemberConds = (db.medical_conditions || []).filter(
        (c) => !c.member_id || c.member_id === activeMember.id,
      );
      addedDiagnosesCount = filterNewDiagnosisCandidates(
        payload.diagnosesToAdd || [],
        existingMemberConds,
      ).length;
    }

    const rxId = `rx-${Date.now()}`;
    const todayStr = toIsoDate(new Date());
    const baseMeds = [...(db?.medications || [])];
    const baseCourses = [...(db?.courses || [])];
    const stagedMeds: Medication[] = [];
    const stagedCourses: Course[] = [];

    for (const item of payload.items) {
      let med = [...stagedMeds, ...baseMeds].find(
        (m) => m.name.toLowerCase() === item.name.toLowerCase(),
      );
      if (!med) {
        med = {
          id: `med-rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: item.name,
          inn: item.inn || item.name,
          dosage: item.dosage || 'по рецепту',
          form_type: item.name.toLowerCase().includes('капл') ? 'drops' : 'tablet_round',
          color_primary: '#FFFFFF',
          has_score_line: true,
          quantity_current: 0,
          quantity_total: Math.max(1, item.times_per_day * item.duration_days),
          unit: item.name.toLowerCase().includes('капл') ? 'флак.' : 'табл.',
          expiry_date: '2028-01-01',
          in_pharmacy: true,
          indications: 'Назначено врачом по рецепту',
          simple_guide: {
            purpose: `Назначено врачом (${payload.doctorInfo}).`,
            with_food: `Режим приёма: ${item.dose_text}.`,
            avoid: 'Соблюдайте длительность курса и не пропускайте приёмы.',
            see_doctor: 'При появлении сыпи или ухудшении самочувствия.',
          },
          created_at: new Date().toISOString(),
        };
        stagedMeds.unshift(med);
      }

      const rawTimes = item.suggested_times.length > 0 ? item.suggested_times : ['09:00'];
      const smart = buildSmartPrescriptionTimes(
        {
          name: med.name,
          inn: med.inn,
          times: rawTimes,
          meal_relation: item.meal_relation,
        },
        [...stagedCourses, ...baseCourses].filter(
          (c) => c.is_active && (!c.member_id || c.member_id === activeMember.id),
        ),
        [...stagedMeds, ...baseMeds],
      );
      if (smart.adjustments.length > 0) {
        collectedAdjustments.push(...smart.adjustments);
      }

      const endDt = new Date();
      endDt.setDate(endDt.getDate() + Math.max(1, item.duration_days) - 1);
      stagedCourses.unshift({
        id: `course-rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        member_id: activeMember.id,
        medication_id: med.id,
        prescription_id: rxId,
        dose_amount: 1,
        dose_text: item.dose_text || '1 приём',
        meal_relation: item.meal_relation,
        times: smart.times,
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        start_date: todayStr,
        end_date: toIsoDate(endDt),
        is_critical: false,
        is_active: true,
      });
    }

    setDb((prev) => {
      if (!prev) return prev;
      const newRx = {
        id: rxId,
        member_id: activeMember.id,
        title: `Рецепт (${payload.items.map((i) => i.name).slice(0, 2).join(', ')})`,
        doctor_info: payload.doctorInfo,
        date_issued: payload.dateIssued,
        image_path: payload.imageSrc,
        notes: payload.notes,
        created_at: new Date().toISOString(),
      };

      const existingMemberConds = (prev.medical_conditions || []).filter(
        (c) => !c.member_id || c.member_id === activeMember.id,
      );
      const uniqueNewDiags = filterNewDiagnosisCandidates(
        payload.diagnosesToAdd || [],
        existingMemberConds,
      );
      const addedConditions: MedicalCondition[] = uniqueNewDiags.map((d, idx) => ({
        id: `cond-rx-${Date.now()}-${idx}`,
        member_id: activeMember.id,
        name: d.name,
        icd_code: d.icd_code,
        status: d.status,
        diagnosed_date: payload.dateIssued || todayStr,
        doctor_info: payload.doctorInfo,
        source: 'prescription',
        notes: d.notes || `Из рецепта: ${newRx.title}`,
        created_at: new Date().toISOString(),
      }));

      return {
        ...prev,
        medications: [...stagedMeds, ...prev.medications],
        courses: [...stagedCourses, ...prev.courses],
        prescriptions: [newRx, ...prev.prescriptions],
        medical_conditions: [...addedConditions, ...(prev.medical_conditions || [])],
      };
    });

    return {
      adjustments: collectedAdjustments,
      addedDiagnoses: addedDiagnosesCount,
    };
  };

  const handleAppendMessages = (
    userText: string,
    assistantText: string,
    hasWarning: boolean,
    isEmergency: boolean,
  ) => {
    const nowIso = new Date().toISOString();
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        chat_messages: [
          ...prev.chat_messages,
          {
            id: `u-${Date.now()}`,
            member_id: activeMember.id,
            role: 'user',
            content: userText,
            has_warning: false,
            created_at: nowIso,
          },
          {
            id: `a-${Date.now() + 1}`,
            member_id: activeMember.id,
            role: 'assistant',
            content: assistantText,
            has_warning: hasWarning,
            is_emergency: isEmergency,
            created_at: nowIso,
          },
        ],
      };
    });
  };

  const handleAddDiaryEntry = (entryInput: Omit<HealthDiaryEntry, 'id'>) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        health_diary: [
          { ...entryInput, member_id: entryInput.member_id || activeMember.id, id: `diary-${Date.now()}` },
          ...prev.health_diary,
        ],
      };
    });
  };

  const handleUpdateMember = (memberId: string, patch: Partial<FamilyMember>) => {
    setDb((prev) => {
      if (!prev) return prev;
      const nextMembers = prev.family_members.map((m) =>
        m.id === memberId ? { ...m, ...patch } : m,
      );
      const updatedActive = nextMembers[0];
      return {
        ...prev,
        family_members: nextMembers,
        profile: updatedActive
          ? {
              name: updatedActive.name,
              birth_year: updatedActive.birth_year,
              sex: updatedActive.sex,
              chronic_conditions: updatedActive.chronic_conditions,
              allergies: updatedActive.allergies,
              lifestyle_notes: updatedActive.lifestyle_notes,
            }
          : prev.profile,
      };
    });
  };

  const handleAddConditions = (
    memberId: string,
    conditions: Array<Omit<MedicalCondition, 'id' | 'member_id' | 'created_at'>>,
    newAllergies?: string[],
  ) => {
    setDb((prev) => {
      if (!prev) return prev;
      const existingMemberConds = (prev.medical_conditions || []).filter(
        (c) => !c.member_id || c.member_id === memberId,
      );
      const unique = filterNewDiagnosisCandidates(
        conditions.map((c) => ({
          name: c.name,
          icd_code: c.icd_code,
          status: c.status,
          notes: c.notes,
          confidence: 0.95,
        })),
        existingMemberConds,
      );
      const nowIso = new Date().toISOString();
      const created: MedicalCondition[] = unique.map((u, idx) => {
        const orig = conditions.find((c) => c.name === u.name) || conditions[0];
        return {
          id: `cond-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          member_id: memberId,
          name: u.name,
          icd_code: u.icd_code,
          status: u.status,
          diagnosed_date: orig?.diagnosed_date || toIsoDate(new Date()),
          doctor_info: orig?.doctor_info,
          source: orig?.source || 'manual',
          notes: u.notes,
          created_at: nowIso,
        };
      });

      // Optionally merge newly discovered allergies into the member's allergy list
      let nextMembers = prev.family_members;
      let nextProfile = prev.profile;
      if (newAllergies && newAllergies.length > 0) {
        nextMembers = prev.family_members.map((m) => {
          if (m.id !== memberId) return m;
          const existingAllergies = (m.allergies || '')
            .split(/[,;]/)
            .map((a) => a.trim())
            .filter(Boolean);
          const lower = new Set(existingAllergies.map((a) => a.toLowerCase()));
          for (const alg of newAllergies) {
            if (alg.trim() && !lower.has(alg.trim().toLowerCase())) {
              existingAllergies.push(alg.trim());
              lower.add(alg.trim().toLowerCase());
            }
          }
          return { ...m, allergies: existingAllergies.join(', ') };
        });
        const activeAfter = nextMembers.find((m) => m.id === prev.active_member_id);
        if (activeAfter) {
          nextProfile = { ...prev.profile, allergies: activeAfter.allergies };
        }
      }

      return {
        ...prev,
        family_members: nextMembers,
        profile: nextProfile,
        medical_conditions: [...created, ...(prev.medical_conditions || [])],
      };
    });
  };

  const handleUpdateConditionStatus = (conditionId: string, status: ConditionStatus) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        medical_conditions: (prev.medical_conditions || []).map((c) =>
          c.id === conditionId ? { ...c, status } : c,
        ),
      };
    });
  };

  const handleDeleteCondition = (conditionId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      const target = (prev.medical_conditions || []).find((c) => c.id === conditionId);
      const nextDismissed = new Set(prev.dismissed_ai_condition_keys || []);
      if (target) {
        nextDismissed.add(getConditionDismissKey(target));
      }
      return {
        ...prev,
        medical_conditions: (prev.medical_conditions || []).filter((c) => c.id !== conditionId),
        dismissed_ai_condition_keys: Array.from(nextDismissed),
      };
    });
  };

  const handleConfirmAiCondition = (conditionId: string) => {
    setDb((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        medical_conditions: (prev.medical_conditions || []).map((c) =>
          c.id === conditionId ? { ...c, ai_inferred: false } : c,
        ),
      };
    });
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    setDb((prev) => (prev ? { ...prev, settings } : prev));
  };

  const handleUpdateEmergencyPhone = (phone: string) => {
    setDb((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...prev.settings,
              care: {
                ...prev.settings.care,
                emergency_phone: phone,
              },
            },
          }
        : prev,
    );
  };

  const handleUpdateRelativeShares = (relativeShares: RelativeShareGrant[]) => {
    setDb((prev) => (prev ? { ...prev, relative_shares: relativeShares } : prev));
  };

  const handleQuickAddSchedule = (payload: {
    newMedication?: Omit<Medication, 'id' | 'created_at'>;
    existingMedicationId?: string;
    course: Omit<Course, 'id' | 'medication_id'>;
  }) => {
    setDb((prev) => {
      if (!prev) return prev;
      let medId = payload.existingMedicationId || '';
      let nextMeds = prev.medications;

      if (!medId && payload.newMedication) {
        medId = `med-${Date.now()}`;
        const createdMed: Medication = {
          ...payload.newMedication,
          id: medId,
          in_pharmacy: true,
          created_at: new Date().toISOString(),
        };
        nextMeds = [createdMed, ...prev.medications];
      }

      if (!medId) return prev;

      const createdCourse: Course = {
        ...payload.course,
        id: `course-${Date.now()}`,
        medication_id: medId,
        member_id: payload.course.member_id || prev.active_member_id,
      };

      return {
        ...prev,
        medications: nextMeds,
        courses: [createdCourse, ...prev.courses],
      };
    });
  };

  return (
    <div className={`min-h-screen w-full max-w-full overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors ${db.settings.senior_mode ? 'senior-mode' : ''}`}>
      {/* Top Bar: Clean 3-Zone Contract (Aptechka Logo — 5 Colorful Designer Tabs — Settings) */}
      <header className="sticky top-0 z-30 h-[62px] lg:h-[68px] w-full bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-soft)]">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-6 min-w-0">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('today');
            }}
            aria-label="Aptechka — на главную"
            className="whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] rounded-xl"
          >
            <AptechkaLogo size={36} />
          </a>

          <nav className="hidden lg:flex items-center gap-2.5" aria-label="Основная навигация">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-cat={item.id}
                  data-active={active ? 'true' : undefined}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className={`nav-cat-btn min-h-[44px] px-3.5 py-2 rounded-2xl border text-sm inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'font-bold -translate-y-[1px]' : 'font-semibold'
                  }`}
                >
                  <NavCategoryIcon tab={item.id} size={22} active={active} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({
                  ...db.settings,
                  theme_mode: db.settings.theme_mode === 'dark' ? 'light' : 'dark',
                })
              }
              aria-label={
                db.settings.theme_mode === 'dark'
                  ? 'Переключить на светлую тему'
                  : 'Переключить на тёмную тему'
              }
              title={
                db.settings.theme_mode === 'dark'
                  ? 'Светлая тема'
                  : 'Тёмная тема'
              }
              data-tone={db.settings.theme_mode === 'dark' ? 'amber' : 'violet'}
              className="btn-glow w-[42px] h-[42px] rounded-2xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] flex items-center justify-center shrink-0 transition-all cursor-pointer"
            >
              {db.settings.theme_mode === 'dark' ? (
                <Sun className="w-[18px] h-[18px] text-amber-400" />
              ) : (
                <Moon className="w-[18px] h-[18px] text-indigo-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Открыть настройки приложения"
              data-tone="blue"
              className="btn-glow min-h-[42px] px-3.5 rounded-2xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Настройки</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="w-full max-w-7xl mx-auto min-w-0 px-3 sm:px-6 py-4 sm:py-7 pb-26 lg:pb-10">
        {activeTab === 'today' && (
          <TodayScreen
            db={db}
            activeMember={activeMember}
            safetyAlerts={safetyAlerts}
            emergencyInfo={emergencyInfo}
            extraDoseAlert={extraDoseAlert}
            onDismissExtraDoseAlert={() => setExtraDoseAlert(null)}
            onTakeDose={handleTakeDoseClick}
            onTakePeriod={handleTakePeriod}
            onSnoozeDose={handleSnoozeDose}
            onRecordPrnIntake={handleRecordPrnIntake}
            onAddDiaryEntry={handleAddDiaryEntry}
            onUpdateEmergencyPhone={handleUpdateEmergencyPhone}
            onOpenAlarmSettings={() => setShowAlarmSettings(true)}
            onOpenQuickAdd={() => setShowQuickAddSchedule(true)}
            onNavigateTab={setActiveTab}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}

        {activeTab === 'pharmacy' && (
          <PharmacyScreen
            db={db}
            loadingImageMedIds={loadingImageMedIds}
            onOpenAddModal={() => setShowAddMed(true)}
            onAdjustQuantity={handleAdjustQuantity}
            onUpdateMedication={handleUpdateMedication}
            onDeleteMedication={handleDeleteMedication}
            onRefreshMedicationImage={handleRefreshMedicationImage}
          />
        )}

        {activeTab === 'recipes' && (
          <RecipesScreen
            db={db}
            activeMember={activeMember}
            onToggleCourseActive={handleToggleCourseActive}
            onDeleteCourse={handleDeleteCourse}
            onConfirmPrescription={handleConfirmPrescription}
          />
        )}

        {activeTab === 'card' && (
          <MedicalCardScreen
            db={db}
            activeMember={activeMember}
            aiCareFocusSummary={aiCareFocusSummary}
            onUpdateMember={handleUpdateMember}
            onAddConditions={handleAddConditions}
            onUpdateConditionStatus={handleUpdateConditionStatus}
            onConfirmAiCondition={handleConfirmAiCondition}
            onDeleteCondition={handleDeleteCondition}
            onAddDiaryEntry={handleAddDiaryEntry}
          />
        )}

        {activeTab === 'assistant' && (
          <AssistantScreen
            db={db}
            activeMember={activeMember}
            safetyAlerts={safetyAlerts}
            onAppendMessages={handleAppendMessages}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom 5-Tab Bar with Enlarged Colorful Category Icons & Active Glow */}
      <nav
        aria-label="Нижняя навигация"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[74px] px-1.5 py-1.5 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-soft)] grid grid-cols-5 items-center gap-1"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-cat={item.id}
              data-active={active ? 'true' : undefined}
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveTab(item.id)}
              className={`nav-cat-btn h-full min-w-0 rounded-xl border flex flex-col items-center justify-center gap-0.5 px-0.5 ${
                active ? 'font-bold' : 'font-semibold'
              }`}
            >
              <NavCategoryIcon tab={item.id} size={24} active={active} />
              <span className="text-[11px] leading-tight tracking-[-0.01em] whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Overlays */}
      {showAddMed && (
        <AddMedicationModal
          demoMode={db.settings.demo_mode}
          apiBaseUrl={db.settings.api_base_url}
          onClose={() => setShowAddMed(false)}
          onSave={handleAddMedication}
        />
      )}

      {doubleIntakeCheck && (
        <DoubleIntakeDialog
          dose={doubleIntakeCheck.dose}
          minutesAgo={doubleIntakeCheck.minutesAgo}
          onCancel={() => setDoubleIntakeCheck(null)}
          onUndoTaken={() => {
            undoTaken(doubleIntakeCheck.dose);
            setDoubleIntakeCheck(null);
          }}
          onRecordExtraDose={() => {
            recordTaken(doubleIntakeCheck.dose, true);
            setDoubleIntakeCheck(null);
          }}
        />
      )}

      {showQuickAddSchedule && (
        <QuickAddScheduleModal
          existingMedications={db.medications}
          activeMemberId={activeMember.id}
          apiBaseUrl={db.settings.api_base_url}
          onSave={handleQuickAddSchedule}
          onClose={() => setShowQuickAddSchedule(false)}
        />
      )}

      {showAlarmSettings && (
        <AlarmSettingsModal
          settings={db.settings}
          previewDose={previewAlarmDose}
          onUpdateSettings={handleUpdateSettings}
          onPreviewFullScreen={(dose) => setAlarmDose(dose)}
          onClose={() => setShowAlarmSettings(false)}
        />
      )}

      {alarmDose && (
        <AlarmOverlay
          dose={alarmDose}
          voiceReadout={db.settings.voice_readout}
          alarmVoiceEnabled={db.settings.alarm_voice_enabled !== false}
          voiceEngine={db.settings.voice_engine}
          voicePreset={db.settings.voice_preset}
          speechRate={db.settings.speech_rate}
          alarmSound={db.settings.alarm_sound}
          alarmTheme={db.settings.alarm_theme}
          apiBaseUrl={db.settings.api_base_url}
          demoMode={db.settings.demo_mode}
          onConfirmTaken={() => {
            recordTaken(alarmDose, false);
            setAlarmDose(null);
          }}
          onSnooze={() => {
            handleSnoozeDose(alarmDose);
            setAlarmDose(null);
          }}
          onClose={() => setAlarmDose(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          db={db}
          activeMember={activeMember}
          detectedEmergency={geoEmergency}
          autoBackupStatus={autoBackupStatus}
          onAutoBackupUpdated={setAutoBackupStatus}
          onUpdateSettings={handleUpdateSettings}
          onUpdateRelativeShares={handleUpdateRelativeShares}
          onOpenSharedProfile={(snapshot) => {
            setShowSettings(false);
            setSharedProfileSnapshot(snapshot);
          }}
          onImportDatabase={(nextDb) => setDb(nextDb)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {sharedProfileSnapshot && (
        <SharedProfileViewerModal
          initialSnapshot={sharedProfileSnapshot}
          apiBaseUrl={db.settings.api_base_url}
          onClose={() => setSharedProfileSnapshot(null)}
        />
      )}
    </div>
  );
}
