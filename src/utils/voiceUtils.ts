import type {
  AlarmSoundId,
  MealRelation,
  PillFormType,
  VoiceEngine,
  VoicePresetId,
} from '../types/models';
import { MEAL_LABELS } from './scheduleEngine';
import { correctMedicalSpeech } from './speechMedicalCorrector';
import { canReachBackend, resolveApiUrl } from '../services/aiClient';
import { getCachedTtsClip, saveCachedTtsClip } from './ttsCache';

export interface VoicePresetMeta {
  id: VoicePresetId;
  name: string;
  gender: 'female' | 'male';
  tone: string;
  geminiVoice: 'Kore' | 'Zephyr' | 'Aoede' | 'Puck' | 'Charon' | 'Fenrir';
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
    id: 'aoede_velvet',
    name: 'Мария',
    gender: 'female',
    tone: 'Бархатный, выразительный женский голос',
    geminiVoice: 'Aoede',
    offlinePitch: 0.96,
    offlineRateMultiplier: 0.95,
    preferredNameHints: ['irina', 'svetlana', 'milena', 'alena', 'google', 'female'],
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
  herbs: 'травы или семена',
  infusion: 'отвар или настой',
  food_remedy: 'натуральное средство',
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
let activeAudioUrl: string | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeAudioSource: AudioBufferSourceNode | null = null;
let speechGenerationId = 0;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * MUST be called synchronously inside a user click/tap handler BEFORE any `await`.
 * Unlocks Web Audio API playback so audio returned seconds later from `/api/ai/tts`
 * is never blocked by browser autoplay policies.
 */
export function unlockAudioPlayback(): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silentBuffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore
  }
}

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
  speechGenerationId += 1;
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }
  if (activeAudioSource) {
    try {
      activeAudioSource.onended = null;
      activeAudioSource.stop();
    } catch {
      // ignore
    }
    activeAudioSource = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function playBase64Audio(
  audioBase64: string,
  mimeType: string,
  speechRate: number,
  genId: number,
  onStart?: () => void,
  onEnd?: () => void,
): Promise<boolean> {
  if (genId !== speechGenerationId) return false;
  const bytes = base64ToUint8Array(audioBase64);
  const rate = Math.min(1.3, Math.max(0.8, speechRate));

  // Primary: Pre-unlocked shared AudioContext (immune to autoplay gesture expiration after async fetch)
  try {
    const ctx = getSharedAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (genId !== speechGenerationId) return false;
      const decoded = await ctx.decodeAudioData(bytes.slice().buffer);
      if (genId !== speechGenerationId) return false;
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = rate;
      source.connect(ctx.destination);
      activeAudioSource = source;
      source.onended = () => {
        if (activeAudioSource === source) activeAudioSource = null;
        onEnd?.();
      };
      source.start(0);
      onStart?.();
      return true;
    }
  } catch {
    // Fall through to HTMLAudioElement
  }

  // Fallback: Blob URL via HTMLAudioElement
  try {
    if (genId !== speechGenerationId) return false;
    const blob = new Blob([bytes.slice().buffer], { type: mimeType || 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.preload = 'auto';
    audio.volume = 1.0;
    audio.playbackRate = rate;
    activeAudioEl = audio;
    activeAudioUrl = url;

    audio.onended = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeAudioUrl = null;
      }
      if (activeAudioEl === audio) activeAudioEl = null;
      onEnd?.();
    };
    audio.onerror = () => {
      if (activeAudioUrl === url) {
        URL.revokeObjectURL(url);
        activeAudioUrl = null;
      }
      onEnd?.();
    };

    await audio.play();
    onStart?.();
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function speakRussianDevice(
  text: string,
  voicePreset?: VoicePresetId,
  speechRate = 1.0,
  onStart?: () => void,
  onEnd?: () => void,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return false;
  }
  try {
    const preset = getVoicePresetMeta(voicePreset);
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }

    const doSpeak = (voices: SpeechSynthesisVoice[]) => {
      try {
        synth.resume();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ru-RU';
        utterance.volume = 1.0;
        utterance.rate = Math.min(1.4, Math.max(0.65, speechRate * preset.offlineRateMultiplier));
        utterance.pitch = preset.offlinePitch;
        const best = pickBestRussianVoice(voices, preset);
        if (best) utterance.voice = best;
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          onEnd?.();
        };
        utterance.onstart = () => onStart?.();
        utterance.onend = finish;
        utterance.onerror = finish;
        synth.speak(utterance);
        onStart?.();
      } catch {
        onEnd?.();
      }
    };

    const existingVoices = synth.getVoices();
    if (existingVoices.length > 0) {
      doSpeak(existingVoices);
    } else {
      let spoken = false;
      const runOnce = () => {
        if (spoken) return;
        spoken = true;
        doSpeak(synth.getVoices());
      };
      synth.addEventListener?.('voiceschanged', runOnce, { once: true });
      window.setTimeout(runOnce, 250);
    }
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export interface SpeakRussianOptions {
  engine?: VoiceEngine;
  voicePreset?: VoicePresetId;
  speechRate?: number;
  apiBaseUrl?: string;
  demoMode?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

/**
 * Multi-voice Natural Russian speech readout with synchronous AudioContext unlock & local IndexedDB cache:
 * 1) Synchronously unlocks sharedAudioCtx inside click gesture before any await.
 * 2) Checks local IndexedDB cache first -> instant natural voice even 100% offline.
 * 3) When online & ai_natural selected -> synthesizes via /api/ai/tts, caches WAV in IndexedDB, plays via AudioContext.
 * 4) Automatic fallback to Russian device speech synthesis if offline & uncached.
 */
export async function speakRussian(
  text: string,
  options?: SpeakRussianOptions,
): Promise<boolean> {
  // CRITICAL: unlock audio synchronously on the user-click call stack BEFORE any `await`!
  unlockAudioPlayback();
  stopSpeaking();
  const genId = speechGenerationId;

  const cleanedText = text.trim();
  if (!cleanedText) {
    options?.onEnd?.();
    return false;
  }

  const engine = options?.engine ?? 'ai_natural';
  const voicePreset = options?.voicePreset ?? 'kore_warm';
  const speechRate = options?.speechRate ?? 0.98;

  if (engine === 'ai_natural') {
    // 1. Check local IndexedDB cache first (instant, works offline!)
    try {
      const cached = await getCachedTtsClip(cleanedText, voicePreset, speechRate);
      if (genId !== speechGenerationId) return false;
      if (cached?.audioBase64) {
        const ok = await playBase64Audio(
          cached.audioBase64,
          cached.mimeType,
          speechRate,
          genId,
          options?.onStart,
          options?.onEnd,
        );
        if (ok) return true;
      }
    } catch {
      // continue to live synthesis
    }

    // 2. Synthesize online via /api/ai/tts with timeout and save into IndexedDB cache
    if (canReachBackend(options?.apiBaseUrl)) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 14000);
      try {
        const res = await fetch(resolveApiUrl('/api/ai/tts', options?.apiBaseUrl), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: cleanedText, voicePreset, speechRate }),
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);
        if (genId !== speechGenerationId) return false;
        if (res.ok) {
          const data = await res.json();
          if (data.audioBase64) {
            const mimeType = data.mimeType || 'audio/wav';
            saveCachedTtsClip(cleanedText, voicePreset, speechRate, data.audioBase64, mimeType).catch(
              () => {},
            );
            const played = await playBase64Audio(
              data.audioBase64,
              mimeType,
              speechRate,
              genId,
              options?.onStart,
              options?.onEnd,
            );
            if (played) return true;
          }
        }
      } catch {
        window.clearTimeout(timeoutId);
        // fall through seamlessly to device offline TTS
      }
    }
  }

  if (genId !== speechGenerationId) return false;
  return speakRussianDevice(cleanedText, voicePreset, speechRate, options?.onStart, options?.onEnd);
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

export interface AlarmSoundOption {
  id: AlarmSoundId;
  name: string;
  description: string;
}

export const ALARM_SOUND_OPTIONS: AlarmSoundOption[] = [
  {
    id: 'gentle_bell',
    name: 'Мягкий колокольчик',
    description: 'Спокойный нарастающий перезвон, не пугает при срабатывании',
  },
  {
    id: 'morning_chime',
    name: 'Утренний аккорд',
    description: 'Светлая мелодия из четырёх нот с тёплым тембром',
  },
  {
    id: 'clear_pulse',
    name: 'Чёткий сигнал',
    description: 'Отчётливые двойные импульсы — хорошо слышно из другой комнаты',
  },
  {
    id: 'urgent_classic',
    name: 'Настойчивый будильник',
    description: 'Классический ритмичный будильник для важных лекарств',
  },
  {
    id: 'voice_only',
    name: 'Только голос без мелодии',
    description: 'Без сигнала — только голосовое объявление препарата',
  },
];

export function playAlarmSound(soundId: AlarmSoundId = 'gentle_bell', onceOnly = false): () => void {
  if (typeof window === 'undefined' || soundId === 'voice_only') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timerId: number | null = null;
  const ctx = new AudioCtx();
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const patterns: Record<
    Exclude<AlarmSoundId, 'voice_only'>,
    {
      notes: number[];
      stepSec: number;
      durSec: number;
      wave: OscillatorType;
      repeatMs: number;
      baseGain: number;
    }
  > = {
    gentle_bell: {
      notes: [523.25, 659.25, 783.99],
      stepSec: 0.22,
      durSec: 0.5,
      wave: 'sine',
      repeatMs: 2600,
      baseGain: 0.1,
    },
    morning_chime: {
      notes: [440, 554.37, 659.25, 880],
      stepSec: 0.18,
      durSec: 0.55,
      wave: 'triangle',
      repeatMs: 2800,
      baseGain: 0.11,
    },
    clear_pulse: {
      notes: [880, 880, 1046.5],
      stepSec: 0.16,
      durSec: 0.24,
      wave: 'triangle',
      repeatMs: 1900,
      baseGain: 0.14,
    },
    urgent_classic: {
      notes: [987.77, 1318.5, 987.77, 1318.5],
      stepSec: 0.13,
      durSec: 0.18,
      wave: 'square',
      repeatMs: 1500,
      baseGain: 0.08,
    },
  };

  const cfg = patterns[soundId] || patterns.gentle_bell;

  const playCycle = (gainLevel: number) => {
    if (stopped) return;
    const now = ctx.currentTime;
    cfg.notes.forEach((freq, idx) => {
      const startAt = now + idx * cfg.stepSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.exponentialRampToValueAtTime(gainLevel, startAt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + cfg.durSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + cfg.durSec + 0.05);
    });
  };

  let step = 0;
  playCycle(cfg.baseGain);

  if (onceOnly) {
    const closeAfter = Math.round((cfg.notes.length * cfg.stepSec + cfg.durSec + 0.25) * 1000);
    timerId = window.setTimeout(() => {
      if (!stopped) {
        stopped = true;
        ctx.close().catch(() => {});
      }
    }, closeAfter);
  } else {
    timerId = window.setInterval(() => {
      step += 1;
      const level = Math.min(cfg.baseGain * 2.4, cfg.baseGain + step * 0.03);
      playCycle(level);
    }, cfg.repeatMs);
  }

  return () => {
    stopped = true;
    if (timerId !== null) {
      window.clearInterval(timerId);
      window.clearTimeout(timerId);
    }
    ctx.close().catch(() => {});
  };
}

export function playGentleAlarmChime(): () => void {
  return playAlarmSound('gentle_bell', false);
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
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
 * Dual-mode Russian Speech-to-Text with guaranteed microphone permission prompt:
 * 1) Calls navigator.mediaDevices.getUserMedia({ audio: true }) FIRST so the browser
 *    always prompts for microphone access cleanly (and reports clear error if denied).
 * 2) Uses Web Speech API when available; automatically falls back to MediaRecorder +
 *    /api/ai/transcribe when Web Speech is unavailable or returns network/service errors.
 */
export function startRussianVoiceInput(
  onTranscript: (text: string) => void,
  onEnd: () => void,
  options?: {
    extraVocab?: string[];
    apiBaseUrl?: string;
    demoMode?: boolean;
    onError?: (message: string) => void;
  },
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, new () => SpeechRecognitionLike>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  const hasGetUserMedia = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasMediaRecorder = typeof MediaRecorder !== 'undefined';

  if (!Ctor && !(hasGetUserMedia && hasMediaRecorder)) {
    options?.onError?.('Голосовой ввод не поддерживается этим браузером.');
    onEnd();
    return null;
  }

  let stopped = false;
  let finished = false;
  let activeRec: SpeechRecognitionLike | null = null;
  let activeRecorder: MediaRecorder | null = null;
  let activeStream: MediaStream | null = null;
  let autoStopTimer: number | null = null;

  const finishOnce = () => {
    if (finished) return;
    finished = true;
    if (autoStopTimer !== null) {
      window.clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    activeStream?.getTracks().forEach((t) => t.stop());
    activeStream = null;
    onEnd();
  };

  const startMediaRecorderFlow = (stream: MediaStream) => {
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      finishOnce();
      return;
    }
    if (!hasMediaRecorder || !canReachBackend(options?.apiBaseUrl)) {
      stream.getTracks().forEach((t) => t.stop());
      options?.onError?.('Не удалось запустить распознавание речи в этом браузере.');
      finishOnce();
      return;
    }

    activeStream = stream;
    const chunks: Blob[] = [];
    try {
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      activeRecorder = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (chunks.length === 0) {
          finishOnce();
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            if (!base64) {
              finishOnce();
              return;
            }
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
              if (json.text && String(json.text).trim()) {
                onTranscript(correctMedicalSpeech(String(json.text).trim(), options?.extraVocab));
              } else {
                options?.onError?.('Речь не распознана — попробуйте говорить чуть ближе к микрофону.');
              }
            } else {
              options?.onError?.('Не удалось расшифровать запись. Попробуйте ещё раз.');
            }
          } catch {
            options?.onError?.('Ошибка связи при распознавании речи.');
          } finally {
            finishOnce();
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      autoStopTimer = window.setTimeout(() => {
        if (recorder.state === 'recording') {
          recorder.stop();
        }
      }, 6500);
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      options?.onError?.('Не удалось начать запись с микрофона.');
      finishOnce();
    }
  };

  const startSpeechRecognitionFlow = () => {
    if (stopped || !Ctor) {
      finishOnce();
      return;
    }
    try {
      const rec = new Ctor();
      activeRec = rec;
      rec.lang = 'ru-RU';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      let gotResult = false;
      let fellBack = false;

      rec.onresult = (event) => {
        const raw = event.results?.[0]?.[0]?.transcript;
        if (raw) {
          gotResult = true;
          onTranscript(correctMedicalSpeech(raw, options?.extraVocab));
        }
      };

      rec.onerror = (ev) => {
        const errCode = ev?.error || '';
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          if (hasGetUserMedia && hasMediaRecorder && canReachBackend(options?.apiBaseUrl) && errCode === 'service-not-allowed') {
            fellBack = true;
            navigator.mediaDevices
              .getUserMedia({ audio: true })
              .then((s) => startMediaRecorderFlow(s))
              .catch(() => {
                options?.onError?.('Разрешите доступ к микрофону в браузере и повторите попытку.');
                finishOnce();
              });
            return;
          }
          options?.onError?.('Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера.');
          finishOnce();
          return;
        }
        if ((errCode === 'network' || errCode === 'language-not-supported') && hasGetUserMedia && hasMediaRecorder && canReachBackend(options?.apiBaseUrl)) {
          fellBack = true;
          navigator.mediaDevices
            .getUserMedia({ audio: true })
            .then((s) => startMediaRecorderFlow(s))
            .catch(() => {
              options?.onError?.('Не удалось подключить микрофон.');
              finishOnce();
            });
          return;
        }
        if (errCode === 'no-speech') {
          options?.onError?.('Микрофон не услышал речь. Скажите громче после нажатия.');
        } else if (errCode === 'audio-capture') {
          options?.onError?.('Микрофон не найден на этом устройстве.');
        }
        finishOnce();
      };

      rec.onend = () => {
        if (!fellBack) {
          if (!gotResult && !stopped) {
            // Normal end without error or speech
          }
          finishOnce();
        }
      };

      rec.start();
    } catch {
      if (hasGetUserMedia && hasMediaRecorder && canReachBackend(options?.apiBaseUrl)) {
        navigator.mediaDevices
          .getUserMedia({ audio: true })
          .then((s) => startMediaRecorderFlow(s))
          .catch(() => {
            options?.onError?.('Разрешите доступ к микрофону и попробуйте снова.');
            finishOnce();
          });
      } else {
        options?.onError?.('Не удалось запустить голосовой ввод.');
        finishOnce();
      }
    }
  };

  // Step 1: Explicitly request microphone permission via getUserMedia so the browser prompt ALWAYS appears
  if (hasGetUserMedia) {
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          finishOnce();
          return;
        }
        if (Ctor) {
          // Permission is now granted; release probe stream so Web Speech API can claim the mic cleanly
          stream.getTracks().forEach((t) => t.stop());
          startSpeechRecognitionFlow();
        } else {
          startMediaRecorderFlow(stream);
        }
      })
      .catch((err) => {
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          options?.onError?.('Доступ к микрофону запрещён. Нажмите на значок замка в адресной строке и разрешите микрофон.');
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          options?.onError?.('На устройстве не обнаружен микрофон.');
        } else {
          options?.onError?.('Не удалось получить доступ к микрофону.');
        }
        finishOnce();
      });
  } else if (Ctor) {
    startSpeechRecognitionFlow();
  }

  return () => {
    stopped = true;
    if (autoStopTimer !== null) {
      window.clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    if (activeRec) {
      try {
        activeRec.stop();
      } catch {
        // ignore
      }
      activeRec = null;
    }
    if (activeRecorder && activeRecorder.state === 'recording') {
      try {
        activeRecorder.stop();
      } catch {
        // ignore
      }
      return; // let onstop finalize transcription
    }
    finishOnce();
  };
}
