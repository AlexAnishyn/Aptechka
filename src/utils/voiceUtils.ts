import type {
  MealRelation,
  PillFormType,
  VoiceEngine,
  VoicePresetId,
} from '../types/models';
import { MEAL_LABELS } from './scheduleEngine';
import { correctMedicalSpeech } from './speechMedicalCorrector';
import { canReachBackend, resolveApiUrl } from '../services/aiClient';

export interface VoicePresetMeta {
  id: VoicePresetId;
  name: string;
  gender: 'female' | 'male';
  tone: string;
  geminiVoice: 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
  offlinePitch: number;
  offlineRateMultiplier: number;
  preferredNameHints: string[];
}

export const VOICE_PRESETS: VoicePresetMeta[] = [
  {
    id: 'kore_warm',
    name: 'Анна',
    gender: 'female',
    tone: 'Тёплый, заботливый женский голос',
    geminiVoice: 'Kore',
    offlinePitch: 1.02,
    offlineRateMultiplier: 0.94,
    preferredNameHints: ['milena', 'irina', 'svetlana', 'google', 'female', 'alena'],
  },
  {
    id: 'zephyr_soft',
    name: 'Елена',
    gender: 'female',
    tone: 'Мягкий, светлый женский голос',
    geminiVoice: 'Zephyr',
    offlinePitch: 1.12,
    offlineRateMultiplier: 0.98,
    preferredNameHints: ['katya', 'dariya', 'elena', 'tatyana', 'milena', 'female'],
  },
  {
    id: 'puck_friendly',
    name: 'Дмитрий',
    gender: 'male',
    tone: 'Бодрый, дружелюбный мужской голос',
    geminiVoice: 'Puck',
    offlinePitch: 0.92,
    offlineRateMultiplier: 1.0,
    preferredNameHints: ['dmitry', 'pavel', 'maxim', 'yuri', 'male', 'filipp'],
  },
  {
    id: 'charon_calm',
    name: 'Сергей',
    gender: 'male',
    tone: 'Спокойный, низкий мужской голос',
    geminiVoice: 'Charon',
    offlinePitch: 0.82,
    offlineRateMultiplier: 0.9,
    preferredNameHints: ['yuri', 'sergey', 'dmitry', 'pavel', 'male'],
  },
  {
    id: 'fenrir_doctor',
    name: 'Виктор',
    gender: 'male',
    tone: 'Чёткий дикторский голос (для лучшей слышимости)',
    geminiVoice: 'Fenrir',
    offlinePitch: 0.88,
    offlineRateMultiplier: 0.92,
    preferredNameHints: ['pavel', 'dmitry', 'yuri', 'google', 'male'],
  },
];

export function getVoicePresetMeta(id?: VoicePresetId): VoicePresetMeta {
  return VOICE_PRESETS.find((v) => v.id === id) || VOICE_PRESETS[0];
}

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

let activeAudioEl: HTMLAudioElement | null = null;

function pickBestRussianVoice(
  voices: SpeechSynthesisVoice[],
  preset: VoicePresetMeta,
): SpeechSynthesisVoice | null {
  const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ru'));
  if (ruVoices.length === 0) return null;

  const score = (v: SpeechSynthesisVoice): number => {
    const n = `${v.name} ${v.voiceURI}`.toLowerCase();
    let pts = 0;
    if (n.includes('natural') || n.includes('neural') || n.includes('wavenet')) pts += 45;
    if (n.includes('google')) pts += 25;
    for (const hint of preset.preferredNameHints) {
      if (n.includes(hint)) {
        pts += 35;
        break;
      }
    }
    if (v.localService) pts += 8;
    return pts;
  };

  return ruVoices.sort((a, b) => score(b) - score(a))[0];
}

export function stopSpeaking(): void {
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakRussianDevice(
  text: string,
  voicePreset?: VoicePresetId,
  speechRate = 1.0,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  try {
    const preset = getVoicePresetMeta(voicePreset);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.rate = Math.min(1.4, Math.max(0.65, speechRate * preset.offlineRateMultiplier));
    utterance.pitch = preset.offlinePitch;
    const voices = window.speechSynthesis.getVoices();
    const best = pickBestRussianVoice(voices, preset);
    if (best) utterance.voice = best;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export interface SpeakRussianOptions {
  engine?: VoiceEngine;
  voicePreset?: VoicePresetId;
  speechRate?: number;
  apiBaseUrl?: string;
  demoMode?: boolean;
}

/**
 * Multi-voice Natural Russian speech readout:
 * Uses Gemini 3.8 Natural TTS (/api/ai/tts) with selected voice persona (Анна / Елена / Дмитрий / Сергей / Виктор)
 * when online & selected, with instant automatic fallback to the matching local Russian device voice offline.
 */
export async function speakRussian(
  text: string,
  options?: SpeakRussianOptions,
): Promise<boolean> {
  stopSpeaking();
  const engine = options?.engine ?? 'device_offline';
  const voicePreset = options?.voicePreset ?? 'kore_warm';
  const speechRate = options?.speechRate ?? 1.0;

  if (engine === 'ai_natural' && !options?.demoMode && canReachBackend(options?.apiBaseUrl)) {
    try {
      const res = await fetch(resolveApiUrl('/api/ai/tts', options?.apiBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voicePreset, speechRate }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.audioBase64) {
          const audio = new Audio(
            `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`,
          );
          audio.playbackRate = Math.min(1.3, Math.max(0.8, speechRate));
          activeAudioEl = audio;
          await audio.play();
          return true;
        }
      }
    } catch {
      // fall through seamlessly to device offline TTS
    }
  }

  return speakRussianDevice(text, voicePreset, speechRate);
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
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timerId: number | null = null;
  const ctx = new AudioCtx();

  const playNotes = (gainLevel: number) => {
    if (stopped) return;
    const notes = [523.25, 659.25, 783.99];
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
  const hasMediaRec =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined';
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition || hasMediaRec);
}

/**
 * Dual-mode Russian Speech-to-Text with automatic medical term correction:
 * 1) Uses live Web Speech API when available + runs phonetic Russian medical correction.
 * 2) Falls back to MediaRecorder + /api/ai/transcribe (Gemini 3.5 Transcribe) inside WebViews.
 */
export function startRussianVoiceInput(
  onTranscript: (text: string) => void,
  onEnd: () => void,
  options?: { extraVocab?: string[]; apiBaseUrl?: string; demoMode?: boolean },
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;

  if (Ctor) {
    try {
      const rec = new Ctor();
      rec.lang = 'ru-RU';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const raw = event.results?.[0]?.[0]?.transcript;
        if (raw) {
          onTranscript(correctMedicalSpeech(raw, options?.extraVocab));
        }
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

  if (
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined' &&
    !options?.demoMode &&
    canReachBackend(options?.apiBaseUrl)
  ) {
    let stopped = false;
    let recorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        const chunks: Blob[] = [];
        recorder = new MediaRecorder(s);
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          s.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onloadend = async () => {
            try {
              const dataUrl = String(reader.result || '');
              const base64 = dataUrl.split(',')[1] || '';
              const res = await fetch(resolveApiUrl('/api/ai/transcribe', options?.apiBaseUrl), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  audioBase64: base64,
                  mimeType: blob.type || 'audio/webm',
                }),
              });
              if (res.ok) {
                const json = await res.json();
                if (json.text) {
                  onTranscript(correctMedicalSpeech(json.text, options?.extraVocab));
                }
              }
            } finally {
              onEnd();
            }
          };
          reader.readAsDataURL(blob);
        };
        recorder.start();
        window.setTimeout(() => {
          if (recorder && recorder.state === 'recording') {
            recorder.stop();
          }
        }, 5500);
      })
      .catch(() => onEnd());

    return () => {
      stopped = true;
      if (recorder && recorder.state === 'recording') recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }

  onEnd();
  return null;
}
