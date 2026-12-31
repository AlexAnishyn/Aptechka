import { resolveApiUrl } from '../services/aiClient';
import type { AlarmSoundId, PillFormType, VoiceEngine, VoicePresetId } from '../types/models';
import { correctMedicalSpeech } from './speechMedicalCorrector';

export interface AlarmSoundOption {
  id: AlarmSoundId;
  name: string;
  description: string;
}

export const ALARM_SOUND_OPTIONS: AlarmSoundOption[] = [
  {
    id: 'gentle_bell',
    name: 'Мягкий колокольчик',
    description: 'Спокойный перезвон — не пугает и хорошо слышен',
  },
  {
    id: 'morning_chime',
    name: 'Утренний перезвон',
    description: 'Светлая восходящая мелодия из трёх чистых нот',
  },
  {
    id: 'clear_pulse',
    name: 'Чёткий сигнал',
    description: 'Ритмичный двойной звонок — легко услышать из другой комнаты',
  },
  {
    id: 'urgent_classic',
    name: 'Классический будильник',
    description: 'Яркий настойчивый сигнал для важных приёмов',
  },
  {
    id: 'voice_only',
    name: 'Только голос',
    description: 'Без мелодии — сразу спокойное голосовое напоминание',
  },
];

export interface VoicePresetMeta {
  id: VoicePresetId;
  name: string;
  gender: 'female' | 'male';
  tone: string;
  /** Preferred device SpeechSynthesis pitch/rate tweak if offline */
  fallbackPitch: number;
  fallbackRateMul: number;
}

export const VOICE_PRESETS: VoicePresetMeta[] = [
  {
    id: 'kore_warm',
    name: 'Елена',
    gender: 'female',
    tone: 'Тёплый, заботливый, очень разборчивый голос',
    fallbackPitch: 1.02,
    fallbackRateMul: 0.96,
  },
  {
    id: 'zephyr_soft',
    name: 'София',
    gender: 'female',
    tone: 'Мягкий, лёгкий, спокойный женский голос',
    fallbackPitch: 1.12,
    fallbackRateMul: 1.0,
  },
  {
    id: 'aoede_velvet',
    name: 'Мария',
    gender: 'female',
    tone: 'Бархатный, выразительный и плавный голос',
    fallbackPitch: 0.94,
    fallbackRateMul: 0.92,
  },
  {
    id: 'puck_friendly',
    name: 'Артём',
    gender: 'male',
    tone: 'Дружелюбный, живой и бодрый мужской голос',
    fallbackPitch: 0.88,
    fallbackRateMul: 1.02,
  },
  {
    id: 'charon_calm',
    name: 'Дмитрий',
    gender: 'male',
    tone: 'Глубокий, спокойный, уверенный мужской голос',
    fallbackPitch: 0.78,
    fallbackRateMul: 0.92,
  },
  {
    id: 'fenrir_doctor',
    name: 'Сергей',
    gender: 'male',
    tone: 'Чёткая дикторская дикция — идеально для пожилых',
    fallbackPitch: 0.84,
    fallbackRateMul: 0.88,
  },
];

export function getVoicePresetMeta(id?: VoicePresetId): VoicePresetMeta {
  return VOICE_PRESETS.find((v) => v.id === id) || VOICE_PRESETS[0];
}

const COLOR_NAMES_RU: Array<{ hex: string; name: string }> = [
  { hex: '#FFFFFF', name: 'белую' },
  { hex: '#F5EFE2', name: 'кремовую' },
  { hex: '#F5D76E', name: 'жёлтую' },
  { hex: '#F0A85B', name: 'оранжевую' },
  { hex: '#DE6B5D', name: 'красноватую' },
  { hex: '#F2B8C6', name: 'розовую' },
  { hex: '#7EB6E8', name: 'голубую' },
  { hex: '#7AC49A', name: 'зелёную' },
  { hex: '#B68B6B', name: 'коричневую' },
];

export function describeColorRu(hex: string): string {
  const normalized = (hex || '#FFFFFF').toUpperCase();
  const exact = COLOR_NAMES_RU.find((c) => c.hex === normalized);
  return exact ? exact.name : '';
}

export function describeFormRu(form: PillFormType): string {
  switch (form) {
    case 'tablet_round':
      return 'круглую таблетку';
    case 'tablet_oval':
      return 'овальную таблетку';
    case 'capsule':
      return 'капсулу';
    case 'effervescent':
      return 'шипучую таблетку';
    case 'drops':
      return 'капли';
    case 'syrup':
      return 'сироп';
    case 'spray':
      return 'спрей';
    case 'ointment':
      return 'мазь';
    case 'inhaler':
      return 'ингалятор';
    case 'sachet':
      return 'порошок из пакетика';
    case 'ampoule':
      return 'ампулу';
    case 'patch':
      return 'пластырь';
    case 'herbs':
      return 'травяной сбор';
    case 'infusion':
      return 'тёплый настой или чай';
    case 'food_remedy':
      return 'натуральное средство';
    default:
      return 'средство';
  }
}

export function buildDoseVoiceAnnouncement(params: {
  time: string;
  doseText: string;
  name: string;
  colorPrimary: string;
  formType: PillFormType;
  mealRelation: string;
}): string {
  const colorWord = describeColorRu(params.colorPrimary);
  const formWord = describeFormRu(params.formType);
  const mealText =
    params.mealRelation === 'before_meal'
      ? 'до еды'
      : params.mealRelation === 'with_meal'
        ? 'во время еды'
        : params.mealRelation === 'after_meal'
          ? 'после еды'
          : 'независимо от еды';

  const visualDesc = [colorWord, formWord].filter(Boolean).join(' ');
  return `Время приёма ${params.time}. Примите ${params.doseText} препарата ${params.name}. Это ${visualDesc}. Принимать ${mealText}.`;
}

interface AndroidTtsBridge {
  speak: (text: string, rate: number, pitch: number) => void;
  stop: () => void;
  isAvailable?: () => boolean;
}

declare global {
  interface Window {
    AndroidTTS?: AndroidTtsBridge;
    __aptechkaTtsDone?: () => void;
  }
}

// Valid 44-byte silent PCM WAV used to bless the persistent HTMLAudioElement on first user tap
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// Persistent playback handles & shared AudioContext (unlocked synchronously on user gesture)
let sharedAudioEl: HTMLAudioElement | null = null;
let audioElUnlocked = false;
let activeAudioUrl: string | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeSafetyTimer: number | null = null;
let activeOnEndCallback: (() => void) | null = null;
let playbackGeneration = 0;

// Client-side raw TTS cache (stores ArrayBuffer WAV bytes so repeat clicks are instant!)
const clientTtsAudioCache = new Map<string, { bytes: ArrayBuffer; mimeType: string }>();
const MAX_CLIENT_CACHE = 40;

function getPersistentAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    sharedAudioEl.setAttribute('playsinline', 'true');
  }
  return sharedAudioEl;
}

function ensureUnlockedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Synchronously unlocks both Web AudioContext and the persistent HTMLAudioElement
 * inside a user tap/click gesture so async TTS replies play reliably on Android Chrome,
 * iOS Safari, and Android WebView.
 */
export function unlockAudioOnGesture(): void {
  if (typeof window === 'undefined') return;

  const ctx = ensureUnlockedAudioContext();
  if (ctx) {
    try {
      const silentBuf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore unlock errors
    }
  }

  if (!audioElUnlocked) {
    const audio = getPersistentAudioElement();
    if (audio && audio.paused) {
      try {
        audio.muted = true;
        audio.src = SILENT_WAV_DATA_URI;
        const p = audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.muted = false;
            audioElUnlocked = true;
          }).catch(() => {
            audio.muted = false;
          });
        } else {
          audio.muted = false;
          audioElUnlocked = true;
        }
      } catch {
        audio.muted = false;
      }
    }
  }
}

// Auto-unlock audio on the user's very first tap anywhere in the app
if (typeof window !== 'undefined') {
  const handleFirstGesture = () => {
    unlockAudioOnGesture();
  };
  window.addEventListener('pointerdown', handleFirstGesture, { passive: true, capture: true });
  window.addEventListener('touchstart', handleFirstGesture, { passive: true, capture: true });
  window.addEventListener('click', handleFirstGesture, { passive: true, capture: true });
}

function sanitizeTextForSpeech(text: string): string {
  return (text || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/[*_`#]+/g, '')
    .replace(/[•▪▫◦]/g, ', ')
    .replace(/\n+/g, '. ')
    .replace(/\s+/g, ' ')
    .replace(/\.\s*\./g, '.')
    .trim();
}

/**
 * Plays a distinct Web Audio API alarm melody and returns a stop() cleanup function.
 */
export function playAlarmSound(soundId: AlarmSoundId, previewOnce = false): () => void {
  if (soundId === 'voice_only' || typeof window === 'undefined') {
    return () => {};
  }

  unlockAudioOnGesture();
  const ctx = ensureUnlockedAudioContext();
  if (!ctx) return () => {};

  let stopped = false;
  let repeatTimer: number | null = null;
  const activeOscs: OscillatorNode[] = [];

  const playNote = (
    freq: number,
    startOffset: number,
    duration: number,
    type: OscillatorType,
    peakGain: number,
  ) => {
    if (stopped) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, ctx.currentTime + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.05);
      activeOscs.push(osc);
    } catch {
      // ignore audio graph errors
    }
  };

  const triggerPattern = () => {
    if (stopped) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    switch (soundId) {
      case 'morning_chime':
        playNote(523.25, 0.0, 0.42, 'sine', 0.2);
        playNote(659.25, 0.22, 0.45, 'sine', 0.22);
        playNote(783.99, 0.46, 0.65, 'triangle', 0.2);
        break;
      case 'clear_pulse':
        playNote(740, 0.0, 0.2, 'triangle', 0.24);
        playNote(880, 0.24, 0.22, 'triangle', 0.24);
        playNote(740, 0.62, 0.2, 'triangle', 0.24);
        playNote(880, 0.86, 0.26, 'triangle', 0.24);
        break;
      case 'urgent_classic':
        playNote(880, 0.0, 0.14, 'square', 0.14);
        playNote(880, 0.2, 0.14, 'square', 0.14);
        playNote(1046.5, 0.42, 0.18, 'square', 0.15);
        playNote(880, 0.72, 0.14, 'square', 0.14);
        playNote(1046.5, 0.92, 0.22, 'square', 0.15);
        break;
      case 'gentle_bell':
      default:
        playNote(587.33, 0.0, 0.55, 'sine', 0.2);
        playNote(880.0, 0.26, 0.75, 'sine', 0.16);
        break;
    }
  };

  triggerPattern();
  if (!previewOnce) {
    repeatTimer = window.setInterval(triggerPattern, 2600);
  }

  return () => {
    stopped = true;
    if (repeatTimer !== null) {
      window.clearInterval(repeatTimer);
      repeatTimer = null;
    }
    for (const osc of activeOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
  };
}

export function stopSpeaking(): void {
  playbackGeneration++;
  if (activeSafetyTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeSafetyTimer);
    activeSafetyTimer = null;
  }
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }
  if (sharedAudioEl) {
    try {
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.pause();
      sharedAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }
  if (typeof window !== 'undefined') {
    window.__aptechkaTtsDone = undefined;
    try {
      window.AndroidTTS?.stop?.();
    } catch {
      // ignore
    }
    if ('speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    }
  }
  const cb = activeOnEndCallback;
  activeOnEndCallback = null;
  cb?.();
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function pickBestRussianDeviceVoice(gender: 'female' | 'male'): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ru'));
  if (ruVoices.length === 0) return null;

  const naturalPreferred = ruVoices.filter((v) =>
    /google|milena|irina|pavel|yuri|katya|microsoft|natural|online|enhanced|premium|siri/i.test(
      v.name,
    ),
  );
  const pool = naturalPreferred.length > 0 ? naturalPreferred : ruVoices;

  const genderHint =
    gender === 'male'
      ? /pavel|yuri|dmitry|dmitri|maxim|aleksandr|sergey|artem|male|муж/i
      : /milena|irina|katya|elena|svetlana|dariya|tatyana|female|жен|google русский/i;

  return pool.find((v) => genderHint.test(v.name)) || pool[0];
}

function waitForVoices(timeoutMs = 350): Promise<void> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve();
  }
  if (window.speechSynthesis.getVoices().length > 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(t);
      resolve();
    };
    const t = window.setTimeout(done, timeoutMs);
    window.speechSynthesis.addEventListener('voiceschanged', done, { once: true });
  });
}

export interface SpeakOptions {
  engine?: VoiceEngine;
  voicePreset?: VoicePresetId;
  speechRate?: number;
  apiBaseUrl?: string;
  demoMode?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}

/**
 * Fallback playback via native Android TTS bridge (inside Capacitor APK) or
 * device's built-in SpeechSynthesis engine (works 100% offline).
 */
export async function speakRussianDevice(text: string, options: SpeakOptions = {}): Promise<void> {
  const cleanText = sanitizeTextForSpeech(text);
  const gen = ++playbackGeneration;
  if (typeof window === 'undefined' || !cleanText) {
    options.onEnd?.();
    return;
  }

  const preset = getVoicePresetMeta(options.voicePreset);
  const baseRate = options.speechRate ?? 0.95;
  const computedRate = Math.min(1.4, Math.max(0.7, baseRate * preset.fallbackRateMul));
  const computedPitch = preset.fallbackPitch;

  // 1. Native Android APK TextToSpeech bridge (always works audibly in Android WebView!)
  if (window.AndroidTTS && typeof window.AndroidTTS.speak === 'function') {
    return new Promise((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (activeSafetyTimer !== null) {
          window.clearTimeout(activeSafetyTimer);
          activeSafetyTimer = null;
        }
        if (window.__aptechkaTtsDone === finish) {
          window.__aptechkaTtsDone = undefined;
        }
        activeOnEndCallback = null;
        options.onEnd?.();
        resolve();
      };

      activeOnEndCallback = () => {
        finished = true;
        resolve();
      };
      window.__aptechkaTtsDone = finish;

      const estimatedMs = Math.max(3500, Math.min(35_000, cleanText.length * 120));
      activeSafetyTimer = window.setTimeout(finish, estimatedMs);

      try {
        options.onStart?.();
        window.AndroidTTS!.speak(cleanText.slice(0, 750), computedRate, computedPitch);
      } catch {
        finish();
      }
    });
  }

  // 2. Standard browser SpeechSynthesis (Android Chrome, iOS Safari, Desktop)
  if (!('speechSynthesis' in window)) {
    options.onEnd?.();
    return;
  }

  await waitForVoices(300);
  if (gen !== playbackGeneration) return;

  return new Promise((resolve) => {
    try {
      const wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      if (wasBusy) {
        window.speechSynthesis.cancel();
      }
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = 'ru-RU';
      utterance.rate = computedRate;
      utterance.pitch = computedPitch;

      const ruVoice = pickBestRussianDeviceVoice(preset.gender);
      if (ruVoice) utterance.voice = ruVoice;

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        if (activeSafetyTimer !== null) {
          window.clearTimeout(activeSafetyTimer);
          activeSafetyTimer = null;
        }
        activeOnEndCallback = null;
        options.onEnd?.();
        resolve();
      };

      activeOnEndCallback = () => {
        finished = true;
        resolve();
      };

      utterance.onstart = () => {
        if (gen !== playbackGeneration) return;
        options.onStart?.();
      };
      utterance.onend = finish;
      utterance.onerror = finish;

      // Safety timer guarantees clean UI recovery on headless/silent environments
      const estimatedMs = Math.max(3000, Math.min(28_000, cleanText.length * 115));
      activeSafetyTimer = window.setTimeout(finish, estimatedMs);

      const triggerSpeak = () => {
        if (gen !== playbackGeneration || finished) return;
        try {
          options.onStart?.();
          window.speechSynthesis.speak(utterance);
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        } catch {
          finish();
        }
      };

      // Only delay briefly if we just cancelled an active utterance (avoids breaking mobile gesture token when idle!)
      if (wasBusy) {
        window.setTimeout(triggerSpeak, 40);
      } else {
        triggerSpeak();
      }
    } catch {
      options.onEnd?.();
      resolve();
    }
  });
}

async function playAudioBufferOrElement(
  bytes: ArrayBuffer,
  mimeType: string,
  gen: number,
  options: SpeakOptions,
): Promise<boolean> {
  // 1. Prefer the persistent gesture-unlocked HTMLAudioElement FIRST (most reliable on Android Chrome, iOS Safari & Android WebView!)
  const audio = getPersistentAudioElement();
  if (audio && gen === playbackGeneration) {
    const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
    const blobUrl = URL.createObjectURL(blob);
    if (activeAudioUrl) {
      try {
        URL.revokeObjectURL(activeAudioUrl);
      } catch {
        // ignore
      }
    }
    activeAudioUrl = blobUrl;

    const playedViaAudio = await new Promise<boolean>((resolve) => {
      let finished = false;
      const cleanup = (ok: boolean) => {
        if (finished) return;
        finished = true;
        if (activeSafetyTimer !== null) {
          window.clearTimeout(activeSafetyTimer);
          activeSafetyTimer = null;
        }
        audio.onended = null;
        audio.onerror = null;
        if (activeAudioUrl === blobUrl) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // ignore
          }
          activeAudioUrl = null;
        }
        activeOnEndCallback = null;
        if (ok) options.onEnd?.();
        resolve(ok);
      };

      activeOnEndCallback = () => {
        finished = true;
        resolve(true);
      };

      audio.onended = () => cleanup(true);
      audio.onerror = () => cleanup(false);

      activeSafetyTimer = window.setTimeout(() => cleanup(true), 35_000);

      try {
        audio.pause();
        audio.muted = false;
        audio.volume = 1;
        audio.src = blobUrl;
        audio.load();
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (gen !== playbackGeneration) {
                cleanup(true);
                return;
              }
              audioElUnlocked = true;
              options.onStart?.();
            })
            .catch(() => {
              cleanup(false);
            });
        } else {
          options.onStart?.();
        }
      } catch {
        cleanup(false);
      }
    });

    if (playedViaAudio || gen !== playbackGeneration) return true;
  }

  // 2. Fallback: Web Audio API on the unlocked AudioContext
  const ctx = ensureUnlockedAudioContext();
  if (ctx && gen === playbackGeneration) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const cloned = bytes.slice(0);
      const audioBuffer = await ctx.decodeAudioData(cloned);
      if (gen !== playbackGeneration) return true;

      return await new Promise<boolean>((resolve) => {
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        activeBufferSource = source;

        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          if (activeSafetyTimer !== null) {
            window.clearTimeout(activeSafetyTimer);
            activeSafetyTimer = null;
          }
          if (activeBufferSource === source) activeBufferSource = null;
          activeOnEndCallback = null;
          options.onEnd?.();
          resolve(true);
        };

        activeOnEndCallback = () => {
          finished = true;
          resolve(true);
        };

        source.onended = finish;
        const maxDurationMs = Math.max(2500, Math.ceil(audioBuffer.duration * 1000) + 1200);
        activeSafetyTimer = window.setTimeout(finish, maxDurationMs);

        options.onStart?.();
        source.start(0);
      });
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Natural Russian speech synthesis via server TTS with gesture-unlocked mobile playback,
 * generous mobile network timeout (14s), and seamless fallback to native Android TTS / device speech.
 */
export async function speakRussian(text: string, options: SpeakOptions = {}): Promise<void> {
  const cleanText = sanitizeTextForSpeech(text);
  if (!cleanText) {
    options.onEnd?.();
    return;
  }

  stopSpeaking();
  const gen = ++playbackGeneration;

  // Synchronously unlock both AudioContext & persistent <audio> inside the click/tap gesture!
  unlockAudioOnGesture();

  const engine = options.engine || 'ai_natural';
  const preset = options.voicePreset || 'kore_warm';
  const rate = options.speechRate ?? 0.95;

  if (engine === 'device_offline' || options.demoMode) {
    await speakRussianDevice(cleanText, options);
    return;
  }

  const cacheKey = `${preset}|${Math.round(rate * 10)}|${cleanText.slice(0, 600)}`;
  let audioData = clientTtsAudioCache.get(cacheKey);

  if (!audioData) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 14_000);
      const res = await fetch(resolveApiUrl('/api/ai/tts', options.apiBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText.slice(0, 700),
          voicePreset: preset,
          speechRate: rate,
        }),
        signal: controller.signal,
      });
      window.clearTimeout(timeout);

      if (gen !== playbackGeneration) return;

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (data.audioBase64) {
          const bytes = base64ToArrayBuffer(data.audioBase64);
          audioData = { bytes, mimeType: data.mimeType || 'audio/wav' };
          if (clientTtsAudioCache.size >= MAX_CLIENT_CACHE) {
            const oldest = clientTtsAudioCache.keys().next().value;
            if (oldest) clientTtsAudioCache.delete(oldest);
          }
          clientTtsAudioCache.set(cacheKey, audioData);
        }
      }
    } catch {
      // Timed out or offline -> seamless native Android TTS / device fallback below
    }
  }

  if (gen !== playbackGeneration) return;

  if (audioData) {
    const played = await playAudioBufferOrElement(audioData.bytes, audioData.mimeType, gen, options);
    if (played) return;
  }

  if (gen !== playbackGeneration) return;
  await speakRussianDevice(cleanText, options);
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous?: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: {
    results: ArrayLike<
      ArrayLike<{ transcript: string }> & { isFinal?: boolean }
    >;
  }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const hasWebSpeech = Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  const hasRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';
  return hasWebSpeech || hasRecorder;
}

export interface VoiceInputOptions {
  /** Extra words (e.g., current pharmacy medications) to snap noisy Russian speech onto */
  extraVocab?: string[];
  apiBaseUrl?: string;
  demoMode?: boolean;
  /** Called with live interim words as the user speaks */
  onInterim?: (text: string) => void;
  /** Optional error callback for clear Russian user feedback */
  onError?: (message: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Audio read error'));
    reader.readAsDataURL(blob);
  });
}

function startRecorderFallback(
  onResult: (transcript: string) => void,
  onEnd?: () => void,
  options: VoiceInputOptions = {},
): () => void {
  let stopped = false;
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let autoStopTimer: number | null = null;

  const cleanup = () => {
    if (autoStopTimer !== null) {
      window.clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
  };

  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((mediaStream) => {
      if (stopped) {
        mediaStream.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = mediaStream;
      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';
      recorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
      const chunks: Blob[] = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        cleanup();
        if (chunks.length === 0) {
          onEnd?.();
          return;
        }
        try {
          const audioBlob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' });
          const audioBase64 = await blobToBase64(audioBlob);
          const res = await fetch(resolveApiUrl('/api/ai/transcribe', options.apiBaseUrl), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: audioBlob.type || 'audio/webm',
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { text?: string };
            const raw = (data.text || '').trim();
            if (raw) {
              const corrected = correctMedicalSpeech(raw, options.extraVocab || []);
              onResult(corrected);
            } else {
              options.onError?.('Речь не распознана. Попробуйте говорить чуть громче и ближе к микрофону.');
            }
          } else {
            options.onError?.('Голосовой ввод недоступен без браузерного распознавания или интернета.');
          }
        } catch {
          options.onError?.('Не удалось распознать запись голоса.');
        } finally {
          onEnd?.();
        }
      };

      recorder.start();
      autoStopTimer = window.setTimeout(() => {
        if (recorder && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 6500);
    })
    .catch(() => {
      cleanup();
      options.onError?.('Нет доступа к микрофону. Разрешите доступ к микрофону в настройках браузера.');
      onEnd?.();
    });

  return () => {
    stopped = true;
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
    } else {
      cleanup();
      onEnd?.();
    }
  };
}

export function startRussianVoiceInput(
  onResult: (transcript: string) => void,
  onEnd?: () => void,
  options: VoiceInputOptions = {},
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  unlockAudioOnGesture();
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;

  if (!Ctor) {
    if (typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined') {
      return startRecorderFallback(onResult, onEnd, options);
    }
    options.onError?.('Голосовой ввод не поддерживается этим браузером.');
    return null;
  }

  const rec = new Ctor();
  rec.lang = 'ru-RU';
  rec.interimResults = true;
  rec.maxAlternatives = 3;

  let delivered = false;
  let lastInterim = '';

  rec.onresult = (ev) => {
    if (delivered) return;
    const len = ev.results?.length || 0;
    if (len === 0) return;

    let finalParts: string[] = [];
    let interimParts: string[] = [];
    let hasFinal = false;

    for (let i = 0; i < len; i++) {
      const result = ev.results[i];
      const best = result?.[0]?.transcript?.trim() || '';
      if (!best) continue;
      if (result.isFinal) {
        hasFinal = true;
        finalParts.push(best);
      } else {
        interimParts.push(best);
      }
    }

    const liveText = [...finalParts, ...interimParts].join(' ').trim();
    if (liveText) {
      lastInterim = liveText;
      options.onInterim?.(liveText);
    }

    if (hasFinal && finalParts.length > 0) {
      delivered = true;
      const raw = finalParts.join(' ').trim();
      const corrected = correctMedicalSpeech(raw, options.extraVocab || []);
      onResult(corrected);
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
  };

  rec.onerror = (ev) => {
    if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
      options.onError?.('Нет доступа к микрофону. Разрешите микрофон в настройках браузера.');
    } else if (ev?.error === 'no-speech') {
      options.onError?.('Речь не услышана. Нажмите кнопку и произнесите команду чётко.');
    }
    onEnd?.();
  };

  rec.onend = () => {
    // If browser stopped before marking isFinal, still deliver what it heard!
    if (!delivered && lastInterim.trim()) {
      delivered = true;
      const corrected = correctMedicalSpeech(lastInterim.trim(), options.extraVocab || []);
      onResult(corrected);
    }
    onEnd?.();
  };

  try {
    rec.start();
  } catch {
    onEnd?.();
    return null;
  }

  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
  };
}
