import React, { useEffect, useState } from 'react';
import { Check, Clock, Volume2, VolumeX, X } from 'lucide-react';
import type {
  AlarmScreenTheme,
  AlarmSoundId,
  ScheduledDoseItem,
  VoiceEngine,
  VoicePresetId,
} from '../types/models';
import { PillAvatar } from './PillAvatar';
import { MEAL_LABELS } from '../utils/scheduleEngine';
import {
  buildDoseVoiceAnnouncement,
  playAlarmSound,
  speakRussian,
  stopSpeaking,
} from '../utils/voiceUtils';

interface AlarmOverlayProps {
  dose: ScheduledDoseItem;
  voiceReadout: boolean;
  alarmVoiceEnabled?: boolean;
  voiceEngine?: VoiceEngine;
  voicePreset?: VoicePresetId;
  speechRate?: number;
  alarmSound?: AlarmSoundId;
  alarmTheme?: AlarmScreenTheme;
  apiBaseUrl?: string;
  demoMode?: boolean;
  onConfirmTaken: () => void;
  onSnooze: () => void;
  onClose: () => void;
}

export const AlarmOverlay: React.FC<AlarmOverlayProps> = ({
  dose,
  voiceReadout,
  alarmVoiceEnabled = true,
  voiceEngine,
  voicePreset,
  speechRate,
  alarmSound = 'gentle_bell',
  alarmTheme = 'calm',
  apiBaseUrl,
  demoMode,
  onConfirmTaken,
  onSnooze,
  onClose,
}) => {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    let stopChime = () => {};
    if (!muted) {
      const effectiveSound: AlarmSoundId =
        !alarmVoiceEnabled && alarmSound === 'voice_only' ? 'gentle_bell' : alarmSound;
      stopChime = playAlarmSound(effectiveSound, false);

      // Strictly respect "Без голоса (только мелодия)" when alarmVoiceEnabled is false
      const shouldSpeak = alarmVoiceEnabled && (voiceReadout || alarmSound === 'voice_only');
      if (shouldSpeak) {
        const announcement = buildDoseVoiceAnnouncement({
          time: dose.time,
          doseText: dose.course.dose_text,
          name: dose.medication.name,
          colorPrimary: dose.medication.color_primary,
          formType: dose.medication.form_type,
          mealRelation: dose.course.meal_relation,
        });
        speakRussian(`Напоминание о приёме. ${announcement}`, {
          engine: voiceEngine,
          voicePreset,
          speechRate,
          apiBaseUrl,
          demoMode,
        }).catch(() => {});
      }
    }
    return () => {
      stopChime();
      stopSpeaking();
    };
  }, [
    dose,
    voiceReadout,
    alarmVoiceEnabled,
    voiceEngine,
    voicePreset,
    speechRate,
    alarmSound,
    apiBaseUrl,
    demoMode,
    muted,
  ]);

  const topControls = (btnClass: string) => (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setMuted((m) => !m)}
        aria-label={muted ? 'Включить звук будильника' : 'Выключить звук будильника'}
        className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${btnClass}`}
      >
        {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть экран будильника"
        className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors ${btnClass}`}
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );

  // 1. ⏰ BIG DIGITAL CLOCK (Yellow & Black High-Contrast Poster)
  if (alarmTheme === 'high_contrast') {
    return (
      <div
        data-alarm-theme="high_contrast"
        className="fixed inset-0 z-[60] bg-[#FACC15] text-[#09090B] flex flex-col justify-between p-5 sm:p-10 overflow-y-auto"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="alarm-med-title"
      >
        <div className="max-w-xl w-full mx-auto flex items-center justify-between">
          <span className="inline-flex items-center gap-2 text-lg font-black uppercase tracking-wide">
            <span className="text-3xl" aria-hidden="true">⏰</span>
            <span>Будильник</span>
          </span>
          {topControls('bg-[#09090B] text-[#FACC15] hover:opacity-90')}
        </div>

        <div className="max-w-xl w-full mx-auto my-auto py-4 text-center space-y-5">
          <p className="font-mono-num text-7xl sm:text-8xl font-black tracking-tighter leading-none text-[#09090B]">
            {dose.time}
          </p>

          <div className="rounded-[28px] bg-white border-[4px] border-[#09090B] shadow-[8px_8px_0px_#09090B] p-6 sm:p-7 flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
            <PillAvatar
              formType={dose.medication.form_type}
              colorPrimary={dose.medication.color_primary}
              colorSecondary={dose.medication.color_secondary}
              hasScoreLine={dose.medication.has_score_line}
              photoPath={dose.medication.photo_path}
              cleanPhoto
              size={112}
              className="border-2 border-[#09090B]"
            />
            <div className="space-y-1.5 min-w-0">
              <h1 id="alarm-med-title" className="font-display text-3xl sm:text-4xl font-black leading-tight">
                {dose.medication.name}
              </h1>
              <p className="text-2xl font-extrabold text-[#1D4ED8]">{dose.course.dose_text}</p>
              <p className="text-base font-bold text-[#27272A]">{MEAL_LABELS[dose.course.meal_relation]}</p>
            </div>
          </div>
        </div>

        <div className="max-w-xl w-full mx-auto space-y-3 pb-2">
          <button
            type="button"
            onClick={onConfirmTaken}
            className="w-full min-h-[70px] rounded-[22px] bg-[#09090B] hover:bg-[#18181B] text-[#FACC15] font-display text-2xl font-black flex items-center justify-center gap-3 shadow-lg"
          >
            <Check className="w-7 h-7" />
            <span>Я ВЫПИЛ</span>
          </button>
          <button
            type="button"
            onClick={onSnooze}
            className="w-full min-h-[60px] rounded-[22px] bg-white hover:bg-neutral-100 text-[#09090B] border-[3px] border-[#09090B] font-display text-lg font-black flex items-center justify-center gap-2.5"
          >
            <Clock className="w-6 h-6" />
            <span>ЧЕРЕЗ 15 МИН</span>
          </button>
        </div>
      </div>
    );
  }

  // 2. 🌙 QUIET STARRY NIGHT (Deep Indigo Moonlit Sky)
  if (alarmTheme === 'night_dark') {
    return (
      <div
        data-alarm-theme="night_dark"
        className="fixed inset-0 z-[60] bg-gradient-to-b from-[#070B19] via-[#111C3A] to-[#0B1224] text-slate-50 flex flex-col justify-between p-5 sm:p-10 overflow-y-auto relative"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="alarm-med-title"
      >
        <div className="max-w-xl w-full mx-auto flex items-center justify-between relative z-10">
          <span className="inline-flex items-center gap-2 text-base font-bold text-indigo-200">
            <span className="text-2xl" aria-hidden="true">🌙</span>
            <span>{dose.time} · Тихое напоминание</span>
          </span>
          {topControls('bg-white/10 hover:bg-white/15 border border-white/15 text-white')}
        </div>

        <div className="max-w-xl w-full mx-auto my-auto py-6 text-center space-y-6 relative z-10">
          <div className="flex items-center justify-center gap-5 select-none" aria-hidden="true">
            <span className="text-2xl opacity-75">✨</span>
            <span className="text-7xl drop-shadow-[0_0_24px_rgba(250,204,21,0.35)]">🌙</span>
            <span className="text-2xl opacity-75">⭐</span>
          </div>

          <div className="rounded-[28px] bg-white/8 backdrop-blur-md border border-indigo-300/20 p-6 sm:p-7 space-y-4">
            <div className="flex justify-center">
              <PillAvatar
                formType={dose.medication.form_type}
                colorPrimary={dose.medication.color_primary}
                colorSecondary={dose.medication.color_secondary}
                hasScoreLine={dose.medication.has_score_line}
                photoPath={dose.medication.photo_path}
                cleanPhoto
                size={112}
                className="border border-white/25 shadow-xl"
              />
            </div>
            <h1 id="alarm-med-title" className="font-display text-3xl sm:text-4xl font-extrabold text-white">
              {dose.medication.name}
            </h1>
            <p className="text-xl sm:text-2xl font-bold text-emerald-300">{dose.course.dose_text}</p>
            <p className="text-base text-indigo-200/90">{MEAL_LABELS[dose.course.meal_relation]}</p>
          </div>
        </div>

        <div className="max-w-xl w-full mx-auto space-y-3 pb-2 relative z-10">
          <button
            type="button"
            onClick={onConfirmTaken}
            className="w-full min-h-[68px] rounded-full bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xl font-extrabold flex items-center justify-center gap-3 shadow-lg"
          >
            <Check className="w-7 h-7" />
            <span>Я ВЫПИЛ</span>
          </button>
          <button
            type="button"
            onClick={onSnooze}
            className="w-full min-h-[58px] rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-white font-display text-lg font-bold flex items-center justify-center gap-2.5"
          >
            <Clock className="w-5 h-5" />
            <span>НАПОМНИТЬ ЧЕРЕЗ 15 МИН</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. 🐱 KIND HELPER COMPANION (Warm Cozy Pastel Scene)
  if (alarmTheme === 'warm_sunrise') {
    return (
      <div
        data-alarm-theme="warm_sunrise"
        className="fixed inset-0 z-[60] bg-gradient-to-b from-[#FDF2F8] via-[#FEF3C7]/70 to-[#EDE9FE] text-[#3B1D36] flex flex-col justify-between p-5 sm:p-10 overflow-y-auto"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="alarm-med-title"
      >
        <div className="max-w-xl w-full mx-auto flex items-center justify-between">
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/85 border border-pink-200 font-display font-bold text-sm text-rose-800 shadow-2xs">
            <span>💊</span>
            <span>{dose.time}</span>
          </span>
          {topControls('bg-white/85 hover:bg-white border border-pink-200 text-[#3B1D36]')}
        </div>

        <div className="max-w-xl w-full mx-auto my-auto py-4 text-center space-y-5">
          <div className="inline-flex flex-col items-center gap-2">
            <div className="text-7xl sm:text-8xl leading-none select-none drop-shadow-xs" aria-hidden="true">
              🐱
            </div>
            <div className="px-5 py-2 rounded-full bg-white border border-pink-200 shadow-xs text-base font-bold text-rose-700">
              Мяу! Пора принять лекарство 💛
            </div>
          </div>

          <div className="rounded-[30px] bg-white/95 border-2 border-pink-200 p-6 shadow-md flex flex-col items-center gap-3">
            <PillAvatar
              formType={dose.medication.form_type}
              colorPrimary={dose.medication.color_primary}
              colorSecondary={dose.medication.color_secondary}
              hasScoreLine={dose.medication.has_score_line}
              photoPath={dose.medication.photo_path}
              cleanPhoto
              size={116}
              className="shadow-sm"
            />
            <h1 id="alarm-med-title" className="font-display text-3xl sm:text-4xl font-extrabold text-[#3B1D36]">
              {dose.medication.name}
            </h1>
            <p className="text-xl sm:text-2xl font-bold text-[#BE185D]">{dose.course.dose_text}</p>
            <p className="text-base text-[#704664]">{MEAL_LABELS[dose.course.meal_relation]}</p>
          </div>
        </div>

        <div className="max-w-xl w-full mx-auto space-y-3 pb-2">
          <button
            type="button"
            onClick={onConfirmTaken}
            className="w-full min-h-[68px] rounded-[24px] bg-[#16A34A] hover:bg-[#15803D] text-white font-display text-xl font-extrabold flex items-center justify-center gap-3 shadow-md"
          >
            <Check className="w-7 h-7" />
            <span>Я ВЫПИЛ</span>
          </button>
          <button
            type="button"
            onClick={onSnooze}
            className="w-full min-h-[58px] rounded-[24px] bg-[#F43F5E] hover:bg-[#E11D48] text-white font-display text-lg font-bold flex items-center justify-center gap-2.5 shadow-sm"
          >
            <Clock className="w-5 h-5" />
            <span>НАПОМНИТЬ ЧЕРЕЗ 15 МИН</span>
          </button>
        </div>
      </div>
    );
  }

  // 4. ☀️ MORNING SUN (Default 'calm' — Bright Sky & Cheerful Sun)
  return (
    <div
      data-alarm-theme="calm"
      className="fixed inset-0 z-[60] bg-gradient-to-b from-[#BAE6FD] via-[#E0F2FE] to-[#FEF9C3] text-[#0C4A6E] flex flex-col justify-between p-5 sm:p-10 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-med-title"
    >
      <div className="max-w-xl w-full mx-auto flex items-center justify-between">
        <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/85 border border-sky-200 font-display font-bold text-base text-sky-900 shadow-2xs">
          <span>☀️</span>
          <span>{dose.time}</span>
        </span>
        {topControls('bg-white/85 hover:bg-white border border-sky-200 text-sky-900')}
      </div>

      <div className="max-w-xl w-full mx-auto my-auto py-4 text-center space-y-5">
        <div className="text-7xl sm:text-8xl leading-none select-none drop-shadow-xs" aria-hidden="true">
          ☀️
        </div>

        <div className="rounded-[30px] bg-white/95 border border-sky-200 p-6 sm:p-7 shadow-lg space-y-4">
          <div className="flex justify-center">
            <PillAvatar
              formType={dose.medication.form_type}
              colorPrimary={dose.medication.color_primary}
              colorSecondary={dose.medication.color_secondary}
              hasScoreLine={dose.medication.has_score_line}
              photoPath={dose.medication.photo_path}
              cleanPhoto
              size={120}
              className="shadow-sm"
            />
          </div>
          <h1 id="alarm-med-title" className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900">
            {dose.medication.name}
          </h1>
          <p className="text-xl sm:text-2xl font-bold text-emerald-700">{dose.course.dose_text}</p>
          <p className="text-base text-slate-600">{MEAL_LABELS[dose.course.meal_relation]}</p>
        </div>
      </div>

      <div className="max-w-xl w-full mx-auto space-y-3 pb-2">
        <button
          type="button"
          onClick={onConfirmTaken}
          className="w-full min-h-[68px] rounded-[22px] bg-[#0F766E] hover:bg-[#115E59] text-white font-display text-xl font-extrabold flex items-center justify-center gap-3 shadow-md"
        >
          <Check className="w-7 h-7" />
          <span>Я ВЫПИЛ</span>
        </button>
        <button
          type="button"
          onClick={onSnooze}
          className="w-full min-h-[58px] rounded-[22px] bg-white/90 hover:bg-white border border-sky-300 text-sky-950 font-display text-lg font-bold flex items-center justify-center gap-2.5"
        >
          <Clock className="w-5 h-5" />
          <span>НАПОМНИТЬ ЧЕРЕЗ 15 МИН</span>
        </button>
      </div>
    </div>
  );
};
