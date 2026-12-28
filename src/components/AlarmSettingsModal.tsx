import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Check,
  Music,
  Play,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AlarmScreenTheme,
  AlarmSoundId,
  AppSettings,
  ScheduledDoseItem,
} from '../types/models';
import { ALARM_SOUND_OPTIONS, playAlarmSound } from '../utils/voiceUtils';
import { getWebNotificationPermission, requestWebNotificationPermission } from '../utils/nativeBridge';

interface AlarmSettingsModalProps {
  settings: AppSettings;
  previewDose: ScheduledDoseItem | null;
  onUpdateSettings: (next: AppSettings) => void;
  onPreviewFullScreen: (dose: ScheduledDoseItem) => void;
  onClose: () => void;
}

const ALARM_THEME_CARDS: Array<{
  id: AlarmScreenTheme;
  emoji: string;
  name: string;
}> = [
  { id: 'calm', emoji: '☀️', name: 'Утреннее солнце' },
  { id: 'high_contrast', emoji: '⏰', name: 'Большие часы' },
  { id: 'night_dark', emoji: '🌙', name: 'Тихая ночь' },
  { id: 'warm_sunrise', emoji: '🐱', name: 'Добрый помощник' },
];

export const AlarmSettingsModal: React.FC<AlarmSettingsModalProps> = ({
  settings,
  previewDose,
  onUpdateSettings,
  onPreviewFullScreen,
  onClose,
}) => {
  const [selectedSound, setSelectedSound] = useState<AlarmSoundId>(
    settings.alarm_sound || 'gentle_bell',
  );
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(
    settings.alarm_voice_enabled !== false,
  );
  const [selectedTheme, setSelectedTheme] = useState<AlarmScreenTheme>(
    settings.alarm_theme || 'calm',
  );
  const [playingSoundId, setPlayingSoundId] = useState<AlarmSoundId | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopAudioRef.current?.();
    };
  }, [onClose]);

  const commitPatch = (patch: Partial<AppSettings>) => {
    // Background & full-screen alarms stay active automatically — no manual toggle needed
    onUpdateSettings({
      ...settings,
      fullscreen_alarm_override: true,
      alarm_notifications_enabled: true,
      alarm_sound: selectedSound,
      alarm_voice_enabled: voiceEnabled,
      alarm_theme: selectedTheme,
      ...patch,
    });
  };

  const ensureNotificationsAutomatically = () => {
    if (getWebNotificationPermission() === 'default') {
      requestWebNotificationPermission().catch(() => {});
    }
  };

  const handleToggleVoiceMode = (withVoice: boolean) => {
    ensureNotificationsAutomatically();
    setVoiceEnabled(withVoice);
    const nextSound: AlarmSoundId =
      !withVoice && selectedSound === 'voice_only' ? 'gentle_bell' : selectedSound;
    if (nextSound !== selectedSound) {
      setSelectedSound(nextSound);
    }
    commitPatch({
      alarm_voice_enabled: withVoice,
      alarm_sound: nextSound,
    });
  };

  const handleSelectSound = (id: AlarmSoundId) => {
    ensureNotificationsAutomatically();
    setSelectedSound(id);
    if (id === 'voice_only' && !voiceEnabled) {
      setVoiceEnabled(true);
      commitPatch({ alarm_sound: id, alarm_voice_enabled: true });
      return;
    }
    commitPatch({ alarm_sound: id });
  };

  const handlePreviewSound = (id: AlarmSoundId) => {
    stopAudioRef.current?.();
    if (id === 'voice_only') {
      setPlayingSoundId(null);
      return;
    }
    setPlayingSoundId(id);
    stopAudioRef.current = playAlarmSound(id, true);
    window.setTimeout(() => {
      setPlayingSoundId((cur) => (cur === id ? null : cur));
    }, 1500);
  };

  const handleSelectTheme = (id: AlarmScreenTheme) => {
    ensureNotificationsAutomatically();
    setSelectedTheme(id);
    commitPatch({ alarm_theme: id });
  };

  const handleLaunchPreview = () => {
    stopAudioRef.current?.();
    ensureNotificationsAutomatically();
    commitPatch({});
    if (previewDose) {
      onClose();
      onPreviewFullScreen(previewDose);
    }
  };

  const visibleSounds = voiceEnabled
    ? ALARM_SOUND_OPTIONS
    : ALARM_SOUND_OPTIONS.filter((opt) => opt.id !== 'voice_only');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alarm-settings-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--warn-text)] flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="alarm-settings-title"
                className="font-display text-xl font-bold text-[var(--text-primary)] leading-tight"
              >
                Настройка будильника
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Выберите мелодию и картинку экрана напоминания
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройку будильника"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Sound & Voice Mode (includes Melody-only / No voice) */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-[var(--accent-text)]">
            <Volume2 className="w-4 h-4" />
            <h3 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)]">
              Звук будильника
            </h3>
          </div>

          {/* Clear 2-option toggle: Only Melody (No Voice) vs Melody + Voice */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
            role="radiogroup"
            aria-label="Режим озвучивания будильника"
          >
            <button
              type="button"
              role="radio"
              aria-checked={!voiceEnabled}
              onClick={() => handleToggleVoiceMode(false)}
              className={`min-h-[50px] px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                !voiceEnabled
                  ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" />
              <span>Без голоса (только мелодия)</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={voiceEnabled}
              onClick={() => handleToggleVoiceMode(true)}
              className={`min-h-[50px] px-4 py-2.5 rounded-xl border-2 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                voiceEnabled
                  ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>Мелодия и голос</span>
            </button>
          </div>

          <div className="space-y-2" role="radiogroup" aria-label="Выбор мелодии будильника">
            {visibleSounds.map((opt) => {
              const active = selectedSound === opt.id;
              return (
                <div
                  key={opt.id}
                  className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]'
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)]'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectSound(opt.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5"
                  >
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-btn-text)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">{opt.name}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{opt.description}</p>
                    </div>
                  </button>

                  {opt.id !== 'voice_only' && (
                    <button
                      type="button"
                      onClick={() => handlePreviewSound(opt.id)}
                      aria-label={`Прослушать звук ${opt.name}`}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
                        playingSoundId === opt.id
                          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)] border-[var(--text-primary)]'
                          : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--accent-text)] border-[var(--border-soft)]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{playingSoundId === opt.id ? 'Звучит...' : 'Слушать'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Ultra-Simple, Radically Different Visual Reminder Screen Cards */}
        <section className="space-y-3 pt-2 border-t border-[var(--border-soft)]">
          <h3 className="font-display font-bold text-sm sm:text-base text-[var(--text-primary)]">
            Вид экрана напоминания
          </h3>

          <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Вид экрана будильника">
            {ALARM_THEME_CARDS.map((card) => {
              const active = selectedTheme === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectTheme(card.id)}
                  className={`relative rounded-2xl border-2 p-2.5 text-center transition-all space-y-2 ${
                    active
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25 bg-[var(--accent-soft)]'
                      : 'border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  {active && (
                    <span className="absolute top-3.5 right-3.5 z-10 w-6 h-6 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shadow-sm">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}

                  {/* 4 completely different visual scenes */}
                  {card.id === 'calm' && (
                    <div className="h-32 rounded-xl overflow-hidden bg-gradient-to-b from-[#BAE6FD] via-[#E0F2FE] to-[#FEF9C3] border border-sky-200 flex flex-col items-center justify-center gap-1.5 relative">
                      <span className="text-5xl leading-none select-none" aria-hidden="true">☀️</span>
                      <span className="text-xs font-extrabold text-sky-950 bg-white/85 px-3 py-1 rounded-full">
                        💊 Пора выпить
                      </span>
                    </div>
                  )}

                  {card.id === 'high_contrast' && (
                    <div className="h-32 rounded-xl overflow-hidden bg-[#FACC15] border-[2.5px] border-[#09090B] flex flex-col items-center justify-center gap-1">
                      <span className="text-2xl leading-none select-none" aria-hidden="true">⏰</span>
                      <span className="font-mono-num text-3xl font-black tracking-tight text-[#09090B] leading-none">
                        08:30
                      </span>
                      <span className="text-[11px] font-black uppercase bg-[#09090B] text-[#FACC15] px-2.5 py-0.5 rounded-md">
                        Я ВЫПИЛ
                      </span>
                    </div>
                  )}

                  {card.id === 'night_dark' && (
                    <div className="h-32 rounded-xl overflow-hidden bg-gradient-to-b from-[#0B1120] via-[#172554] to-[#0F172A] border border-indigo-900 flex flex-col items-center justify-center gap-1.5 relative">
                      <span className="absolute top-2.5 left-4 text-xs opacity-80" aria-hidden="true">✨</span>
                      <span className="absolute bottom-3 right-4 text-xs opacity-70" aria-hidden="true">⭐</span>
                      <span className="text-5xl leading-none select-none" aria-hidden="true">🌙</span>
                      <span className="text-xs font-bold text-emerald-300 bg-slate-900/75 border border-emerald-500/40 px-3 py-0.5 rounded-full">
                        Спокойный приём
                      </span>
                    </div>
                  )}

                  {card.id === 'warm_sunrise' && (
                    <div className="h-32 rounded-xl overflow-hidden bg-gradient-to-br from-[#FCE7F3] via-[#FDE68A]/55 to-[#EDE9FE] border border-pink-200 flex flex-col items-center justify-center gap-1.5">
                      <span className="text-5xl leading-none select-none" aria-hidden="true">🐱</span>
                      <span className="text-xs font-extrabold text-rose-900 bg-white/90 px-3 py-1 rounded-2xl shadow-2xs">
                        Мяу, время пить!
                      </span>
                    </div>
                  )}

                  <p className="font-display font-bold text-sm text-[var(--text-primary)]">
                    {card.emoji} {card.name}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-soft)]">
          {previewDose ? (
            <button
              type="button"
              onClick={handleLaunchPreview}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--warn-soft)] hover:opacity-90 border border-[var(--warn-border)] text-[var(--warn-text)] text-sm font-semibold inline-flex items-center gap-2"
            >
              <BellRing className="w-4 h-4" />
              <span>Показать заставку сейчас</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => {
              ensureNotificationsAutomatically();
              onClose();
            }}
            className="min-h-[46px] px-6 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
