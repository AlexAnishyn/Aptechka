import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  FileDown,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Plus,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AptetchkaDatabase,
  DiaryEntryType,
  FamilyMember,
  HealthDiaryEntry,
  SafetyAlert,
} from '../types/models';
import { DoctorReportModal } from '../components/DoctorReportModal';
import { cleanTelHref } from '../components/FamilySwitcher';
import { askMedicalAssistant } from '../services/aiClient';
import { detectRedFlags } from '../utils/safetyEngine';
import { calculateAdherencePercent } from '../utils/scheduleEngine';
import { parseVoiceVitals } from '../utils/speechMedicalCorrector';
import {
  isSpeechRecognitionSupported,
  speakRussian,
  startRussianVoiceInput,
  stopSpeaking,
} from '../utils/voiceUtils';

interface AssistantScreenProps {
  db: AptetchkaDatabase;
  activeMember: FamilyMember;
  safetyAlerts: SafetyAlert[];
  onAppendMessages: (userText: string, assistantText: string, hasWarning: boolean, isEmergency: boolean) => void;
  onAddDiaryEntry: (entry: Omit<HealthDiaryEntry, 'id'>) => void;
}

const QUICK_PROMPTS = [
  'Проверить совместимость моих лекарств',
  'Можно ли пить кофе или грейпфрут с моим курсом?',
  'Что в моей аптечке от головной боли?',
  'Объясни мой последний рецепт',
];

const DIARY_TYPE_LABELS: Record<DiaryEntryType, string> = {
  bp: 'Давление и пульс',
  spo2: 'Кислород (SpO₂)',
  temp: 'Температура',
  symptom: 'Самочувствие',
};

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  db,
  activeMember,
  safetyAlerts,
  onAppendMessages,
  onAddDiaryEntry,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'diary'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [emergencyReasons, setEmergencyReasons] = useState<string[]>([]);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listeningChat, setListeningChat] = useState(false);
  const [listeningDiary, setListeningDiary] = useState(false);
  const [voiceDiaryHint, setVoiceDiaryHint] = useState<string | null>(null);

  // Diary state
  const [diaryRange, setDiaryRange] = useState<7 | 30>(7);
  const [entryType, setEntryType] = useState<DiaryEntryType>('bp');
  const [valPrimary, setValPrimary] = useState('125');
  const [valSecondary, setValSecondary] = useState('80');
  const [pulse, setPulse] = useState('70');
  const [diaryNote, setDiaryNote] = useState('');
  const [showReport, setShowReport] = useState(false);

  const speechOk = isSpeechRecognitionSupported();
  const extraVocab = useMemo(() => db.medications.map((m) => m.name), [db.medications]);

  const memberLogs = useMemo(
    () => db.intake_logs.filter((l) => !l.member_id || l.member_id === activeMember.id),
    [db.intake_logs, activeMember.id],
  );

  const memberDiary = useMemo(
    () => db.health_diary.filter((e) => !e.member_id || e.member_id === activeMember.id),
    [db.health_diary, activeMember.id],
  );

  const adherence7 = useMemo(() => calculateAdherencePercent(memberLogs, 7), [memberLogs]);
  const adherenceRange = useMemo(
    () => calculateAdherencePercent(memberLogs, diaryRange),
    [memberLogs, diaryRange],
  );

  const bpPoints = useMemo(() => {
    const cutoff = Date.now() - diaryRange * 86_400_000;
    return memberDiary
      .filter((e) => e.type === 'bp' && Date.parse(e.recorded_at) >= cutoff)
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  }, [memberDiary, diaryRange]);

  const handleSend = async (customText?: string) => {
    const text = (customText ?? input).trim();
    if (!text || sending) return;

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
          demoMode: db.settings.demo_mode,
        }).catch(() => {});
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Ошибка ответа помощника');
    } finally {
      setSending(false);
    }
  };

  const handleVoiceQuestion = () => {
    if (listeningChat) return;
    setListeningChat(true);
    const stop = startRussianVoiceInput(
      (transcript) => setInput(transcript),
      () => setListeningChat(false),
      {
        extraVocab,
        apiBaseUrl: db.settings.api_base_url,
        demoMode: db.settings.demo_mode,
      },
    );
    if (!stop) setListeningChat(false);
  };

  const handleVoiceDiary = () => {
    if (listeningDiary) return;
    setListeningDiary(true);
    setVoiceDiaryHint(
      'Говорите, например: «давление 135 на 85, пульс 72», «кислород 98» или «температура 37.2»',
    );
    const stop = startRussianVoiceInput(
      (transcript) => {
        const parsed = parseVoiceVitals(transcript);
        if (parsed.type === 'bp' && parsed.value_primary) {
          setEntryType('bp');
          setValPrimary(String(parsed.value_primary));
          if (parsed.value_secondary) setValSecondary(String(parsed.value_secondary));
          if (parsed.pulse) setPulse(String(parsed.pulse));
          setDiaryNote(parsed.note || transcript);
          setVoiceDiaryHint(
            `Распознано давление: ${parsed.value_primary}/${parsed.value_secondary ?? '—'}${parsed.pulse ? `, пульс ${parsed.pulse}` : ''}. Проверьте и сохраните.`,
          );
        } else if (parsed.type === 'spo2' && parsed.value_primary) {
          setEntryType('spo2');
          setValPrimary(String(parsed.value_primary));
          setDiaryNote(parsed.note || transcript);
          setVoiceDiaryHint(`Распознан кислород в крови (SpO₂): ${parsed.value_primary}%.`);
        } else if (parsed.type === 'temp' && parsed.value_primary) {
          setEntryType('temp');
          setValPrimary(String(parsed.value_primary));
          setDiaryNote(parsed.note || transcript);
          setVoiceDiaryHint(`Распознана температура: ${parsed.value_primary} °C.`);
        } else {
          setDiaryNote(transcript);
          setVoiceDiaryHint(`Заметка записана голосом: «${transcript}».`);
        }
      },
      () => setListeningDiary(false),
      {
        extraVocab,
        apiBaseUrl: db.settings.api_base_url,
      },
    );
    if (!stop) setListeningDiary(false);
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

  const handleAddDiarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pNum = Number(valPrimary.replace(',', '.'));
    if (entryType !== 'symptom' && (Number.isNaN(pNum) || pNum <= 0)) return;

    const sNum = entryType === 'bp' ? Number(valSecondary) : undefined;
    const plNum = entryType === 'bp' && pulse ? Number(pulse) : undefined;

    if (entryType === 'bp' && (pNum >= 180 || (sNum !== undefined && sNum >= 110))) {
      setEmergencyReasons([`зафиксировано высокое давление ${pNum}/${sNum ?? '—'} мм рт. ст.`]);
    } else if (entryType === 'spo2' && pNum < 92) {
      setEmergencyReasons([`низкий уровень кислорода в крови SpO₂ ${pNum}%`]);
    }

    onAddDiaryEntry({
      member_id: activeMember.id,
      type: entryType,
      value_primary: entryType === 'symptom' ? 0 : pNum,
      value_secondary: sNum,
      pulse: plNum,
      note: diaryNote.trim() || (entryType === 'symptom' ? 'Отметка самочувствия' : 'Замер добавлен'),
      recorded_at: new Date().toISOString(),
    });
    setDiaryNote('');
    setVoiceDiaryHint(null);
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

      {/* Header & Sub-tab Selector */}
      <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            Помощник и дневник · {activeMember.name}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Работает даже без интернета: учитывает курсы профиля «{activeMember.name}», аптечку и базу совместимости.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] self-start sm:self-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'chat'}
            onClick={() => setSubTab('chat')}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              subTab === 'chat'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Умный советчик
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'diary'}
            onClick={() => setSubTab('diary')}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              subTab === 'diary'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Дневник и PDF-отчёт
          </button>
        </div>
      </div>

      {/* Sub-tab 1: AI Chat & SafetyEngine */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Quick Prompts + SafetyEngine Status */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-3">
              <h2 className="font-display font-bold text-base text-[var(--text-primary)]">Быстрые вопросы</h2>
              <div className="space-y-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSend(q)}
                    className="app-btn w-full min-h-[46px] px-3.5 py-2.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-soft)] border border-[var(--border-soft)] text-left text-sm font-medium text-[var(--text-primary)] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-[var(--accent-text)]">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
                  Автопроверка безопасности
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
                          : 'bg-[var(--warn-soft)] text-[var(--text-primary)] border-[var(--warn-border)]'
                      }`}
                    >
                      <p
                        className={`font-semibold ${
                          alert.severity === 'critical' ? 'text-[var(--danger-text)]' : 'text-[var(--warn-text)]'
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
                            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-surface)] inline-flex items-center gap-1.5 shrink-0"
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
                  className={`min-h-[48px] min-w-[48px] px-3 rounded-2xl border font-semibold transition-colors flex items-center justify-center ${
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
                placeholder="Спросите про лекарства, еду или симптомы..."
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Отправить вопрос"
                className="senior-btn min-h-[48px] px-5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-btn-text)] font-semibold inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Спросить</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Sub-tab 2: Health Diary & Doctor PDF Report */}
      {subTab === 'diary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Entry Form */}
          <form
            onSubmit={handleAddDiarySubmit}
            className="lg:col-span-5 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-[var(--accent-text)]" />
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">Новый замер</h2>
              </div>
              {speechOk && (
                <button
                  type="button"
                  onClick={handleVoiceDiary}
                  aria-label="Надиктовать замер голосом"
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                    listeningDiary
                      ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent-border)] hover:opacity-90'
                  }`}
                >
                  {listeningDiary ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{listeningDiary ? 'Слушаю...' : 'Надиктовать'}</span>
                </button>
              )}
            </div>

            {voiceDiaryHint && (
              <p className="text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-xl px-3 py-2">
                {voiceDiaryHint}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(DIARY_TYPE_LABELS) as DiaryEntryType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setEntryType(t);
                    if (t === 'bp') {
                      setValPrimary('125');
                      setValSecondary('80');
                    } else if (t === 'spo2') {
                      setValPrimary('98');
                    } else if (t === 'temp') {
                      setValPrimary('36.6');
                    }
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                    entryType === t
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
                  }`}
                >
                  {DIARY_TYPE_LABELS[t]}
                </button>
              ))}
            </div>

            {entryType === 'bp' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="bp-sys" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Верхнее
                  </label>
                  <input
                    id="bp-sys"
                    type="number"
                    value={valPrimary}
                    onChange={(e) => setValPrimary(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor="bp-dia" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Нижнее
                  </label>
                  <input
                    id="bp-dia"
                    type="number"
                    value={valSecondary}
                    onChange={(e) => setValSecondary(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label htmlFor="bp-pulse" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Пульс
                  </label>
                  <input
                    id="bp-pulse"
                    type="number"
                    value={pulse}
                    onChange={(e) => setPulse(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
                  />
                </div>
              </div>
            )}

            {(entryType === 'temp' || entryType === 'spo2') && (
              <div>
                <label htmlFor="diary-val" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {entryType === 'temp'
                    ? 'Температура (°C)'
                    : 'Кислород в крови SpO₂ (%) — норма 95–100%'}
                </label>
                <input
                  id="diary-val"
                  type="text"
                  value={valPrimary}
                  onChange={(e) => setValPrimary(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
                />
              </div>
            )}

            <div>
              <label htmlFor="diary-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Заметка или самочувствие
              </label>
              <input
                id="diary-note"
                type="text"
                value={diaryNote}
                onChange={(e) => setDiaryNote(e.target.value)}
                placeholder="Например: утром после завтрака, спокойное состояние"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
              />
            </div>

            <button
              type="submit"
              className="senior-btn w-full min-h-[48px] rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              <span>Сохранить запись</span>
            </button>
          </form>

          {/* Chart + Adherence + Doctor Report */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Динамика давления и дисциплина приёма
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Соблюдение графика за {diaryRange} дн.:{' '}
                    <strong className="font-mono-num text-[var(--accent-text)]">{adherenceRange}%</strong>
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]">
                  {([7, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setDiaryRange(days)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                        diaryRange === days
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {days} дней
                    </button>
                  ))}
                </div>
              </div>

              {/* Minimalist SVG Chart */}
              {bpPoints.length < 2 ? (
                <div className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-6 text-center text-sm text-[var(--text-secondary)]">
                  Добавьте минимум 2 замера давления для «{activeMember.name}», чтобы увидеть график динамики.
                </div>
              ) : (
                <div className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-4">
                  <svg viewBox="0 0 520 180" className="w-full h-44" role="img" aria-label="График артериального давления">
                    {[60, 100, 140, 180].map((val) => {
                      const y = 160 - ((val - 50) / 140) * 140;
                      return (
                        <g key={val}>
                          <line x1="36" y1={y} x2="504" y2={y} stroke="var(--border-soft)" strokeDasharray="3 3" />
                          <text x="6" y={y + 4} fontSize="10" fill="var(--text-secondary)" className="font-mono-num">
                            {val}
                          </text>
                        </g>
                      );
                    })}
                    <polyline
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={bpPoints
                        .map((pt, i) => {
                          const x = 44 + (i / Math.max(1, bpPoints.length - 1)) * 452;
                          const y = 160 - ((Math.min(190, Math.max(50, pt.value_primary)) - 50) / 140) * 140;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                    <polyline
                      fill="none"
                      stroke="var(--warn)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={bpPoints
                        .map((pt, i) => {
                          const x = 44 + (i / Math.max(1, bpPoints.length - 1)) * 452;
                          const dia = pt.value_secondary ?? 80;
                          const y = 160 - ((Math.min(190, Math.max(50, dia)) - 50) / 140) * 140;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                    {bpPoints.map((pt, i) => {
                      const x = 44 + (i / Math.max(1, bpPoints.length - 1)) * 452;
                      const ySys = 160 - ((Math.min(190, Math.max(50, pt.value_primary)) - 50) / 140) * 140;
                      const yDia = 160 - ((Math.min(190, Math.max(50, pt.value_secondary ?? 80)) - 50) / 140) * 140;
                      return (
                        <g key={pt.id}>
                          <circle cx={x} cy={ySys} r="4.5" fill="var(--accent)" stroke="var(--bg-surface)" strokeWidth="1.5" />
                          <circle cx={x} cy={yDia} r="4" fill="var(--warn)" stroke="var(--bg-surface)" strokeWidth="1.5" />
                        </g>
                      );
                    })}
                  </svg>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] mt-2 px-1">
                    <span>Основная линия — верхнее · Янтарная — нижнее</span>
                    <span className="font-mono-num">За 7 дн. дисциплина: {adherence7}%</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowReport(true)}
                className="senior-btn w-full min-h-[50px] px-5 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center justify-center gap-2"
              >
                <FileDown className="w-5 h-5" />
                <span>Сформировать PDF-отчёт для врача</span>
              </button>
            </section>

            {/* Recent Diary Entries */}
            <section className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-[var(--text-primary)]">
                Последние записи ({memberDiary.length})
              </h3>
              <div className="divide-y divide-[var(--border-soft)]">
                {memberDiary
                  .slice()
                  .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
                  .slice(0, 8)
                  .map((entry) => (
                    <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[var(--text-primary)] text-sm sm:text-base">
                          {entry.type === 'bp' && (
                            <span className="font-mono-num">
                              {entry.value_primary}/{entry.value_secondary} мм рт. ст.
                              {entry.pulse ? ` · пульс ${entry.pulse}` : ''}
                            </span>
                          )}
                          {entry.type === 'temp' && (
                            <span className="font-mono-num">{entry.value_primary} °C</span>
                          )}
                          {entry.type === 'spo2' && (
                            <span
                              className={`font-mono-num ${
                                entry.value_primary < 92 ? 'text-[var(--danger-text)]' : ''
                              }`}
                            >
                              SpO₂ {entry.value_primary}%
                            </span>
                          )}
                          {entry.type === 'symptom' && <span>Самочувствие</span>}
                        </p>
                        <p className="text-sm text-[var(--text-secondary)]">{entry.note}</p>
                      </div>
                      <span className="text-xs font-mono-num text-[var(--text-secondary)] shrink-0">
                        {new Date(entry.recorded_at).toLocaleString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {showReport && (
        <DoctorReportModal
          db={db}
          member={activeMember}
          periodDays={diaryRange}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
};
