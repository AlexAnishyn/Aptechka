import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  ExternalLink,
  FolderOpen,
  HeartHandshake,
  Loader2,
  MessageCircle,
  Moon,
  Palette,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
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
  PreferredMessenger,
  RelativeSectionPermissions,
  RelativeShareGrant,
  SectionAccessLevel,
  SharedProfileSnapshot,
  ThemeStyle,
  VoicePresetId,
} from '../types/models';
import { parseImportedDatabaseJson } from '../data/localDb';
import { speakRussian, VOICE_PRESETS } from '../utils/voiceUtils';
import { clearTtsCache, getTtsCacheCount } from '../utils/ttsCache';
import {
  ACCESS_LEVEL_LABELS,
  buildSharedSnapshotForRelative,
  DEFAULT_RELATIVE_PERMISSIONS,
  fetchSharedProfileByCode,
  generateInviteCode,
  publishRelativeShare,
  SECTION_SHARE_META,
} from '../utils/relativeShare';
import type { EmergencyCountryInfo } from '../utils/emergencyGeo';
import { buildMessengerLinks, getPreferredMessengerUrl } from '../utils/messengerLinks';
import {
  fetchAutoBackupFileContent,
  fetchAutoBackupStatus,
  formatBackupBytes,
  getChosenLocalFolderName,
  isLocalFolderPickerSupported,
  openAutoBackupFolder,
  performAutoBackup,
  pickCustomSafeBackupFolder,
  type AutoBackupFileEntry,
  type AutoBackupStatus,
} from '../utils/autoBackup';

interface SettingsModalProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  detectedEmergency?: EmergencyCountryInfo | null;
  autoBackupStatus?: AutoBackupStatus | null;
  onAutoBackupUpdated?: (status: AutoBackupStatus) => void;
  onUpdateSettings: (settings: AppSettings) => void;
  onUpdateRelativeShares: (shares: RelativeShareGrant[]) => void;
  onOpenSharedProfile: (snapshot: SharedProfileSnapshot) => void;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  db,
  activeMember,
  detectedEmergency,
  autoBackupStatus,
  onAutoBackupUpdated,
  onUpdateSettings,
  onUpdateRelativeShares,
  onOpenSharedProfile,
  onImportDatabase,
  onClose,
}) => {
  const [settings, setSettings] = useState<AppSettings>({
    ...db.settings,
    care: {
      ...db.settings.care,
      preferred_messenger: db.settings.care.preferred_messenger || 'whatsapp',
    },
  });

  const [contactStatus, setContactStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiceTestState, setVoiceTestState] = useState<{
    id: VoicePresetId;
    phase: 'loading' | 'playing';
  } | null>(null);
  const [ttsCacheCount, setTtsCacheCount] = useState<number>(0);

  // Safe-folder automatic backup state
  const [backupInfo, setBackupInfo] = useState<AutoBackupStatus | null>(autoBackupStatus || null);
  const [backupFolderOpen, setBackupFolderOpen] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoringFileName, setRestoringFileName] = useState<string | null>(null);
  const [chosenLocalFolder, setChosenLocalFolder] = useState<string | null>(() =>
    getChosenLocalFolderName(),
  );

  // Relative granular access sharing state
  const [shares, setShares] = useState<RelativeShareGrant[]>(() => db.relative_shares || []);
  const [relName, setRelName] = useState('');
  const [relRelation, setRelRelation] = useState('Дочь');
  const [relPhone, setRelPhone] = useState('');
  const [relPerms, setRelPerms] = useState<RelativeSectionPermissions>({
    ...DEFAULT_RELATIVE_PERMISSIONS,
  });
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [syncingShareId, setSyncingShareId] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  useEffect(() => {
    getTtsCacheCount().then(setTtsCacheCount).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    fetchAutoBackupStatus(settings.api_base_url)
      .then((status) => {
        if (!active || !status) return;
        setBackupInfo(status);
        onAutoBackupUpdated?.(status);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settings.api_base_url]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleAddRelativeShare = async () => {
    const cleanName = relName.trim();
    if (!cleanName) {
      setShareFeedback('Укажите имя родственника или близкого.');
      return;
    }
    const newGrant: RelativeShareGrant = {
      id: `share-${Date.now()}`,
      name: cleanName,
      relation: relRelation.trim() || 'Близкий',
      phone: relPhone.trim() || undefined,
      invite_code: generateInviteCode(),
      permissions: { ...relPerms },
      created_at: new Date().toISOString(),
    };
    const nextShares = [newGrant, ...shares];
    setShares(nextShares);
    onUpdateRelativeShares(nextShares);
    setRelName('');
    setRelPhone('');
    setSyncingShareId(newGrant.id);
    const snapshot = buildSharedSnapshotForRelative({ ...db, relative_shares: nextShares }, newGrant);
    const res = await publishRelativeShare(snapshot, settings.api_base_url);
    setSyncingShareId(null);
    if (res.ok) {
      const synced = nextShares.map((g) =>
        g.id === newGrant.id ? { ...g, last_synced_at: new Date().toISOString() } : g,
      );
      setShares(synced);
      onUpdateRelativeShares(synced);
      setShareFeedback(
        `Доступ для «${cleanName}» создан! Передайте код ${newGrant.invite_code} для входа в Aptechka.`,
      );
    } else {
      setShareFeedback(`Доступ сохранён локально (код ${newGrant.invite_code}). ${res.error || ''}`);
    }
  };

  const handleChangeGrantPerm = async (
    grantId: string,
    section: keyof RelativeSectionPermissions,
    level: SectionAccessLevel,
  ) => {
    const nextShares = shares.map((g) =>
      g.id === grantId
        ? { ...g, permissions: { ...g.permissions, [section]: level } }
        : g,
    );
    setShares(nextShares);
    onUpdateRelativeShares(nextShares);
    const updated = nextShares.find((g) => g.id === grantId);
    if (updated) {
      setSyncingShareId(grantId);
      const snapshot = buildSharedSnapshotForRelative({ ...db, relative_shares: nextShares }, updated);
      await publishRelativeShare(snapshot, settings.api_base_url);
      setSyncingShareId(null);
      setShareFeedback(`Права доступа для «${updated.name}» обновлены.`);
    }
  };

  const handleDeleteGrant = (grantId: string) => {
    const nextShares = shares.filter((g) => g.id !== grantId);
    setShares(nextShares);
    onUpdateRelativeShares(nextShares);
    setShareFeedback('Родственник удалён из списка доступа.');
  };

  const handleCopyInviteCode = async (grant: RelativeShareGrant) => {
    const shareUrl = `${window.location.origin}/?autostart=1&share=${encodeURIComponent(grant.invite_code)}`;
    const text = `Aptechka — доступ к профилю (${activeMember.name || 'близкого'}). Код: ${grant.invite_code} · Ссылка: ${shareUrl}`;
    try {
      await navigator.clipboard.writeText(text);
      setShareFeedback(`Код ${grant.invite_code} и ссылка скопированы — отправьте их «${grant.name}».`);
    } catch {
      setShareFeedback(`Код доступа для «${grant.name}»: ${grant.invite_code}`);
    }
  };

  const handleOpenByCode = async (overrideCode?: string) => {
    const code = (overrideCode ?? joinCodeInput).trim().toUpperCase();
    if (!code) {
      setShareFeedback('Введите код доступа, который вам прислал близкий.');
      return;
    }
    setJoiningCode(true);
    setShareFeedback(null);
    const res = await fetchSharedProfileByCode(code, settings.api_base_url);
    setJoiningCode(false);
    if (res.ok) {
      onOpenSharedProfile(res.snapshot);
    } else {
      setShareFeedback(res.error);
    }
  };

  const applySettingLive = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    onUpdateSettings(next);
  };

  const handleSaveAll = () => {
    onUpdateSettings(settings);
    onClose();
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

  const handleSaveBackupNow = async () => {
    setBackupBusy(true);
    setImportStatus(null);
    const saved = await performAutoBackup({ ...db, settings }, settings.api_base_url);
    setBackupBusy(false);
    if (saved) {
      setBackupInfo(saved);
      onAutoBackupUpdated?.(saved);
      setImportStatus({
        ok: true,
        text: `Копия сохранена в безопасную папку: ${saved.latestFileName} (${formatBackupBytes(saved.sizeBytes)}).`,
      });
    } else {
      setImportStatus({ ok: false, text: 'Не удалось записать автобэкап в файловую систему.' });
    }
  };

  const handleOpenBackupFolder = async () => {
    setBackupBusy(true);
    const res = await openAutoBackupFolder(settings.api_base_url);
    setBackupBusy(false);
    setBackupFolderOpen(true);
    if (res.ok) {
      setBackupInfo((prev) => ({
        ok: true,
        folderPath: res.folderPath,
        latestFilePath: prev?.latestFilePath || `${res.folderPath}/aptechka-autobackup-latest.json`,
        latestFileName: prev?.latestFileName || 'aptechka-autobackup-latest.json',
        savedAt: res.files[0]?.modifiedAt || prev?.savedAt || new Date().toISOString(),
        sizeBytes: res.files[0]?.sizeBytes || prev?.sizeBytes || 0,
        files: res.files,
        locationKind: prev?.locationKind || 'safe_server_folder',
      }));
      setImportStatus({
        ok: true,
        text: res.openedExternally
          ? `Папка открыта в проводнике: ${res.folderPath}`
          : `Папка безопасных бэкапов: ${res.folderPath}`,
      });
    } else {
      setImportStatus({ ok: false, text: res.error });
    }
  };

  const handleCopyBackupPath = async () => {
    const pathToCopy = backupInfo?.folderPath || '~/.aptechka-backups';
    try {
      await navigator.clipboard.writeText(pathToCopy);
      setImportStatus({ ok: true, text: `Путь к папке скопирован: ${pathToCopy}` });
    } catch {
      setImportStatus({ ok: true, text: `Путь к папке: ${pathToCopy}` });
    }
  };

  const handlePickLocalFolder = async () => {
    setBackupBusy(true);
    const res = await pickCustomSafeBackupFolder({ ...db, settings });
    setBackupBusy(false);
    if (res.ok) {
      setChosenLocalFolder(res.folderName);
      setImportStatus({
        ok: true,
        text: `Дополнительное автосохранение подключено к папке «${res.folderName}».`,
      });
    } else {
      setImportStatus({ ok: false, text: res.error });
    }
  };

  const handleRestoreFromBackupFile = async (entry: AutoBackupFileEntry) => {
    setRestoringFileName(entry.name);
    const res = await fetchAutoBackupFileContent(entry.name, settings.api_base_url);
    setRestoringFileName(null);
    if (!res.ok) {
      setImportStatus({ ok: false, text: res.error });
      return;
    }
    const parsed = parseImportedDatabaseJson(res.jsonText);
    if (parsed.ok) {
      onImportDatabase(parsed.data);
      setSettings(parsed.data.settings);
      setImportStatus({
        ok: true,
        text: `Данные восстановлены из файла ${entry.name}!`,
      });
    } else {
      setImportStatus({ ok: false, text: parsed.error });
    }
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
        setSettings(parsed.data.settings);
        setImportStatus({ ok: true, text: 'Резервная копия успешно загружена!' });
      } else {
        setImportStatus({ ok: false, text: parsed.error });
      }
    };
    reader.readAsText(file);
  };

  const activeCoursesCount = db.courses.filter((c) => c.is_active).length;
  const pharmacyCount = db.medications.filter((m) => m.in_pharmacy !== false).length;
  const statusSummaryText = `Aptechka${activeMember.name ? ` (${activeMember.name})` : ''}: активных курсов — ${activeCoursesCount}, средств в домашней аптечке — ${pharmacyCount}.`;
  const messengerLinks = buildMessengerLinks(settings.care.contact_phone, statusSummaryText);

  const handleShareStatus = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Статус приёма Aptechka', text: statusSummaryText });
      } else {
        await navigator.clipboard.writeText(statusSummaryText);
        setContactStatus('Сводка статуса скопирована — можете вставить её в любой мессенджер.');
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
              Настройки
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Оформление, голос, контакты помощи и резервные копии. Личные данные меняются во вкладке «Здоровье».
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Appearance: Theme Mode, Large Font & 6 World Visual Design Styles */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <Palette className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Оформление, шрифт и ночной режим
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

          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
            <div>
              <p className="font-semibold text-sm text-[var(--text-primary)]">Крупный шрифт</p>
              <p className="text-xs text-[var(--text-secondary)]">Увеличенный текст и высокие кнопки на всех экранах</p>
            </div>
            <input
              type="checkbox"
              checked={settings.senior_mode}
              onChange={(e) => applySettingLive({ senior_mode: e.target.checked })}
              className="w-5 h-5 accent-[var(--accent)]"
            />
          </label>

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

        {/* 2. Natural Voice & Alarms */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
            Голос, напоминания и запасы
          </h3>
          <div className="space-y-2.5">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] cursor-pointer">
              <div>
                <p className="font-semibold text-sm text-[var(--text-primary)]">Голосовая озвучка напоминаний</p>
                <p className="text-xs text-[var(--text-secondary)]">Зачитывает вслух название, цвет и форму средства</p>
              </div>
              <input
                type="checkbox"
                checked={settings.voice_readout}
                onChange={(e) => setSettings({ ...settings, voice_readout: e.target.checked })}
                className="w-5 h-5 accent-[var(--accent)]"
              />
            </label>

            <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-3.5">
              <div>
                <p className="font-semibold text-sm text-[var(--text-primary)]">
                  Выбор голоса озвучки (5 голосов)
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Нажмите на голос, чтобы выбрать его, или кнопку «Проба» справа для прослушивания.
                </p>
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
                  Естественный голос (онлайн + офлайн-резерв)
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

        {/* 3. Emergency Number & Trusted Contact (Symmetric 2x2 Grid + Automatic Messengers by Phone) */}
        <section className="space-y-3.5 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <HeartHandshake className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Контакты для быстрого вызова и оповещений
            </h3>
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Экстренный номер определяется автоматически по стране (IP
            {detectedEmergency?.countryName && detectedEmergency.countryName !== 'Международный'
              ? `: ${detectedEmergency.countryName} — ${detectedEmergency.emergencyNumber}`
              : ': 112'}
            ). Укажите телефон близкого — Telegram, WhatsApp и Viber подключатся по нему автоматически.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col">
              <label htmlFor="care-name" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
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
                placeholder="Например: Елена (дочь)"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="care-phone" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Телефон близкого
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
                placeholder="+7 (999) 000-00-00"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex flex-col">
              <label htmlFor="emergency-phone" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Экстренный номер (пусто = авто по IP)
              </label>
              <input
                id="emergency-phone"
                type="tel"
                value={settings.care.emergency_phone || ''}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    care: { ...settings.care, emergency_phone: e.target.value },
                  })
                }
                placeholder={`Авто (${detectedEmergency?.emergencyNumber || '112'})`}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num font-bold text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="flex flex-col">
              <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                Основной мессенджер по номеру
              </span>
              <div
                className="grid grid-cols-3 gap-1.5 min-h-[46px] p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]"
                role="radiogroup"
                aria-label="Основной мессенджер"
              >
                {(
                  [
                    { id: 'telegram', label: 'Telegram' },
                    { id: 'whatsapp', label: 'WhatsApp' },
                    { id: 'viber', label: 'Viber' },
                  ] as Array<{ id: PreferredMessenger; label: string }>
                ).map((item) => {
                  const selected = (settings.care.preferred_messenger || 'whatsapp') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        setSettings({
                          ...settings,
                          care: { ...settings.care, preferred_messenger: item.id },
                        })
                      }
                      className={`rounded-lg text-xs font-bold transition-colors ${
                        selected
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {messengerLinks.isValid ? (
            <div className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <MessageCircle className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Авто-мессенджеры для номера {messengerLinks.formattedIntl}</span>
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Нажмите, чтобы сразу написать
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <a
                  href={messengerLinks.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3 rounded-xl bg-[#229ED9]/12 hover:bg-[#229ED9]/20 border border-[#229ED9]/35 text-[#0E74A6] dark:text-[#7DD3FC] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Telegram</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
                <a
                  href={messengerLinks.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3 rounded-xl bg-[#25D366]/14 hover:bg-[#25D366]/22 border border-[#25D366]/40 text-[#15803D] dark:text-[#86EFAC] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>WhatsApp</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
                <a
                  href={messengerLinks.viberUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3 rounded-xl bg-[#7360F2]/14 hover:bg-[#7360F2]/22 border border-[#7360F2]/35 text-[#5B46E8] dark:text-[#C4B5FD] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Viber</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </a>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">
              Введите телефон близкого выше, чтобы появились быстрые кнопки Telegram, WhatsApp и Viber.
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            {messengerLinks.isValid ? (
              <a
                href={getPreferredMessengerUrl(
                  settings.care.contact_phone,
                  settings.care.preferred_messenger || 'whatsapp',
                  statusSummaryText,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--bg-surface-hover)] border border-[var(--accent-border)] text-[var(--accent-text)] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  Отправить сводку в{' '}
                  {(settings.care.preferred_messenger || 'whatsapp') === 'telegram'
                    ? 'Telegram'
                    : (settings.care.preferred_messenger || 'whatsapp') === 'viber'
                      ? 'Viber'
                      : 'WhatsApp'}
                </span>
              </a>
            ) : (
              <button
                type="button"
                onClick={handleShareStatus}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                <span>Скопировать сводку статуса</span>
              </button>
            )}
          </div>
          {contactStatus && <p className="text-sm text-[var(--accent-text)] font-medium">{contactStatus}</p>}
        </section>

        {/* 4. Granular Relative Access Sharing (Relatives who also use Aptechka) */}
        <section className="space-y-4 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <Users className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Доступ для близких (у кого есть Aptechka)
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Добавьте родственников и задайте точные права на каждый раздел: скрыть, только просмотр или просмотр + редактирование. Они увидят ваш профиль по коду доступа.
          </p>

          {/* Add new relative form */}
          <div className="p-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="rel-share-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Имя родственника
                </label>
                <input
                  id="rel-share-name"
                  type="text"
                  value={relName}
                  onChange={(e) => setRelName(e.target.value)}
                  placeholder="Например: Елена"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="rel-share-relation" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Кто это
                </label>
                <input
                  id="rel-share-relation"
                  type="text"
                  value={relRelation}
                  onChange={(e) => setRelRelation(e.target.value)}
                  placeholder="Дочь / Сын / Супруг"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="rel-share-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Телефон (необязательно)
                </label>
                <input
                  id="rel-share-phone"
                  type="tel"
                  value={relPhone}
                  onChange={(e) => setRelPhone(e.target.value)}
                  placeholder="+7 (999) 000-00-00"
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Уровень доступа по разделам:
              </p>
              <div className="space-y-1.5">
                {SECTION_SHARE_META.map((sec) => (
                  <div
                    key={sec.key}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">{sec.label}</p>
                      <p className="text-[11px] text-[var(--text-secondary)]">{sec.hint}</p>
                    </div>
                    <div className="inline-flex gap-1">
                      {(['none', 'view', 'edit'] as SectionAccessLevel[]).map((lvl) => {
                        const active = relPerms[sec.key] === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setRelPerms((p) => ({ ...p, [sec.key]: lvl }))}
                            className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                              active
                                ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                                : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-soft)]'
                            }`}
                          >
                            {ACCESS_LEVEL_LABELS[lvl]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddRelativeShare}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              <span>Добавить родственника и создать код доступа</span>
            </button>
          </div>

          {shareFeedback && (
            <p role="status" className="text-xs sm:text-sm font-semibold text-[var(--accent-text)]">
              {shareFeedback}
            </p>
          )}

          {/* Active shared relatives list */}
          {shares.length > 0 && (
            <div className="space-y-3">
              {shares.map((grant) => (
                <div
                  key={grant.id}
                  className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--text-primary)]">
                        {grant.name}{' '}
                        <span className="font-normal text-xs text-[var(--text-secondary)]">
                          · {grant.relation}
                          {grant.phone ? ` · ${grant.phone}` : ''}
                        </span>
                      </p>
                      <p className="font-mono-num text-xs font-bold text-[var(--accent-text)] mt-0.5">
                        Код доступа: {grant.invite_code}
                        {syncingShareId === grant.id ? ' (синхронизация...)' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyInviteCode(grant)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        <span>Копировать</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenByCode(grant.invite_code)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Проверить вид</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGrant(grant.id)}
                        aria-label={`Удалить доступ для ${grant.name}`}
                        className="w-9 h-9 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--danger-text)] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {SECTION_SHARE_META.map((sec) => (
                      <div
                        key={sec.key}
                        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]"
                      >
                        <span className="text-xs font-semibold text-[var(--text-primary)]">{sec.label}</span>
                        <div className="inline-flex gap-1">
                          {(['none', 'view', 'edit'] as SectionAccessLevel[]).map((lvl) => {
                            const active = grant.permissions[sec.key] === lvl;
                            return (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => handleChangeGrantPerm(grant.id, sec.key, lvl)}
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                  active
                                    ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-soft)]'
                                }`}
                              >
                                {ACCESS_LEVEL_LABELS[lvl]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Join another relative's profile by code */}
          <div className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-2">
            <label htmlFor="join-relative-code" className="block text-xs font-semibold text-[var(--text-primary)]">
              Открыть профиль родственника по коду доступа
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="join-relative-code"
                type="text"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="Например: APT-7K4M-9P2Q"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm uppercase text-[var(--text-primary)]"
              />
              <button
                type="button"
                disabled={joiningCode}
                onClick={() => handleOpenByCode()}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-sm font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                {joiningCode ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}
                <span>Открыть профиль</span>
              </button>
            </div>
          </div>
        </section>

        {/* 5. Automatic Safe-Folder Filesystem Backup */}
        <section className="space-y-3.5 pt-2 border-t border-[var(--border-soft)]">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <ShieldCheck className="w-5 h-5" />
            <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
              Автобэкап в безопасную папку
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            Аптечка, курсы и профиль сохраняются автоматически в отдельную защищённую папку файловой системы (не в «Загрузки»). Вы всегда можете открыть папку или восстановить любую копию.
          </p>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Защищённая папка хранения:
              </span>
              {backupInfo?.savedAt && (
                <span className="text-xs font-medium text-[var(--accent-text)]">
                  Обновлено: {new Date(backupInfo.savedAt).toLocaleString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {formatBackupBytes(backupInfo.sizeBytes)}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]">
              <code className="text-xs font-mono-num text-[var(--text-primary)] truncate">
                {backupInfo?.folderPath || '~/.aptechka-backups'}
              </code>
              <button
                type="button"
                onClick={handleCopyBackupPath}
                className="min-h-[30px] px-2.5 rounded-lg bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0"
              >
                <Copy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>Копировать путь</span>
              </button>
            </div>

            {chosenLocalFolder && (
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Дополнительная папка на ПК: {chosenLocalFolder}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleOpenBackupFolder}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {backupBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderOpen className="w-4 h-4" />
              )}
              <span>Открыть папку бэкапов</span>
            </button>

            <button
              type="button"
              disabled={backupBusy}
              onClick={handleSaveBackupNow}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Сохранить копию сейчас</span>
            </button>

            {isLocalFolderPickerSupported() && (
              <button
                type="button"
                disabled={backupBusy}
                onClick={handlePickLocalFolder}
                className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <FolderOpen className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Выбрать папку на ПК</span>
              </button>
            )}

            <label className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Загрузить из JSON</span>
              <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </label>
          </div>

          {backupFolderOpen && (
            <div
              data-testid="backup-folder-explorer"
              className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--accent-border)] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Файлы в защищённой папке ({backupInfo?.files?.length || 0})
                </p>
                <button
                  type="button"
                  onClick={() => setBackupFolderOpen(false)}
                  className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Скрыть список
                </button>
              </div>

              {backupInfo?.files && backupInfo.files.length > 0 ? (
                <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                  {backupInfo.files.map((entry) => (
                    <div
                      key={entry.name}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-mono-num font-bold text-[var(--text-primary)] truncate">
                          {entry.name}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {new Date(entry.modifiedAt).toLocaleString('ru-RU')} · {formatBackupBytes(entry.sizeBytes)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={restoringFileName === entry.name}
                        onClick={() => handleRestoreFromBackupFile(entry)}
                        className="min-h-[34px] px-3 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--bg-surface-hover)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] inline-flex items-center gap-1.5 shrink-0"
                      >
                        {restoringFileName === entry.name ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3.5 h-3.5" />
                        )}
                        <span>Восстановить</span>
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-secondary)]">
                  Файлы ещё не созданы — нажмите «Сохранить копию сейчас».
                </p>
              )}
            </div>
          )}

          {importStatus && (
            <p
              role="status"
              className={`text-sm font-medium ${importStatus.ok ? 'text-[var(--accent-text)]' : 'text-[var(--danger-text)]'}`}
            >
              {importStatus.text}
            </p>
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
