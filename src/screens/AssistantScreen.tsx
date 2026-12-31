import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  FamilyMember,
  SafetyAlert,
} from '../types/models';
import { cleanTelHref } from '../utils/phoneUtils';
import { askMedicalAssistant } from '../services/aiClient';
import { detectRedFlags } from '../utils/safetyEngine';
import {
  isSpeechRecognitionSupported,
  speakRussian,
  startRussianVoiceInput,
  stopSpeaking,
  unlockAudioOnGesture,
} from '../utils/voiceUtils';

interface AssistantScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  safetyAlerts: SafetyAlert[];
  onAppendMessages: (userText: string, assistantText: string, hasWarning: boolean, isEmergency: boolean) => void;
}

const QUICK_PROMPTS = [
  'Разобрать мой график с народными средствами',
  'Можно ли пить чай с мёдом с моими таблетками?',
  'Проверить совместимость моих лекарств',
  'Что в моей аптечке от головной боли?',
];

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  db,
  activeMember,
  safetyAlerts,
  onAppendMessages,
}) => {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [emergencyReasons, setEmergencyReasons] = useState<string[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listeningChat, setListeningChat] = useState(false);
  const stopVoiceRef = React.useRef<(() => void) | null>(null);

  const speechOk = isSpeechRecognitionSupported();
  const extraVocab = useMemo(() => db.medications.map((m) => m.name), [db.medications]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;
    unlockAudioOnGesture();

    const flags = detectRedFlags(text);
    if (flags.isEmergency) {
      setEmergencyReasons(flags.reasons);
    }

    setSending(true);
    setChatError(null);
    if (!customText) setInput('');

    try {
      const res = await askMedicalAssistant(text, db, db.chat_messages, activeMember);
      onAppendMessages(text, res.answer, res.hasWarning, res.isEmergency);
      if (db.settings.voice_readout && res.isEmergency) {
        speakRussian(res.answer, {
          engine: db.settings.voice_engine,
          voicePreset: db.settings.voice_preset,
          speechRate: db.settings.speech_rate,
          apiBaseUrl: db.settings.api_base_url,
        }).catch(() => {});
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Ошибка ответа помощника');
    } finally {
      setSending(false);
    }
  };

  const handleVoiceQuestion = () => {
    unlockAudioOnGesture();
    if (listeningChat) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListeningChat(false);
      return;
    }
    setListeningChat(true);
    const stop = startRussianVoiceInput(
      (transcript) => setInput(transcript),
      () => {
        setListeningChat(false);
        stopVoiceRef.current = null;
      },
      {
        extraVocab,
        apiBaseUrl: db.settings.api_base_url,
        onInterim: (partial) => setInput(partial),
      },
    );
    stopVoiceRef.current = stop;
    if (!stop) setListeningChat(false);
  };

  const handleSpeakMsg = (id: string, content: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    speakRussian(content, {
      engine: db.settings.voice_engine,
      voicePreset: db.settings.voice_preset,
      speechRate: db.settings.speech_rate,
      apiBaseUrl: db.settings.api_base_url,
      onStart: () => setSpeakingId(id),
      onEnd: () => setSpeakingId((prev) => (prev === id ? null : prev)),
    }).catch(() => {
      setSpeakingId((prev) => (prev === id ? null : prev));
    });
  };

  return (
    <div className="space-y-6">
      {/* Urgent Emergency 103 / 112 Card when Red Flags Detected */}
      {emergencyReasons.length > 0 && (
        <section
          role="alert"
          className="rounded-[20px] bg-[var(--danger)] text-white p-5 sm:p-6 shadow-lg space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-7 h-7 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold">
                Срочно обратитесь за экстренной помощью
              </h2>
              <p className="text-sm sm:text-base text-white/95">
                Обнаружены опасные признаки: {emergencyReasons.join(', ')}. Пожалуйста, не ждите и
                позвоните в скорую помощь.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={cleanTelHref(db.settings.care.emergency_phone || '103')}
              className="senior-btn min-h-[52px] px-6 rounded-2xl bg-white text-[#B23326] font-bold inline-flex items-center gap-2"
            >
              <PhoneCall className="w-5 h-5" />
              <span>Позвонить {db.settings.care.emergency_phone || '103'} (Скорая)</span>
            </a>
            <a
              href="tel:112"
              className="senior-btn min-h-[52px] px-6 rounded-2xl bg-[#111917] text-white font-bold inline-flex items-center gap-2"
            >
              <PhoneCall className="w-5 h-5" />
              <span>Позвонить 112</span>
            </a>
            {db.settings.care.contact_phone && (
              <a
                href={cleanTelHref(db.settings.care.contact_phone)}
                className="senior-btn min-h-[52px] px-5 rounded-2xl bg-white/15 hover:bg-white/25 text-white font-semibold inline-flex items-center gap-2"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Позвонить: {db.settings.care.contact_name || 'Близкому'}</span>
              </a>
            )}
          </div>
        </section>
      )}

      {/* Header */}
      <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">Помощник</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5">
          Отвечает на любые вопросы — и остаётся вашим экспертом по здоровью, лекарствам и расписанию.
        </p>
      </div>

      {/* Chat & SafetyEngine */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Quick Prompts + SafetyEngine Status */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Быстрые вопросы</h2>
            <div className="space-y-2">
              {QUICK_PROMPTS.map((q, idx) => {
                const tones = ['violet', 'blue', 'emerald', 'amber'] as const;
                return (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    data-tone={tones[idx % tones.length]}
                    onClick={() => handleSend(q)}
                    className="btn-glow app-btn w-full min-h-[46px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-soft)] border border-[var(--border-soft)] text-left text-sm font-medium text-[var(--text-primary)] transition-all cursor-pointer"
                  >
                    {q}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-3">
            <div className="flex items-center gap-2 text-[var(--accent-text)]">
              <ShieldCheck className="w-5 h-5" />
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
                Забота и подсказки по графику
              </h2>
            </div>
            {safetyAlerts.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                Дублей по действующему веществу (МНН) и критических конфликтов среди активных курсов не найдено.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {safetyAlerts.map((alert) => (
                  <li
                    key={alert.id}
                    className={`rounded-xl p-3 text-sm border ${
                      alert.severity === 'critical'
                        ? 'bg-[var(--danger-soft)] text-[var(--text-primary)] border-[var(--danger-border)]'
                        : alert.severity === 'info'
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] border-[var(--accent-border)]'
                          : 'bg-[var(--warn-soft)] text-[var(--text-primary)] border-[var(--warn-border)]'
                    }`}
                  >
                    <p
                      className={`font-semibold ${
                        alert.severity === 'critical'
                          ? 'text-[var(--danger-text)]'
                          : alert.severity === 'info'
                            ? 'text-[var(--accent-text)]'
                            : 'text-[var(--warn-text)]'
                      }`}
                    >
                      {alert.title}
                    </p>
                    <p className="mt-1 text-xs sm:text-sm leading-snug">{alert.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Right: Chat Feed & Composer */}
        <section className="lg:col-span-8 app-card bg-[var(--bg-surface)] border-[var(--border-soft)] flex flex-col min-h-[520px]">
          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[520px]">
            {db.chat_messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isSpeaking = speakingId === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3.5 space-y-2 ${
                      isUser
                        ? 'bg-[var(--accent)] text-[var(--accent-btn-text)]'
                        : msg.is_emergency
                          ? 'bg-[var(--danger-soft)] border border-[var(--danger-border)] text-[var(--text-primary)]'
                          : msg.has_warning
                            ? 'bg-[var(--warn-soft)] border border-[var(--warn-border)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]'
                    }`}
                  >
                    <p className="whitespace-pre-line text-sm sm:text-base leading-relaxed">
                      {msg.content}
                    </p>
                    {!isUser && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          Справочная информация · Не заменяет консультацию врача
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSpeakMsg(msg.id, msg.content)}
                          aria-label="Озвучить ответ помощника"
                          className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-surface)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                          <span>{isSpeaking ? 'Стоп' : 'Озвучить'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
                <span>Помощник проверяет вашу аптечку и готовит ответ...</span>
              </div>
            )}
            {chatError && (
              <p className="text-sm font-semibold text-[var(--danger-text)]">{chatError}</p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-4 border-t border-[var(--border-soft)] flex items-center gap-2"
          >
            {speechOk && (
              <button
                type="button"
                onClick={handleVoiceQuestion}
                aria-label="Задать вопрос голосом"
                className={`min-h-[48px] min-w-[48px] px-3 rounded-2xl border font-semibold transition-colors flex items-center justify-center cursor-pointer ${
                  listeningChat
                    ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                {listeningChat ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            )}
            <label htmlFor="assistant-chat-input" className="sr-only">
              Ваш вопрос медицинскому помощнику
            </label>
            <input
              id="assistant-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Задайте любой вопрос — про лекарства, здоровье или на любую тему..."
              className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Отправить вопрос"
              className="senior-btn min-h-[48px] px-5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-btn-text)] font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Спросить</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
