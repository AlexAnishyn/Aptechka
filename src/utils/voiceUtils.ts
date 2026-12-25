import type { MealRelation, PillFormType } from '../types/models';
import { MEAL_LABELS } from './scheduleEngine';

export const PILL_FORM_LABELS: Record<PillFormType, string> = {
  tablet_round: 'круглая таблетка',
  tablet_oval: 'овальная таблетка',
  capsule: 'капсула',
  effervescent: 'шипучая таблетка',
  drops: 'капли',
  syrup: 'сироп',
  spray: 'спрей',
  ointment: 'мазь или крем',
  inhaler: 'ингалятор',
  sachet: 'пакетик порошка',
  ampoule: 'ампула',
  patch: 'лечебный пластырь',
};

export const PILL_COLOR_NAMES: Record<string, string> = {
  '#FFFFFF': 'белую',
  '#F5EFE2': 'молочную',
  '#F5D76E': 'жёлтую',
  '#F0A85B': 'оранжевую',
  '#F2B8C6': 'розовую',
  '#DE6B5D': 'коралловую',
  '#7EB6E8': 'голубую',
  '#7AC9A7': 'мятную',
  '#9D84B7': 'сиреневую',
  '#B68B6B': 'коричневую',
  '#5A9E7D': 'зелёную',
  '#4B6E8C': 'синюю',
};

export function speakRussian(text: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const ruVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ru'));
    if (ruVoice) utterance.voice = ruVoice;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function buildDoseVoiceAnnouncement(params: {
  time: string;
  doseText: string;
  name: string;
  colorPrimary: string;
  formType: PillFormType;
  mealRelation: MealRelation;
}): string {
  const colorName = PILL_COLOR_NAMES[params.colorPrimary.toUpperCase()] || '';
  const formName = PILL_FORM_LABELS[params.formType] || 'препарат';
  const mealText = MEAL_LABELS[params.mealRelation].toLowerCase();
  const shapePhrase = colorName ? `${colorName} ${formName}` : formName;
  return `В ${params.time} нужно принять: ${params.doseText}, ${shapePhrase}, препарат ${params.name}. ${mealText}.`;
}

export function playGentleAlarmChime(): () => void {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timerId: number | null = null;
  const ctx = new AudioCtx();

  const playNotes = (gainLevel: number) => {
    if (stopped) return;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 warm triad
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);
      gain.gain.setValueAtTime(0.001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(gainLevel, now + idx * 0.22 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.22 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.55);
    });
  };

  let step = 0;
  playNotes(0.08);
  timerId = window.setInterval(() => {
    step += 1;
    const level = Math.min(0.24, 0.08 + step * 0.04);
    playNotes(level);
  }, 2600);

  return () => {
    stopped = true;
    if (timerId !== null) window.clearInterval(timerId);
    ctx.close().catch(() => {});
  };
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startRussianVoiceInput(
  onTranscript: (text: string) => void,
  onEnd: () => void,
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  try {
    const rec = new Ctor();
    rec.lang = 'ru-RU';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) onTranscript(transcript);
    };
    rec.onerror = () => onEnd();
    rec.onend = () => onEnd();
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  } catch {
    onEnd();
    return null;
  }
}
