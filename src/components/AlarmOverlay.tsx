import React, { useEffect, useState } from 'react';
import { BellRing, Check, Clock, Volume2, VolumeX, X } from 'lucide-react';
import type { ScheduledDoseItem, VoiceEngine, VoicePresetId } from '../types/models';
import { PillAvatar } from './PillAvatar';
import { MEAL_LABELS } from '../utils/scheduleEngine';
import {
  buildDoseVoiceAnnouncement,
  playGentleAlarmChime,
  speakRussian,
  stopSpeaking,
} from '../utils/voiceUtils';

interface AlarmOverlayProps {
  dose: ScheduledDoseItem;
  voiceReadout: boolean;
  voiceEngine?: VoiceEngine;
  voicePreset?: VoicePresetId;
  speechRate?: number;
  apiBaseUrl?: string;
  demoMode?: boolean;
  onConfirmTaken: () => void;
  onSnooze: () => void;
  onClose: () => void;
}

export const AlarmOverlay: React.FC<AlarmOverlayProps> = ({
  dose,
  voiceReadout,
  voiceEngine,
  voicePreset,
  speechRate,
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
      stopChime = playGentleAlarmChime();
      if (voiceReadout) {
        const announcement = buildDoseVoiceAnnouncement({
          time: dose.time,
          doseText: dose.course.dose_text,
          name: dose.medication.name,
          colorPrimary: dose.medication.color_primary,
          formType: dose.medication.form_type,
          mealRelation: dose.course.meal_relation,
        });
        speakRussian(`Напоминание о приёме лекарства. ${announcement}`, {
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
  }, [dose, voiceReadout, voiceEngine, voicePreset, speechRate, apiBaseUrl, demoMode, muted]);

  return (
    <div
      className="fixed inset-0 z-[60] bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between p-6 sm:p-10"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alarm-med-title"
    >
      <div className="max-w-xl w-full mx-auto flex items-center justify-between">
        <div className="inline-flex items-center gap-2 text-[var(--danger-text)] font-display font-bold">
          <BellRing className="w-6 h-6" />
          <span>Пора принять лекарство · {dose.time}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Включить звук будильника' : 'Выключить звук будильника'}
            className="w-12 h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--text-primary)]"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть экран будильника"
            className="w-12 h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-soft)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="max-w-xl w-full mx-auto text-center space-y-6 my-auto py-6">
        <div className="flex justify-center">
          <PillAvatar
            formType={dose.medication.form_type}
            colorPrimary={dose.medication.color_primary}
            colorSecondary={dose.medication.color_secondary}
            hasScoreLine={dose.medication.has_score_line}
            photoPath={dose.medication.photo_path}
            size={148}
            className="bg-[var(--bg-surface)] shadow-md"
          />
        </div>
        <div className="space-y-2">
          <h1 id="alarm-med-title" className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--text-primary)]">
            {dose.medication.name}
          </h1>
          <p className="text-xl sm:text-2xl font-semibold text-[var(--accent-text)]">
            {dose.course.dose_text}
          </p>
          <p className="text-base sm:text-lg text-[var(--text-secondary)]">
            {MEAL_LABELS[dose.course.meal_relation]} · {dose.medication.inn}
          </p>
        </div>
      </div>

      <div className="max-w-xl w-full mx-auto space-y-3.5 pb-2">
        <button
          type="button"
          onClick={onConfirmTaken}
          className="w-full min-h-[68px] rounded-[20px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-display text-xl font-bold flex items-center justify-center gap-3 shadow-md transition-colors"
        >
          <Check className="w-7 h-7" />
          <span>Я ВЫПИЛ</span>
        </button>
        <button
          type="button"
          onClick={onSnooze}
          className="w-full min-h-[64px] rounded-[20px] bg-[var(--warn)] hover:opacity-90 text-white font-display text-lg font-bold flex items-center justify-center gap-3 transition-colors"
        >
          <Clock className="w-6 h-6" />
          <span>НАПОМНИТЬ ЧЕРЕЗ 15 МИН</span>
        </button>
      </div>
    </div>
  );
};
