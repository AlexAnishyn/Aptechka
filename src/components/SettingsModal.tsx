import React, { useEffect, useState } from 'react';
import {
  Check,
  Database,
  Download,
  HeartHandshake,
  Loader2,
  Moon,
  Palette,
  PhoneCall,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AptetchkaDatabase,
  FamilyMember,
  MemberAccessLevel,
  MemberRelation,
  ThemeStyle,
  UserProfile,
  VoicePresetId,
} from '../types/models';
import { sendCareTelegramAlert } from '../services/aiClient';
import { exportDatabaseJson, parseImportedDatabaseJson } from '../data/localDb';
import { ACCESS_LEVEL_LABELS, cleanTelHref, RELATION_LABELS } from './FamilySwitcher';
import { speakRussian, VOICE_PRESETS } from '../utils/voiceUtils';
import { clearTtsCache, getTtsCacheCount } from '../utils/ttsCache';
import {
  checkForAppUpdate,
  getAppVersionInfo,
  saveGithubRepoOverride,
  type UpdateCheckResult,
} from '../utils/appUpdate';

interface SettingsModalProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  onUpdateProfile: (profile: UserProfile) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onSelectMember: (memberId: string) => void;
  onAddMember: (member: Omit<FamilyMember, 'id' | 'created_at'>) => void;
  onUpdateMember: (memberId: string, patch: Partial<FamilyMember>) => void;
  onDeleteMember: (memberId: string) => void;
  onImportDatabase: (nextDb: AptetchkaDatabase) => void;
  onClose: () => void;
}

const STYLE_OPTIONS: Array<{
  id: ThemeStyle;
  name: string;
  tagline: string;
  desc: string;
  fontSample: string;
  previewRadius: string;
  previewBorder: string;
  swatches: [string, string, string, string];
}> = [
  {
    id: 'mosaic',
    name: 'Цветные блоки',
    tagline: 'Bento Mosaic · Nunito',
    desc: 'Каждый препарат в своём мягком цвете — блоки никогда не сливаются',
    fontSample: "'Nunito', sans-serif",
    previewRadius: '18px',
    previewBorder: '2px solid #9EC5EE',
    swatches: ['#FFF9EB', '#EDF6FF', '#ECFBF2', '#FFF0F2'],
  },
  {
    id: 'apple',
    name: 'Скандинавский чистый',
    tagline: 'Apple Health · Manrope',
    desc: 'Воздушные белые карточки, тонкие линии и спокойный синий акцент',
    fontSample: "'Manrope', sans-serif",
    previewRadius: '16px',
    previewBorder: '1px solid #CFDCEB',
    swatches: ['#F2F4F7', '#FFFFFF', '#0A7AFF', '#EBF4FF'],
  },
  {
    id: 'material',
    name: 'Material You',
    tagline: 'Google M3 · Шалфей',
    desc: 'Уютные округлые формы, кнопки-капсулы и мягкие природные оттенки',
    fontSample: "'Manrope', sans-serif",
    previewRadius: '22px',
    previewBorder: '1px solid #AED8C3',
    swatches: ['#F3F1EA', '#2B7857', '#DCEFE5', '#FAF0DC'],
  },
  {
    id: 'neobrutal',
    name: 'Необрутализм',
    tagline: 'Чёткие рамки · Rubik',
    desc: 'Жирные чёрные контуры, яркие цветные карточки и чёткие тени',
    fontSample: "'Rubik', sans-serif",
    previewRadius: '6px',
    previewBorder: '2.5px solid #18181B',
    swatches: ['#FEF08A', '#BAE6FD', '#FF6B35', '#18181B'],
  },
  {
    id: 'editorial',
    name: 'Классическая книга',
    tagline: 'Editorial · Lora Serif',
    desc: 'Книжный шрифт с засечками, тёплая бумага и строгие рамки',
    fontSample: "'Lora', Georgia, serif",
    previewRadius: '4px',
    previewBorder: '1.5px solid #CBBFA9',
    swatches: ['#F7F2E8', '#7F2D3A', '#FAF2E1', '#241C14'],
  },
  {
    id: 'contrast',
    name: 'Высокий контраст',
    tagline: 'WCAG AAA · Rubik',
    desc: 'Максимум чёткости и толстые границы для слабовидящих',
    fontSample: "'Rubik', sans-serif",
    previewRadius: '10px',
    previewBorder: '2.5px solid #000000',
    swatches: ['#FFFFFF', '#0047AB', '#FFF7D6', '#000000'],
  },
];

const SPEECH_SPEED_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0.85, label: 'Медленно (0.85×)' },
  { value: 0.98, label: 'Обычный (1.0×)' },
  { value: 1.15, label: 'Быстрее (1.15×)' },
];

const AVATAR_COLORS = ['#2E7D5B', '#3E6B99', '#9C532A', '#7A4E9E', '#C97A16', '#B23326'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  db,
  activeMember,
  onUpdateProfile,
  onUpdateSettings,
  onSelectMember,
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  onImportDatabase,
  onClose,
}) => {
  const [profile, setProfile] = useState<UserProfile>({
    name: activeMember.name,
    birth_year: activeMember.birth_year,
    chronic_conditions: activeMember.chronic_conditions,
    allergies: activeMember.allergies,
  });
  const [settings, setSettings] = useState<AppSettings>({
    ...db.settings,
    care: { ...db.settings.care },
  });

  // Quick Add Family Member form
  const [showAddMember, setShowAddMember] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRelation, setNewRelation] = useState<MemberRelation>('mother');
  const [newYear, setNewYear] = useState('1960');
  const [newPhone, setNewPhone] = useState('');
  const [newMyAccess, setNewMyAccess] = useState<MemberAccessLevel>('schedule');
  const [newChronic, setNewChronic] = useState('');
  const [newAllergy, setNewAllergy] = useState('');
  const [newColor, setNewColor] = useState(AVATAR_COLORS[1]);

  const [telegramStatus, setTelegramStatus] = useState<string | null>(null);
  const [sendingTg, setSendingTg] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiceTestState, setVoiceTestState] = useState<{
    id: VoicePresetId;
    phase: 'loading' | 'playing';
  } | null>(null);
  const [ttsCacheCount, setTtsCacheCount] = useState<number>(0);
  const appVersionInfo = getAppVersionInfo();
  const [githubRepoInput, setGithubRepoInput] = useState<string>(appVersionInfo.githubRepo);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    getTtsCacheCount().then(setTtsCacheCount).catch(() => {});
  }, []);

  const handleCheckAppUpdate = async () => {
    const savedRepo = saveGithubRepoOverride(githubRepoInput);
    if (savedRepo) {
      setGithubRepoInput(savedRepo);
    }
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate(savedRepo || githubRepoInput);
      setUpdateResult(res);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const applySettingLive = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    onUpdateSettings(next);
  };

  const handleSaveAll = () => {
    onUpdateProfile(profile);
    onUpdateSettings(settings);
    onClose();
  };

  const handleCreateFamilyMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || db.family_members.length >= 20) return;
    onAddMember({
      name: newName.trim(),
      relation: newRelation,
      birth_year: newYear ? Number(newYear) : null,
      phone: newPhone.trim() || undefined,
      my_access_granted_to_them: newMyAccess,
      their_access_granted_to_me: 'none',
      chronic_conditions: newChronic.trim(),
      allergies: newAllergy.trim(),
      avatar_color: newColor,
    });
    setNewName('');
    setNewPhone('');
    setNewChronic('');
    setNewAllergy('');
    setShowAddMember(false);
  };

  const handleTestVoice = (presetId?: VoicePresetId) => {
    const chosen = presetId || settings.voice_preset || 'kore_warm';
    setVoiceTestState({ id: chosen, phase: 'loading' });
    speakRussian(
      'Добрый день! В девять часов утра нужно принять одну белую круглую таблетку Амлодипина после завтрака.',
      {
        engine: settings.voice_engine,
        voicePreset: chosen,
        speechRate: settings.speech_rate || 0.95,
        apiBaseUrl: settings.api_base_url,
        onStart: () => {
          setVoiceTestState({ id: chosen, phase: 'playing' });
          getTtsCacheCount().then(setTtsCacheCount).catch(() => {});
        },
        onEnd: () => {
          setVoiceTestState((cur) => (cur?.id === chosen ? null : cur));
          getTtsCacheCount().then(setTtsCacheCount).catch(() => {});
        },
      },
    ).catch(() => {
      setVoiceTestState((cur) => (cur?.id === chosen ? null : cur));
    });
  };

  const handleClearTtsCache = async () => {
    await clearTtsCache();
    setTtsCacheCount(0);
  };

  const handleExportJson = () => {
    const json = exportDatabaseJson({ ...db, profile, settings });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aptechka-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsed = parseImportedDatabaseJson(reader.result);
      if (parsed.ok) {
        onImportDatabase(parsed.data);
        setProfile(parsed.data.profile);
        setSettings(parsed.data.settings);
        setImportStatus({ ok: true, text: 'Резервная копия успешно загружена!' });
      } else {
        setImportStatus({ ok: false, text: parsed.error });
      }
    };
    reader.readAsText(file);
  };

  const handleSendTestTelegram = async () => {
    setSendingTg(true);
    setTelegramStatus(null);
    const res = await sendCareTelegramAlert({
      botToken: settings.care.telegram_bot_token,
      chatId: settings.care.telegram_chat_id,
      text: `Аптечка (Режим заботы): тестовое сообщение от ${profile.name || 'пользователя'}. Оповещения о пропущенных приёмах подключены.`,
      apiBaseUrl: settings.api_base_url,
    });
    setSendingTg(false);
    if (res.ok) {
      setTelegramStatus('Тестовое оповещение успешно отправлено близкому в Telegram.');
    } else {
      setTelegramStatus(res.error || 'Не удалось отправить сообщение в Telegram.');
    }
  };

  const handleShareStatus = async () => {
    const activeCoursesCount = db.courses.filter(
      (c) => c.is_active && (!c.member_id || c.member_id === activeMember.id),
    ).length;
    const text = `Аптечка (${activeMember.name}): активных курсов — ${activeCoursesCount}, препаратов в домашней аптечке — ${db.medications.length}.`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Статус приёма лекарств', text });
      } else {
        await navigator.clipboard.writeText(text);
        setTelegramStatus('Сводка статуса скопирована — вставьте её в любой мессенджер.');
      }
    } catch {
      // cancelled
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
          <div>
            <h2 id="settings-title" className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              Настройки, темы и семья
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Данные и сжатые фото хранятся локально в IndexedDB на вашем устройстве.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Theme Mode & 6 World Visual Design Styles */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <Palette className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Оформление, шрифт и ночной режим (6 стилей)
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => applySettingLive({ theme_mode: 'light' })}
              aria-pressed={settings.theme_mode === 'light'}
              className={`app-btn min-h-[48px] px-4 border font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                settings.theme_mode === 'light'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
              }`}
            >
              <Sun className="w-4 h-4" />
              <span>Светлая тема</span>
            </button>
            <button
              type="button"
              onClick={() => applySettingLive({ theme_mode: 'dark' })}
              aria-pressed={settings.theme_mode === 'dark'}
              className={`app-btn min-h-[48px] px-4 border font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                settings.theme_mode === 'dark'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
              }`}
            >
              <Moon className="w-4 h-4" />
              <span>Ночная (тёмная)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STYLE_OPTIONS.map((st) => {
              const active = settings.theme_style === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => applySettingLive({ theme_style: st.id })}
                  aria-pressed={active}
                  className={`p-3.5 text-left transition-colors space-y-2 border-2 ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                  style={{ borderRadius: st.previewRadius }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className="block font-bold text-base text-[var(--text-primary)] leading-tight"
                        style={{ fontFamily: st.fontSample }}
                      >
                        {st.name}
                      </span>
                      <span className="block text-[11px] font-semibold text-[var(--accent-text)] mt-0.5">
                        {st.tagline}
                      </span>
                    </div>
                    {active && <Check className="w-5 h-5 text-[var(--accent-text)] shrink-0" />}
                  </div>

                  {/* Mini structural block & palette preview */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {st.swatches.map((hex, i) => (
                      <span
                        key={i}
                        className="h-5 flex-1"
                        style={{
                          backgroundColor: hex,
                          borderRadius: st.previewRadius === '22px' ? '999px' : st.previewRadius === '4px' ? '2px' : '6px',
                          border: st.previewBorder,
                        }}
                      />
                    ))}
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] leading-snug">{st.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Family Care Multi-Profile (up to 20 members) */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <Users className="w-5 h-5" />
              <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
                Члены семьи ({db.family_members.length} из 20)
              </h3>
            </div>
            {db.family_members.length < 20 && (
              <button
                type="button"
                onClick={() => setShowAddMember((v) => !v)}
                className="min-h-[38px] px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                <span>Добавить близкого</span>
              </button>
            )}
          </div>

          <p className="text-xs text-[var(--text-secondary)]">
            Укажите телефон каждого близкого для быстрого набора и выберите, какие ваши данные он может просматривать. Чужая медкарта видна только если близкий открыл к ней доступ.
          </p>

          <div className="space-y-3">
            {db.family_members.map((m) => {
              const isCurrent = m.id === activeMember.id;
              const isSelf = m.relation === 'self';
              return (
                <div
                  key={m.id}
                  className={`p-3.5 rounded-2xl border space-y-3 ${
                    isCurrent
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectMember(m.id);
                        setProfile({
                          name: m.name,
                          birth_year: m.birth_year,
                          chronic_conditions: m.chronic_conditions,
                          allergies: m.allergies,
                        });
                      }}
                      className="flex items-center gap-3 text-left flex-1 min-w-0"
                    >
                      <span
                        className="w-9 h-9 rounded-xl text-white font-display font-bold text-xs flex items-center justify-center shrink-0"
                        style={{ backgroundColor: m.avatar_color }}
                      >
                        {m.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[var(--text-primary)] truncate">
                          {m.name} {isCurrent ? '(выбран)' : ''}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {RELATION_LABELS[m.relation]}
                          {m.birth_year ? ` · ${m.birth_year} г.р.` : ''}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isSelf && m.phone && (
                        <a
                          href={cleanTelHref(m.phone)}
                          aria-label={`Набрать номер ${m.name}`}
                          className="min-h-[36px] px-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>Позвонить</span>
                        </a>
                      )}
                      {!isSelf && db.family_members.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteMember(m.id)}
                          aria-label={`Удалить профиль ${m.name}`}
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-soft)] shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {!isSelf && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[var(--border-soft)]">
                      <div>
                        <label
                          htmlFor={`member-phone-${m.id}`}
                          className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Телефон для звонка
                        </label>
                        <input
                          id={`member-phone-${m.id}`}
                          type="tel"
                          value={m.phone || ''}
                          onChange={(e) => onUpdateMember(m.id, { phone: e.target.value })}
                          placeholder="+7 (999) 000-00-00"
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-xs text-[var(--text-primary)]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`member-my-access-${m.id}`}
                          className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Мой доступ для них
                        </label>
                        <select
                          id={`member-my-access-${m.id}`}
                          value={m.my_access_granted_to_them || 'none'}
                          onChange={(e) =>
                            onUpdateMember(m.id, {
                              my_access_granted_to_them: e.target.value as MemberAccessLevel,
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {(['none', 'schedule', 'full_card'] as MemberAccessLevel[]).map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {ACCESS_LEVEL_LABELS[lvl]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`member-their-access-${m.id}`}
                          className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Их доступ для меня
                        </label>
                        <select
                          id={`member-their-access-${m.id}`}
                          value={m.their_access_granted_to_me || 'none'}
                          onChange={(e) =>
                            onUpdateMember(m.id, {
                              their_access_granted_to_me: e.target.value as MemberAccessLevel,
                            })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {(['none', 'schedule', 'full_card'] as MemberAccessLevel[]).map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {ACCESS_LEVEL_LABELS[lvl]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {showAddMember && (
            <form
              onSubmit={handleCreateFamilyMember}
              className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--accent)] p-4 space-y-3"
            >
              <p className="font-display font-bold text-sm text-[var(--text-primary)]">
                Новый профиль члена семьи
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Имя (например, Мама Елена)"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                />
                <select
                  value={newRelation}
                  onChange={(e) => setNewRelation(e.target.value as MemberRelation)}
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                >
                  {(Object.keys(RELATION_LABELS) as MemberRelation[])
                    .filter((rel) => rel !== 'self')
                    .map((rel) => (
                      <option key={rel} value={rel}>
                        {RELATION_LABELS[rel]}
                      </option>
                    ))}
                </select>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="Телефон (+7 999 000-00-00)"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                />
                <select
                  value={newMyAccess}
                  onChange={(e) => setNewMyAccess(e.target.value as MemberAccessLevel)}
                  aria-label="Мой доступ для этого члена семьи"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                >
                  <option value="none">Мой доступ: Не открывать</option>
                  <option value="schedule">Мой доступ: Только мой график</option>
                  <option value="full_card">Мой доступ: Полная медкарта</option>
                </select>
                <input
                  type="number"
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                  placeholder="Год рождения"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm font-mono-num text-[var(--text-primary)]"
                />
                <input
                  type="text"
                  value={newAllergy}
                  onChange={(e) => setNewAllergy(e.target.value)}
                  placeholder="Аллергии (необязательно)"
                  className="min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <input
                type="text"
                value={newChronic}
                onChange={(e) => setNewChronic(e.target.value)}
                placeholder="Хронические особенности (необязательно)"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {AVATAR_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewColor(hex)}
                      aria-label={`Цвет аватара ${hex}`}
                      className={`w-7 h-7 rounded-lg border-2 ${
                        newColor === hex ? 'border-[var(--text-primary)] scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold"
                >
                  Создать профиль
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 3. Active Member Health Profile */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
            Карточка выбранного профиля: {activeMember.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Имя и отчество
              </label>
              <input
                id="prof-name"
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="prof-year" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Год рождения
              </label>
              <input
                id="prof-year"
                type="number"
                value={profile.birth_year ?? ''}
                onChange={(e) =>
                  setProfile({
                    ...profile,
                    birth_year: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="prof-chronic" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Хронические особенности
              </label>
              <input
                id="prof-chronic"
                type="text"
                value={profile.chronic_conditions}
                onChange={(e) => setProfile({ ...profile, chronic_conditions: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="prof-allergy" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Аллергии и непереносимость
              </label>
              <input
                id="prof-allergy"
                type="text"
                value={profile.allergies}
                onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
          </div>
        </section>

        {/* 4. Accessibility, Natural Voice & Alarms */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
            Голос, шрифт и напоминания
          </h3>
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[var(--text-primary)]">Крупный режим (Senior Mode)</p>
                <p className="text-xs text-[var(--text-secondary)]">Увеличенный шрифт и высокие кнопки</p>
              </div>
              <input
                type="checkbox"
                checked={settings.senior_mode}
                onChange={(e) => applySettingLive({ senior_mode: e.target.checked })}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[var(--text-primary)]">Голосовая озвучка напоминаний</p>
                <p className="text-xs text-[var(--text-secondary)]">Зачитывает вслух название, цвет и форму таблетки</p>
              </div>
              <input
                type="checkbox"
                checked={settings.voice_readout}
                onChange={(e) => setSettings({ ...settings, voice_readout: e.target.checked })}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-[var(--text-primary)]">
                    Выбор естественного голоса озвучки (5 голосов)
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Нажмите на голос, чтобы выбрать его, или прослушайте живой пример.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTestVoice(settings.voice_preset)}
                  className="app-btn min-h-[38px] px-3.5 bg-[var(--accent)] text-[var(--accent-btn-text)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Прослушать выбранный</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applySettingLive({ voice_engine: 'ai_natural' })}
                  aria-pressed={settings.voice_engine === 'ai_natural'}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                    settings.voice_engine === 'ai_natural'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--text-secondary)]'
                  }`}
                >
                  Естественный ИИ-голос (онлайн + офлайн-резерв)
                </button>
                <button
                  type="button"
                  onClick={() => applySettingLive({ voice_engine: 'device_offline' })}
                  aria-pressed={settings.voice_engine === 'device_offline'}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                    settings.voice_engine === 'device_offline'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--text-secondary)]'
                  }`}
                >
                  Только офлайн-голос устройства (мгновенно)
                </button>
              </div>

              {/* 5 Natural Russian Voice Personas */}
              <div className="space-y-2" role="radiogroup" aria-label="Голос диктора">
                {VOICE_PRESETS.map((voice) => {
                  const selected = (settings.voice_preset || 'kore_warm') === voice.id;
                  const activePhase = voiceTestState?.id === voice.id ? voiceTestState.phase : null;
                  return (
                    <div
                      key={voice.id}
                      className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)]'
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => applySettingLive({ voice_preset: voice.id })}
                        className="flex-1 min-w-0 text-left flex items-center gap-2.5 py-0.5"
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-btn-text)]'
                              : 'border-[var(--border-strong)]'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] leading-tight">
                            {voice.name}{' '}
                            <span className="text-xs font-normal text-[var(--text-secondary)]">
                              · {voice.gender === 'female' ? 'женский' : 'мужской'}
                            </span>
                          </p>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                            {voice.tone}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTestVoice(voice.id)}
                        aria-label={`Прослушать голос ${voice.name}`}
                        className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                          activePhase
                            ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--accent-text)] border-[var(--border-soft)]'
                        }`}
                      >
                        {activePhase === 'loading' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {activePhase === 'loading'
                            ? 'Загрузка...'
                            : activePhase === 'playing'
                              ? 'Звучит...'
                              : 'Проба'}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Speech Rate Selector */}
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Темп речи:</p>
                <div className="grid grid-cols-3 gap-2">
                  {SPEECH_SPEED_OPTIONS.map((sp) => {
                    const active = Math.abs((settings.speech_rate || 0.95) - sp.value) < 0.06;
                    return (
                      <button
                        key={sp.value}
                        type="button"
                        onClick={() => applySettingLive({ speech_rate: sp.value })}
                        aria-pressed={active}
                        className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                            : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        {sp.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Local Offline Voice Cache */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)] text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>
                    Офлайн-кэш голосов в памяти: <strong className="text-[var(--text-primary)]">{ttsCacheCount}</strong> фраз
                  </span>
                </span>
                {ttsCacheCount > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTtsCache}
                    className="text-xs font-semibold text-[var(--danger-text)] hover:underline"
                  >
                    Очистить кэш
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[var(--text-primary)]">Полноэкранный будильник</p>
                <p className="text-xs text-[var(--text-secondary)]">Точные нативные уведомления Android и усиленный сигнал</p>
              </div>
              <input
                type="checkbox"
                checked={settings.fullscreen_alarm_override}
                onChange={(e) =>
                  setSettings({ ...settings, fullscreen_alarm_override: e.target.checked })
                }
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="low-stock" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Порог малого остатка (шт.)
              </label>
              <input
                id="low-stock"
                type="number"
                min={1}
                value={settings.low_stock_threshold}
                onChange={(e) =>
                  setSettings({ ...settings, low_stock_threshold: Math.max(1, Number(e.target.value)) })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="exp-days" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Предупреждать о сроке (дней)
              </label>
              <input
                id="exp-days"
                type="number"
                min={7}
                value={settings.expiry_warning_days}
                onChange={(e) =>
                  setSettings({ ...settings, expiry_warning_days: Math.max(7, Number(e.target.value)) })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
          </div>
        </section>

        {/* 5. Care Mode & Emergency Medical Service */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <HeartHandshake className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Экстренная медслужба и связь с близким
            </h3>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--danger-soft)] border border-[var(--danger-border)] space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div>
                <label htmlFor="emergency-phone" className="block text-xs font-bold text-[var(--danger-text)] mb-1">
                  Номер скорой медицинской помощи
                </label>
                <input
                  id="emergency-phone"
                  type="tel"
                  value={settings.care.emergency_phone || '103'}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      care: { ...settings.care, emergency_phone: e.target.value },
                    })
                  }
                  placeholder="103"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--danger-border)] font-mono-num font-bold text-[var(--text-primary)]"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={cleanTelHref(settings.care.emergency_phone || '103')}
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--danger)] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Набрать {settings.care.emergency_phone || '103'}</span>
                </a>
                <a
                  href="tel:112"
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--danger-border)] text-[var(--danger-text)] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>112</span>
                </a>
              </div>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Нажатие подставляет номер прямо в набор телефона — вам останется лишь нажать «Позвонить».
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="care-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Имя близкого человека
              </label>
              <input
                id="care-name"
                type="text"
                value={settings.care.contact_name}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, contact_name: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="care-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Телефон для быстрого звонка
              </label>
              <input
                id="care-phone"
                type="tel"
                value={settings.care.contact_phone}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, contact_phone: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="tg-token" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Telegram Bot Token (необязательно)
              </label>
              <input
                id="tg-token"
                type="password"
                value={settings.care.telegram_bot_token}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, telegram_bot_token: e.target.value },
                  })
                }
                placeholder="Для авто-оповещения при пропуске"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="tg-chat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Telegram Chat ID родственника
              </label>
              <input
                id="tg-chat"
                type="text"
                value={settings.care.telegram_chat_id}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, telegram_chat_id: e.target.value },
                  })
                }
                placeholder="Например: 123456789"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {settings.care.contact_phone && (
              <a
                href={cleanTelHref(settings.care.contact_phone)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Позвонить близкому</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleShareStatus}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)] text-sm font-semibold inline-flex items-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              <span>Отправить сводку в мессенджер</span>
            </button>
            {settings.care.telegram_bot_token && settings.care.telegram_chat_id && (
              <button
                type="button"
                disabled={sendingTg}
                onClick={handleSendTestTelegram}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-sm font-semibold inline-flex items-center gap-2"
              >
                {sendingTg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Тест в Telegram</span>
              </button>
            )}
          </div>
          {telegramStatus && <p className="text-sm text-[var(--accent-text)] font-medium">{telegramStatus}</p>}
        </section>

        {/* 6. JSON Backup Export / Import */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
            Экспорт и импорт аптечки (JSON)
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            Родственник может настроить курсы на своём телефоне, выгрузить один файл JSON и переслать его для быстрой загрузки.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Скачать резервную копию (JSON)</span>
            </button>
            <label className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Загрузить из JSON</span>
              <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </label>
          </div>
          {importStatus && (
            <p className={`text-sm font-medium ${importStatus.ok ? 'text-[var(--accent-text)]' : 'text-[var(--danger-text)]'}`}>
              {importStatus.text}
            </p>
          )}
        </section>

        {/* 7. Seamless Android APK Update Checker */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Обновление приложения
            </h3>
            <span className="text-xs font-mono-num font-semibold px-2.5 py-1 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-secondary)]">
              Версия {appVersionInfo.version}
            </span>
          </div>
          <p className="text-sm text-[var(--text-secondary)]">
            Сборки APK подписываются постоянным ключом — новые версии устанавливаются прямо поверх старой без удаления приложения и с сохранением всех данных.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={githubRepoInput}
              onChange={(e) => setGithubRepoInput(e.target.value)}
              placeholder="GitHub-репозиторий (например, user/aptechka)"
              aria-label="Адрес GitHub-репозитория для проверки обновлений"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
            />
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckAppUpdate}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              {checkingUpdate ? (
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
              ) : (
                <RefreshCw className="w-4 h-4 text-[var(--accent-text)]" />
              )}
              <span>Проверить обновления</span>
            </button>
          </div>
          {updateResult && (
            <div
              className={`rounded-xl p-3 border text-sm space-y-2.5 ${
                updateResult.status === 'update_available'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
              }`}
            >
              <p className="font-medium">{updateResult.message}</p>
              <div className="flex flex-wrap gap-2">
                {updateResult.status === 'update_available' && updateResult.downloadUrl && (
                  <a
                    href={updateResult.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Скачать и обновить до {updateResult.latestVersion}</span>
                  </a>
                )}
                {updateResult.releaseUrl && (
                  <a
                    href={updateResult.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-primary)] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Открыть страницу релизов</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </section>

        <div className="flex justify-end gap-3 pt-3 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] font-semibold"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold"
          >
            Сохранить настройки
          </button>
        </div>
      </div>
    </div>
  );
};
