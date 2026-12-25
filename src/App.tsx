import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  ClipboardList,
  MessageSquareHeart,
  Package,
  Settings,
} from 'lucide-react';
import type {
  AppSettings,
  AptetchkaDatabase,
  Course,
  HealthDiaryEntry,
  Medication,
  PrescribedItemDraft,
  ScheduledDoseItem,
  UserProfile,
} from './types/models';
import {
  createEmptyDatabase,
  createSeedDatabase,
  loadDatabase,
  saveDatabase,
} from './data/localDb';
import { evaluateMedicationSafety } from './utils/safetyEngine';
import { checkDoubleIntakeRisk, toIsoDate } from './utils/scheduleEngine';
import { TodayScreen } from './screens/TodayScreen';
import { PharmacyScreen } from './screens/PharmacyScreen';
import { RecipesScreen } from './screens/RecipesScreen';
import { AssistantScreen } from './screens/AssistantScreen';
import { OnboardingModal } from './components/OnboardingModal';
import { AddMedicationModal } from './components/AddMedicationModal';
import { DoubleIntakeDialog } from './components/DoubleIntakeDialog';
import { AlarmOverlay } from './components/AlarmOverlay';
import { SettingsModal } from './components/SettingsModal';

type TabId = 'today' | 'pharmacy' | 'recipes' | 'assistant';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'today', label: 'Сегодня', icon: CalendarCheck2 },
  { id: 'pharmacy', label: 'Аптечка', icon: Package },
  { id: 'recipes', label: 'Рецепты', icon: ClipboardList },
  { id: 'assistant', label: 'Помощник', icon: MessageSquareHeart },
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
  const [showSettings, setShowSettings] = useState(false);
  const [alarmDose, setAlarmDose] = useState<ScheduledDoseItem | null>(null);
  const [doubleIntakeCheck, setDoubleIntakeCheck] = useState<{
    dose: ScheduledDoseItem;
    minutesAgo: number;
  } | null>(null);

  useEffect(() => {
    if (db) {
      saveDatabase(db);
    }
  }, [db]);

  const safetyAlerts = useMemo(() => {
    if (!db) return [];
    const activeMeds = db.courses
      .filter((c) => c.is_active)
      .map((c) => db.medications.find((m) => m.id === c.medication_id))
      .filter((m): m is Medication => Boolean(m));
    return evaluateMedicationSafety(activeMeds);
  }, [db]);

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
    setDb((prev) => {
      if (!prev) return prev;
      const nowIso = new Date().toISOString();
      const existingIdx = prev.intake_logs.findIndex(
        (l) => l.course_id === dose.course.id && l.scheduled_at === dose.scheduled_at,
      );

      const nextLogs = [...prev.intake_logs];
      if (isExtraDose) {
        nextLogs.push({
          id: `log-extra-${Date.now()}`,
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
          course_id: dose.course.id,
          medication_id: dose.medication.id,
          scheduled_at: dose.scheduled_at,
          taken_at: nowIso,
          status: 'taken',
        });
      }

      const nextMeds = prev.medications.map((m) =>
        m.id === dose.medication.id
          ? { ...m, quantity_current: Math.max(0, m.quantity_current - dose.course.dose_amount) }
          : m,
      );

      return { ...prev, intake_logs: nextLogs, medications: nextMeds };
    });
  };

  const undoTaken = (dose: ScheduledDoseItem) => {
    setDb((prev) => {
      if (!prev) return prev;
      const nextLogs = prev.intake_logs.filter(
        (l) => !(l.course_id === dose.course.id && l.scheduled_at === dose.scheduled_at),
      );
      const nextMeds = prev.medications.map((m) =>
        m.id === dose.medication.id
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

  const handleSnoozeDose = (dose: ScheduledDoseItem) => {
    const target = new Date(Date.now() + 15 * 60_000);
    const hhmm = target.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    setDb((prev) => {
      if (!prev) return prev;
      const existingIdx = prev.intake_logs.findIndex(
        (l) => l.course_id === dose.course.id && l.scheduled_at === dose.scheduled_at,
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

  const handleAddCourse = (courseInput: Omit<Course, 'id'>) => {
    const newCourse: Course = { ...courseInput, id: `course-${Date.now()}` };
    setDb((prev) => (prev ? { ...prev, courses: [newCourse, ...prev.courses] } : prev));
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
  }) => {
    setDb((prev) => {
      if (!prev) return prev;
      const rxId = `rx-${Date.now()}`;
      const todayStr = toIsoDate(new Date());
      const newMedications = [...prev.medications];
      const newCourses = [...prev.courses];

      for (const item of payload.items) {
        let med = newMedications.find(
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
            quantity_current: item.times_per_day * item.duration_days,
            quantity_total: item.times_per_day * item.duration_days,
            unit: item.name.toLowerCase().includes('капл') ? 'флак.' : 'табл.',
            expiry_date: '2028-01-01',
            indications: 'Назначено врачом по рецепту',
            simple_guide: {
              purpose: `Назначено врачом (${payload.doctorInfo}).`,
              with_food: `Режим приёма: ${item.dose_text}.`,
              avoid: 'Соблюдайте длительность курса и не пропускайте приёмы.',
              see_doctor: 'При появлении сыпи или ухудшении самочувствия.',
            },
            created_at: new Date().toISOString(),
          };
          newMedications.unshift(med);
        }

        const endDt = new Date();
        endDt.setDate(endDt.getDate() + Math.max(1, item.duration_days) - 1);
        newCourses.unshift({
          id: `course-rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          medication_id: med.id,
          prescription_id: rxId,
          dose_amount: 1,
          dose_text: item.dose_text || '1 приём',
          meal_relation: item.meal_relation,
          times: item.suggested_times.length > 0 ? item.suggested_times : ['09:00'],
          days_of_week: [1, 2, 3, 4, 5, 6, 7],
          start_date: todayStr,
          end_date: toIsoDate(endDt),
          is_critical: false,
          is_active: true,
        });
      }

      const newRx = {
        id: rxId,
        title: `Рецепт (${payload.items.map((i) => i.name).slice(0, 2).join(', ')})`,
        doctor_info: payload.doctorInfo,
        date_issued: payload.dateIssued,
        image_path: payload.imageSrc,
        notes: payload.notes,
        created_at: new Date().toISOString(),
      };

      return {
        ...prev,
        medications: newMedications,
        courses: newCourses,
        prescriptions: [newRx, ...prev.prescriptions],
      };
    });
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
            role: 'user',
            content: userText,
            has_warning: false,
            created_at: nowIso,
          },
          {
            id: `a-${Date.now() + 1}`,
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
          { ...entryInput, id: `diary-${Date.now()}` },
          ...prev.health_diary,
        ],
      };
    });
  };

  const handleUpdateProfile = (profile: UserProfile) => {
    setDb((prev) => (prev ? { ...prev, profile } : prev));
  };

  const handleUpdateSettings = (settings: AppSettings) => {
    setDb((prev) => (prev ? { ...prev, settings } : prev));
  };

  return (
    <div className={`min-h-screen bg-[#FAF8F5] text-[#1C2421] ${db.settings.senior_mode ? 'senior-mode' : ''}`}>
      {/* Top Bar: 3-Zone Contract on Desktop, Compact 52px Bar on Mobile */}
      <header className="sticky top-0 z-30 h-[56px] lg:h-[64px] bg-white/95 backdrop-blur-md border-b border-[#E6E1D8]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('today');
            }}
            className="font-display text-xl font-extrabold tracking-tight text-[#1C2421] whitespace-nowrap shrink-0"
          >
            Аптечка
          </a>

          <nav className="hidden lg:flex items-center gap-7" aria-label="Основная навигация">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-[#2E7D5B] border-[#2E7D5B]'
                      : 'text-[#52605A] border-transparent hover:text-[#1C2421]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="Настройки и режим заботы"
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-sm font-semibold text-[#1C2421] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4 text-[#2E7D5B]" />
            <span>Настройки</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 lg:pb-10">
        {activeTab === 'today' && (
          <TodayScreen
            db={db}
            safetyAlerts={safetyAlerts}
            onTakeDose={handleTakeDoseClick}
            onSnoozeDose={handleSnoozeDose}
            onToggleSeniorMode={() =>
              setDb((prev) =>
                prev
                  ? {
                      ...prev,
                      settings: { ...prev.settings, senior_mode: !prev.settings.senior_mode },
                    }
                  : prev,
              )
            }
            onTestAlarm={(dose) => setAlarmDose(dose)}
            onGoToRecipes={() => setActiveTab('recipes')}
          />
        )}

        {activeTab === 'pharmacy' && (
          <PharmacyScreen
            db={db}
            onOpenAddModal={() => setShowAddMed(true)}
            onAdjustQuantity={handleAdjustQuantity}
            onDeleteMedication={handleDeleteMedication}
          />
        )}

        {activeTab === 'recipes' && (
          <RecipesScreen
            db={db}
            onAddCourse={handleAddCourse}
            onToggleCourseActive={handleToggleCourseActive}
            onDeleteCourse={handleDeleteCourse}
            onConfirmPrescription={handleConfirmPrescription}
          />
        )}

        {activeTab === 'assistant' && (
          <AssistantScreen
            db={db}
            safetyAlerts={safetyAlerts}
            onAppendMessages={handleAppendMessages}
            onAddDiaryEntry={handleAddDiaryEntry}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom 4-Tab Bar (strictly 4 large tabs) */}
      <nav
        aria-label="Нижняя навигация"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#E6E1D8] grid grid-cols-4 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#2E7D5B]' : 'text-[#52605A]'
              }`}
            >
              <Icon className="w-[22px] h-[22px]" />
              <span className="text-[11px] font-semibold whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Overlays */}
      {showAddMed && (
        <AddMedicationModal
          demoMode={db.settings.demo_mode}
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

      {alarmDose && (
        <AlarmOverlay
          dose={alarmDose}
          voiceReadout={db.settings.voice_readout}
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
          onUpdateProfile={handleUpdateProfile}
          onUpdateSettings={handleUpdateSettings}
          onImportDatabase={(nextDb) => setDb(nextDb)}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
