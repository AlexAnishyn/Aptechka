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
  HealthDiaryEntry,
  SafetyAlert,
} from '../types/models';
import { DoctorReportModal } from '../components/DoctorReportModal';
import { askMedicalAssistant } from '../services/aiClient';
import { detectRedFlags } from '../utils/safetyEngine';
import { calculateAdherencePercent } from '../utils/scheduleEngine';
import {
  isSpeechRecognitionSupported,
  speakRussian,
  startRussianVoiceInput,
  stopSpeaking,
} from '../utils/voiceUtils';

interface AssistantScreenProps {
  db: AptetchkaDatabase;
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
  temp: 'Температура',
  sugar: 'Сахар крови',
  symptom: 'Самочувствие',
};

export const AssistantScreen: React.FC<AssistantScreenProps> = ({
  db,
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

  // Diary state
  const [diaryRange, setDiaryRange] = useState<7 | 30>(7);
  const [entryType, setEntryType] = useState<DiaryEntryType>('bp');
  const [valPrimary, setValPrimary] = useState('125');
  const [valSecondary, setValSecondary] = useState('80');
  const [pulse, setPulse] = useState('70');
  const [diaryNote, setDiaryNote] = useState('');
  const [showReport, setShowReport] = useState(false);

  const speechOk = isSpeechRecognitionSupported();

  const adherence7 = useMemo(() => calculateAdherencePercent(db.intake_logs, 7), [db.intake_logs]);
  const adherenceRange = useMemo(
    () => calculateAdherencePercent(db.intake_logs, diaryRange),
    [db.intake_logs, diaryRange],
  );

  const bpPoints = useMemo(() => {
    const cutoff = Date.now() - diaryRange * 86_400_000;
    return db.health_diary
      .filter((e) => e.type === 'bp' && Date.parse(e.recorded_at) >= cutoff)
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  }, [db.health_diary, diaryRange]);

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
      const res = await askMedicalAssistant(text, db, db.chat_messages);
      onAppendMessages(text, res.answer, res.hasWarning, res.isEmergency);
      if (db.settings.voice_readout && res.isEmergency) {
        speakRussian(res.answer);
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
    );
    if (!stop) setListeningChat(false);
  };

  const handleSpeakMsg = (id: string, content: string) => {
    if (speakingId === id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    speakRussian(content);
    window.setTimeout(() => setSpeakingId((prev) => (prev === id ? null : prev)), 9000);
  };

  const handleAddDiarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const pNum = Number(valPrimary.replace(',', '.'));
    if (entryType !== 'symptom' && (Number.isNaN(pNum) || pNum <= 0)) return;

    const sNum = entryType === 'bp' ? Number(valSecondary) : undefined;
    const plNum = entryType === 'bp' && pulse ? Number(pulse) : undefined;

    if (entryType === 'bp' && ((pNum >= 180) || (sNum !== undefined && sNum >= 110))) {
      setEmergencyReasons([`зафиксировано высокое давление ${pNum}/${sNum ?? '—'} мм рт. ст.`]);
    }

    onAddDiaryEntry({
      type: entryType,
      value_primary: entryType === 'symptom' ? 0 : pNum,
      value_secondary: sNum,
      pulse: plNum,
      note: diaryNote.trim() || (entryType === 'symptom' ? 'Отметка самочувствия' : 'Замер добавлен'),
      recorded_at: new Date().toISOString(),
    });
    setDiaryNote('');
  };

  return (
    <div className="space-y-6">
      {/* Urgent Emergency 103 / 112 Card when Red Flags Detected */}
      {emergencyReasons.length > 0 && (
        <section
          role="alert"
          className="rounded-[20px] bg-[#C94436] text-white p-5 sm:p-6 shadow-lg space-y-4"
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
              href="tel:103"
              className="senior-btn min-h-[52px] px-6 rounded-2xl bg-white text-[#C94436] font-bold inline-flex items-center gap-2"
            >
              <PhoneCall className="w-5 h-5" />
              <span>Позвонить 103 (Скорая)</span>
            </a>
            <a
              href="tel:112"
              className="senior-btn min-h-[52px] px-6 rounded-2xl bg-[#1C2421] text-white font-bold inline-flex items-center gap-2"
            >
              <PhoneCall className="w-5 h-5" />
              <span>Позвонить 112</span>
            </a>
            {db.settings.care.contact_phone && (
              <a
                href={`tel:${db.settings.care.contact_phone}`}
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
      <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C2421]">Помощник и дневник</h1>
          <p className="text-sm text-[#52605A] mt-0.5">
            Советчик учитывает ваши курсы и аптечку, не ставит диагнозы и напоминает о безопасности.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] self-start sm:self-auto" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'chat'}
            onClick={() => setSubTab('chat')}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              subTab === 'chat'
                ? 'bg-white text-[#1C2421] shadow-xs'
                : 'text-[#52605A] hover:text-[#1C2421]'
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
                ? 'bg-white text-[#1C2421] shadow-xs'
                : 'text-[#52605A] hover:text-[#1C2421]'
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
            <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 space-y-3">
              <h2 className="font-display font-bold text-base text-[#1C2421]">Быстрые вопросы</h2>
              <div className="space-y-2">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSend(q)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] hover:bg-[#E7F4EE] border border-[#E6E1D8] text-left text-sm font-medium text-[#1C2421] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#2E7D5B]">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="font-display font-bold text-base text-[#1C2421]">
                  Автопроверка безопасности
                </h2>
              </div>
              {safetyAlerts.length === 0 ? (
                <p className="text-sm text-[#52605A]">
                  Дублей по действующему веществу (МНН) и критических конфликтов среди активных курсов не найдено.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {safetyAlerts.map((alert) => (
                    <li
                      key={alert.id}
                      className={`rounded-xl p-3 text-sm ${
                        alert.severity === 'critical'
                          ? 'bg-[#FDECE9] text-[#1C2421] border border-[#EABAB4]'
                          : 'bg-[#FDF2E3] text-[#1C2421] border border-[#E6CFA8]'
                      }`}
                    >
                      <p
                        className={`font-semibold ${
                          alert.severity === 'critical' ? 'text-[#C94436]' : 'text-[#9C5C0A]'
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
          <section className="lg:col-span-8 rounded-[20px] bg-white border border-[#E6E1D8] flex flex-col min-h-[520px]">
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
                          ? 'bg-[#2E7D5B] text-white'
                          : msg.is_emergency
                            ? 'bg-[#FDECE9] border border-[#C94436] text-[#1C2421]'
                            : msg.has_warning
                              ? 'bg-[#FDF2E3] border border-[#E6CFA8] text-[#1C2421]'
                              : 'bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]'
                      }`}
                    >
                      <p className="whitespace-pre-line text-sm sm:text-base leading-relaxed">
                        {msg.content}
                      </p>
                      {!isUser && (
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-[#52605A]">
                            Справочная информация · Не заменяет консультацию врача
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSpeakMsg(msg.id, msg.content)}
                            aria-label="Озвучить ответ помощника"
                            className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-[#2E7D5B] hover:bg-white/70 inline-flex items-center gap-1.5 shrink-0"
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
                <div className="flex items-center gap-2 text-sm text-[#52605A]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2E7D5B]" />
                  <span>Помощник проверяет вашу аптечку и готовит ответ...</span>
                </div>
              )}
              {chatError && (
                <p className="text-sm font-semibold text-[#C94436]">{chatError}</p>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-4 border-t border-[#E6E1D8] flex items-center gap-2"
            >
              {speechOk && (
                <button
                  type="button"
                  onClick={handleVoiceQuestion}
                  aria-label="Задать вопрос голосом"
                  className={`min-h-[48px] min-w-[48px] px-3 rounded-2xl border font-semibold transition-colors flex items-center justify-center ${
                    listeningChat
                      ? 'bg-[#C94436] text-white border-[#C94436]'
                      : 'bg-[#FAF8F5] text-[#1C2421] border-[#E6E1D8] hover:bg-[#EFEAE0]'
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
                className="flex-1 min-h-[48px] px-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421] focus:outline-none focus:border-[#2E7D5B]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Отправить вопрос"
                className="senior-btn min-h-[48px] px-5 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-2 whitespace-nowrap"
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
            className="lg:col-span-5 rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#2E7D5B]" />
              <h2 className="font-display text-lg font-bold text-[#1C2421]">Новый замер</h2>
            </div>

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
                    } else if (t === 'temp') {
                      setValPrimary('36.6');
                    } else if (t === 'sugar') {
                      setValPrimary('5.5');
                    }
                  }}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                    entryType === t
                      ? 'bg-[#E7F4EE] border-[#2E7D5B] text-[#1C2421]'
                      : 'bg-[#FAF8F5] border-[#E6E1D8] text-[#52605A]'
                  }`}
                >
                  {DIARY_TYPE_LABELS[t]}
                </button>
              ))}
            </div>

            {entryType === 'bp' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="bp-sys" className="block text-xs font-medium text-[#52605A] mb-1">
                    Верхнее
                  </label>
                  <input
                    id="bp-sys"
                    type="number"
                    value={valPrimary}
                    onChange={(e) => setValPrimary(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
                  />
                </div>
                <div>
                  <label htmlFor="bp-dia" className="block text-xs font-medium text-[#52605A] mb-1">
                    Нижнее
                  </label>
                  <input
                    id="bp-dia"
                    type="number"
                    value={valSecondary}
                    onChange={(e) => setValSecondary(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
                  />
                </div>
                <div>
                  <label htmlFor="bp-pulse" className="block text-xs font-medium text-[#52605A] mb-1">
                    Пульс
                  </label>
                  <input
                    id="bp-pulse"
                    type="number"
                    value={pulse}
                    onChange={(e) => setPulse(e.target.value)}
                    className="w-full min-h-[46px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
                  />
                </div>
              </div>
            )}

            {(entryType === 'temp' || entryType === 'sugar') && (
              <div>
                <label htmlFor="diary-val" className="block text-xs font-medium text-[#52605A] mb-1">
                  {entryType === 'temp' ? 'Температура (°C)' : 'Сахар крови (ммоль/л)'}
                </label>
                <input
                  id="diary-val"
                  type="text"
                  value={valPrimary}
                  onChange={(e) => setValPrimary(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
                />
              </div>
            )}

            <div>
              <label htmlFor="diary-note" className="block text-xs font-medium text-[#52605A] mb-1">
                Заметка или самочувствие
              </label>
              <input
                id="diary-note"
                type="text"
                value={diaryNote}
                onChange={(e) => setDiaryNote(e.target.value)}
                placeholder="Например: утром после завтрака, спокойное состояние"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>

            <button
              type="submit"
              className="senior-btn w-full min-h-[48px] rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              <span>Сохранить запись</span>
            </button>
          </form>

          {/* Chart + Adherence + Doctor Report */}
          <div className="lg:col-span-7 space-y-5">
            <section className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#1C2421]">
                    Динамика давления и дисциплина приёма
                  </h2>
                  <p className="text-sm text-[#52605A]">
                    Соблюдение графика за {diaryRange} дн.:{' '}
                    <strong className="font-mono-num text-[#2E7D5B]">{adherenceRange}%</strong>
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]">
                  {([7, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setDiaryRange(days)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold ${
                        diaryRange === days
                          ? 'bg-white text-[#1C2421] shadow-xs'
                          : 'text-[#52605A]'
                      }`}
                    >
                      {days} дней
                    </button>
                  ))}
                </div>
              </div>

              {/* Minimalist SVG Chart */}
              {bpPoints.length < 2 ? (
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-6 text-center text-sm text-[#52605A]">
                  Добавьте минимум 2 замера давления, чтобы увидеть график динамики.
                </div>
              ) : (
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-4">
                  <svg viewBox="0 0 520 180" className="w-full h-44" role="img" aria-label="График артериального давления">
                    {[60, 100, 140, 180].map((val) => {
                      const y = 160 - ((val - 50) / 140) * 140;
                      return (
                        <g key={val}>
                          <line x1="36" y1={y} x2="504" y2={y} stroke="#E6E1D8" strokeDasharray="3 3" />
                          <text x="6" y={y + 4} fontSize="10" fill="#52605A" className="font-mono-num">
                            {val}
                          </text>
                        </g>
                      );
                    })}
                    {/* Systolic line */}
                    <polyline
                      fill="none"
                      stroke="#2E7D5B"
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
                    {/* Diastolic line */}
                    <polyline
                      fill="none"
                      stroke="#C97A16"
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
                    {/* Points */}
                    {bpPoints.map((pt, i) => {
                      const x = 44 + (i / Math.max(1, bpPoints.length - 1)) * 452;
                      const ySys = 160 - ((Math.min(190, Math.max(50, pt.value_primary)) - 50) / 140) * 140;
                      const yDia = 160 - ((Math.min(190, Math.max(50, pt.value_secondary ?? 80)) - 50) / 140) * 140;
                      return (
                        <g key={pt.id}>
                          <circle cx={x} cy={ySys} r="4.5" fill="#2E7D5B" stroke="#FFFFFF" strokeWidth="1.5" />
                          <circle cx={x} cy={yDia} r="4" fill="#C97A16" stroke="#FFFFFF" strokeWidth="1.5" />
                        </g>
                      );
                    })}
                  </svg>
                  <div className="flex items-center justify-between text-xs text-[#52605A] mt-2 px-1">
                    <span>Зелёная линия — верхнее (систолическое) · Янтарная — нижнее</span>
                    <span className="font-mono-num">За 7 дн. дисциплина: {adherence7}%</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowReport(true)}
                className="senior-btn w-full min-h-[50px] px-5 rounded-2xl bg-[#1C2421] hover:bg-[#2F3B36] text-white font-semibold inline-flex items-center justify-center gap-2"
              >
                <FileDown className="w-5 h-5" />
                <span>Сформировать PDF-отчёт для врача</span>
              </button>
            </section>

            {/* Recent Diary Entries */}
            <section className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 space-y-3">
              <h3 className="font-display font-bold text-base text-[#1C2421]">
                Последние записи ({db.health_diary.length})
              </h3>
              <div className="divide-y divide-[#E6E1D8]">
                {db.health_diary
                  .slice()
                  .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at))
                  .slice(0, 8)
                  .map((entry) => (
                    <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#1C2421] text-sm sm:text-base">
                          {entry.type === 'bp' && (
                            <span className="font-mono-num">
                              {entry.value_primary}/{entry.value_secondary} мм рт. ст.
                              {entry.pulse ? ` · пульс ${entry.pulse}` : ''}
                            </span>
                          )}
                          {entry.type === 'temp' && (
                            <span className="font-mono-num">{entry.value_primary} °C</span>
                          )}
                          {entry.type === 'sugar' && (
                            <span className="font-mono-num">{entry.value_primary} ммоль/л</span>
                          )}
                          {entry.type === 'symptom' && <span>Самочувствие</span>}
                        </p>
                        <p className="text-sm text-[#52605A]">{entry.note}</p>
                      </div>
                      <span className="text-xs font-mono-num text-[#52605A] shrink-0">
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
          periodDays={diaryRange}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
};
