import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Mic,
  MicOff,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AptetchkaDatabase, Medication } from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { getExpiryInfo, toIsoDate } from '../utils/scheduleEngine';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

type PharmacyFilter = 'all' | 'low' | 'expiring' | 'expired';

interface PharmacyScreenProps {
  db: AptetchkaDatabase;
  onOpenAddModal: () => void;
  onAdjustQuantity: (medId: string, delta: number) => void;
  onDeleteMedication: (medId: string) => void;
}

export const PharmacyScreen: React.FC<PharmacyScreenProps> = ({
  db,
  onOpenAddModal,
  onAdjustQuantity,
  onDeleteMedication,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PharmacyFilter>('all');
  const [guideMed, setGuideMed] = useState<Medication | null>(null);
  const [listening, setListening] = useState(false);

  const todayStr = useMemo(() => toIsoDate(new Date()), []);
  const speechOk = isSpeechRecognitionSupported();

  const counts = useMemo(() => {
    let low = 0;
    let expiring = 0;
    let expired = 0;
    for (const m of db.medications) {
      if (m.quantity_current <= db.settings.low_stock_threshold) low++;
      const exp = getExpiryInfo(m.expiry_date, todayStr, db.settings.expiry_warning_days);
      if (exp.status === 'expired') expired++;
      else if (exp.status === 'expiring_soon') expiring++;
    }
    return { all: db.medications.length, low, expiring, expired };
  }, [db.medications, db.settings.low_stock_threshold, db.settings.expiry_warning_days, todayStr]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.medications.filter((m) => {
      const exp = getExpiryInfo(m.expiry_date, todayStr, db.settings.expiry_warning_days);
      if (filter === 'low' && m.quantity_current > db.settings.low_stock_threshold) return false;
      if (filter === 'expiring' && exp.status !== 'expiring_soon') return false;
      if (filter === 'expired' && exp.status !== 'expired') return false;

      if (!q) return true;
      const haystack = `${m.name} ${m.inn} ${m.dosage} ${m.indications} ${m.simple_guide.purpose}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [db.medications, filter, query, todayStr, db.settings.low_stock_threshold, db.settings.expiry_warning_days]);

  const handleVoiceSearch = () => {
    if (listening) return;
    setListening(true);
    const stop = startRussianVoiceInput(
      (text) => setQuery(text),
      () => setListening(false),
    );
    if (!stop) setListening(false);
  };

  const filterOptions: Array<{ id: PharmacyFilter; label: string; count: number }> = [
    { id: 'all', label: 'Все', count: counts.all },
    { id: 'low', label: 'Заканчиваются', count: counts.low },
    { id: 'expiring', label: 'Истекает срок', count: counts.expiring },
    { id: 'expired', label: 'Просрочено', count: counts.expired },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Smart Search */}
      <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1C2421]">Домашняя аптечка</h1>
            <p className="text-sm text-[#52605A] mt-0.5">
              Ищите по названию, действующему веществу (МНН) или симптому — например, «от головы» или «давление».
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="senior-btn min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>Добавить лекарство</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-[#52605A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="pharmacy-search" className="sr-only">
              Поиск лекарств по названию, МНН или симптому
            </label>
            <input
              id="pharmacy-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Название, МНН или симптом (от головы, давление, живот)..."
              className="w-full min-h-[48px] pl-12 pr-10 rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421] placeholder:text-[#52605A]/75 focus:outline-none focus:border-[#2E7D5B]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-[#52605A] hover:bg-[#E6E1D8]/60"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {speechOk && (
            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label="Голосовой поиск по аптечке"
              className={`min-h-[48px] min-w-[48px] px-3.5 rounded-2xl border font-medium transition-colors flex items-center justify-center gap-2 ${
                listening
                  ? 'bg-[#C94436] text-white border-[#C94436]'
                  : 'bg-[#FAF8F5] text-[#1C2421] border-[#E6E1D8] hover:bg-[#EFEAE0]'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span className="hidden sm:inline text-sm">{listening ? 'Слушаю...' : 'Голос'}</span>
            </button>
          )}
        </div>

        {/* Interactive Filter Segmented Bar */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Фильтр аптечки">
          {filterOptions.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(opt.id)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[#1C2421] text-white'
                    : 'bg-[#FAF8F5] text-[#52605A] border border-[#E6E1D8] hover:text-[#1C2421]'
                }`}
              >
                {opt.label} ({opt.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Medications Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-[20px] bg-white border border-[#E6E1D8] p-8 text-center space-y-2">
          <p className="font-display text-lg font-bold text-[#1C2421]">Препараты не найдены</p>
          <p className="text-sm text-[#52605A]">
            Попробуйте изменить запрос или добавьте лекарство в домашнюю аптечку.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((med) => {
            const exp = getExpiryInfo(med.expiry_date, todayStr, db.settings.expiry_warning_days);
            const pct = med.quantity_total > 0
              ? Math.min(100, Math.round((med.quantity_current / med.quantity_total) * 100))
              : 0;
            const isLow = med.quantity_current <= db.settings.low_stock_threshold;

            return (
              <article
                key={med.id}
                className={`rounded-[20px] border p-5 flex flex-col justify-between gap-4 ${
                  exp.status === 'expired'
                    ? 'bg-[#FFF9F8] border-[#EABAB4]'
                    : 'bg-white border-[#E6E1D8]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start gap-4">
                    <PillAvatar
                      formType={med.form_type}
                      colorPrimary={med.color_primary}
                      colorSecondary={med.color_secondary}
                      hasScoreLine={med.has_score_line}
                      photoPath={med.photo_path}
                      size={64}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-lg font-bold text-[#1C2421] leading-snug">
                          {med.name}{' '}
                          <span className="font-normal text-[#52605A]">{med.dosage}</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => onDeleteMedication(med.id)}
                          aria-label={`Удалить ${med.name} из аптечки`}
                          className="w-10 h-10 -mt-1 -mr-1 rounded-xl flex items-center justify-center text-[#52605A] hover:text-[#C94436] hover:bg-[#FDECE9] transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-sm text-[#52605A] truncate">{med.inn}</p>
                      <p className="text-sm text-[#1C2421] mt-1.5 line-clamp-2">{med.indications}</p>
                    </div>
                  </div>

                  {/* Stock bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className={isLow ? 'font-semibold text-[#C97A16]' : 'text-[#52605A]'}>
                        Осталось {med.quantity_current} из {med.quantity_total} {med.unit}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(med.id, -1)}
                          aria-label={`Уменьшить остаток ${med.name}`}
                          className="w-9 h-9 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1C2421]"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(med.id, 1)}
                          aria-label={`Увеличить остаток ${med.name}`}
                          className="w-9 h-9 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1C2421]"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#EFECE6] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isLow ? 'bg-[#C97A16]' : 'bg-[#2E7D5B]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {/* Expiry status */}
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-sm flex items-center gap-2 ${
                      exp.status === 'expired'
                        ? 'bg-[#FDECE9] text-[#C94436] font-semibold'
                        : exp.status === 'expiring_soon'
                          ? 'bg-[#FDF2E3] text-[#9C5C0A] font-medium'
                          : 'bg-[#FAF8F5] text-[#52605A]'
                    }`}
                  >
                    {exp.status !== 'ok' && <AlertCircle className="w-4 h-4 shrink-0" />}
                    <span>
                      {exp.status === 'expired'
                        ? `Просрочено (${med.expiry_date}). Не принимать! Утилизировать.`
                        : exp.status === 'expiring_soon'
                          ? `Срок годности истекает через ${exp.daysRemaining} дн. (до ${med.expiry_date})`
                          : `Годен до ${med.expiry_date}`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setGuideMed(med)}
                  className="senior-btn w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#FAF8F5] hover:bg-[#E7F4EE] border border-[#E6E1D8] text-[#1C2421] font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  <BookOpen className="w-4 h-4 text-[#2E7D5B]" />
                  <span>Инструкция простыми словами</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Simple Guide Modal */}
      {guideMed && (
        <div
          className="fixed inset-0 z-50 bg-[#1C2421]/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[20px] bg-white border border-[#E6E1D8] p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <PillAvatar
                  formType={guideMed.form_type}
                  colorPrimary={guideMed.color_primary}
                  colorSecondary={guideMed.color_secondary}
                  hasScoreLine={guideMed.has_score_line}
                  size={52}
                />
                <div>
                  <h2 id="guide-modal-title" className="font-display text-xl font-bold text-[#1C2421]">
                    {guideMed.name} {guideMed.dosage}
                  </h2>
                  <p className="text-sm text-[#52605A]">{guideMed.inn}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideMed(null)}
                aria-label="Закрыть инструкцию"
                className="w-11 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1C2421]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-4">
                <p className="font-display font-bold text-sm text-[#2E7D5B]">Для чего применяется</p>
                <p className="text-[#1C2421] mt-1">{guideMed.simple_guide.purpose}</p>
              </div>
              <div className="rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-4">
                <p className="font-display font-bold text-sm text-[#2E7D5B]">Как пить с едой</p>
                <p className="text-[#1C2421] mt-1">{guideMed.simple_guide.with_food}</p>
              </div>
              <div className="rounded-2xl bg-[#FDF2E3] border border-[#E6CFA8] p-4">
                <p className="font-display font-bold text-sm text-[#9C5C0A]">Чего избегать</p>
                <p className="text-[#1C2421] mt-1">{guideMed.simple_guide.avoid}</p>
              </div>
              <div className="rounded-2xl bg-[#FDECE9] border border-[#EABAB4] p-4">
                <p className="font-display font-bold text-sm text-[#C94436]">Когда срочно к врачу</p>
                <p className="text-[#1C2421] mt-1">{guideMed.simple_guide.see_doctor}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGuideMed(null)}
              className="senior-btn w-full min-h-[48px] rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold"
            >
              Понятно, закрыть
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
