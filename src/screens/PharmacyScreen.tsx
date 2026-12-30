import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  Check,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShoppingBag,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import type { AptetchkaDatabase, Medication } from '../types/models';
import { PillAvatar } from '../components/PillAvatar';
import { EditMedicationModal } from '../components/EditMedicationModal';
import { calculateStockForecast, getExpiryInfo, toIsoDate } from '../utils/scheduleEngine';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

type PharmacyFilter = 'all' | 'natural' | 'low' | 'expiring' | 'expired';

interface PharmacyScreenProps {
  db: AptetchkaDatabase;
  loadingImageMedIds?: string[];
  onOpenAddModal: () => void;
  onAdjustQuantity: (medId: string, delta: number) => void;
  onUpdateMedication?: (medId: string, patch: Partial<Medication>) => void;
  onDeleteMedication: (medId: string) => void;
  onRefreshMedicationImage?: (medId: string) => void;
}

export const PharmacyScreen: React.FC<PharmacyScreenProps> = ({
  db,
  loadingImageMedIds = [],
  onOpenAddModal,
  onAdjustQuantity,
  onUpdateMedication,
  onDeleteMedication,
  onRefreshMedicationImage,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PharmacyFilter>('all');
  const [guideMed, setGuideMed] = useState<Medication | null>(null);
  const [editingMed, setEditingMed] = useState<Medication | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [copiedList, setCopiedList] = useState(false);

  const pharmacyMeds = useMemo(
    () => db.medications.filter((m) => m.in_pharmacy !== false),
    [db.medications],
  );

  const prescribedMedIds = useMemo(
    () => new Set(db.courses.filter((c) => Boolean(c.prescription_id)).map((c) => c.medication_id)),
    [db.courses],
  );

  const todayStr = useMemo(() => toIsoDate(new Date()), []);
  const speechOk = isSpeechRecognitionSupported();
  const extraVocab = useMemo(() => pharmacyMeds.map((m) => m.name), [pharmacyMeds]);

  const forecastMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateStockForecast>>();
    for (const m of pharmacyMeds) {
      map.set(m.id, calculateStockForecast(m, db.courses, todayStr));
    }
    return map;
  }, [pharmacyMeds, db.courses, todayStr]);

  const shoppingItems = useMemo(() => {
    return pharmacyMeds
      .map((m) => ({
        med: m,
        forecast: forecastMap.get(m.id)!,
        exp: getExpiryInfo(m.expiry_date, todayStr, db.settings.expiry_warning_days),
      }))
      .filter(
        ({ forecast, exp }) =>
          forecast.urgency === 'empty' ||
          forecast.urgency === 'critical' ||
          forecast.urgency === 'soon' ||
          exp.status === 'expired',
      );
  }, [pharmacyMeds, forecastMap, todayStr, db.settings.expiry_warning_days]);

  const handleShareShoppingList = async () => {
    const lines = shoppingItems.map(({ med, forecast, exp }) => {
      const reason =
        exp.status === 'expired'
          ? 'просрочено — заменить'
          : forecast.urgency === 'empty'
            ? 'закончилось'
            : forecast.headline.toLowerCase();
      return `• ${med.name} ${med.dosage} (${med.inn}) — ${reason}`;
    });
    const text = `Список покупок в аптеку:\n${lines.join('\n')}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Список в аптеку', text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopiedList(true);
        window.setTimeout(() => setCopiedList(false), 3000);
      }
    } catch {
      // cancelled
    }
  };

  const counts = useMemo(() => {
    let natural = 0;
    let low = 0;
    let expiring = 0;
    let expired = 0;
    for (const m of pharmacyMeds) {
      if (m.category === 'natural_remedy') natural++;
      const fc = forecastMap.get(m.id);
      if (
        m.quantity_current <= db.settings.low_stock_threshold ||
        fc?.urgency === 'empty' ||
        fc?.urgency === 'critical' ||
        fc?.urgency === 'soon'
      ) {
        low++;
      }
      const exp = getExpiryInfo(m.expiry_date, todayStr, db.settings.expiry_warning_days);
      if (exp.status === 'expired') expired++;
      else if (exp.status === 'expiring_soon') expiring++;
    }
    return { all: pharmacyMeds.length, natural, low, expiring, expired };
  }, [pharmacyMeds, forecastMap, db.settings.low_stock_threshold, db.settings.expiry_warning_days, todayStr]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pharmacyMeds.filter((m) => {
      const exp = getExpiryInfo(m.expiry_date, todayStr, db.settings.expiry_warning_days);
      if (filter === 'natural' && m.category !== 'natural_remedy') return false;
      if (filter === 'low' && m.quantity_current > db.settings.low_stock_threshold) return false;
      if (filter === 'expiring' && exp.status !== 'expiring_soon') return false;
      if (filter === 'expired' && exp.status !== 'expired') return false;

      if (!q) return true;
      const haystack = `${m.name} ${m.inn} ${m.dosage} ${m.indications} ${m.preparation_note || ''} ${m.simple_guide.purpose}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [pharmacyMeds, filter, query, todayStr, db.settings.low_stock_threshold, db.settings.expiry_warning_days]);

  const handleVoiceSearch = () => {
    if (listening) return;
    setListening(true);
    setVoiceError(null);
    const stop = startRussianVoiceInput(
      (text) => setQuery(text),
      () => setListening(false),
      {
        extraVocab,
        apiBaseUrl: db.settings.api_base_url,
        demoMode: db.settings.demo_mode,
        onError: (msg) => setVoiceError(msg),
      },
    );
    if (!stop) setListening(false);
  };

  const filterOptions: Array<{ id: PharmacyFilter; label: string; count: number }> = [
    { id: 'all', label: 'Все', count: counts.all },
    { id: 'natural', label: 'Народные', count: counts.natural },
    { id: 'low', label: 'Заканчиваются', count: counts.low },
    { id: 'expiring', label: 'Истекает срок', count: counts.expiring },
    { id: 'expired', label: 'Просрочено', count: counts.expired },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Smart Search */}
      <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">Домашняя аптечка</h1>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Общий запас лекарств семьи. Ищите по названию, веществу (МНН) или симптому — например, «от головы» или «давление».
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddModal}
            data-tone="emerald"
            className="btn-glow senior-btn app-btn min-h-[48px] px-5 py-2.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>Добавить лекарство</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-[var(--text-secondary)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="pharmacy-search" className="sr-only">
              Поиск лекарств по названию, МНН или симптому
            </label>
            <input
              id="pharmacy-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Название, МНН или симптом (от головы, давление, живот)..."
              className="w-full min-h-[48px] pl-12 pr-10 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Очистить поиск"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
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
              data-tone={listening ? 'rose' : 'violet'}
              className={`btn-glow min-h-[48px] min-w-[48px] px-3.5 rounded-2xl border font-medium transition-all flex items-center justify-center gap-2 ${
                listening
                  ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span className="hidden sm:inline text-sm">{listening ? 'Слушаю...' : 'Голос'}</span>
            </button>
          )}
        </div>

        {voiceError && (
          <p role="alert" className="text-xs font-semibold text-[var(--danger-text)]">
            {voiceError}
          </p>
        )}

        {/* Interactive Filter Segmented Bar */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Фильтр аптечки">
          {filterOptions.map((opt) => {
            const active = filter === opt.id;
            const tone =
              opt.id === 'natural'
                ? 'emerald'
                : opt.id === 'low'
                  ? 'amber'
                  : opt.id === 'expiring'
                    ? 'amber'
                    : opt.id === 'expired'
                      ? 'rose'
                      : 'blue';
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-tone={tone}
                onClick={() => setFilter(opt.id)}
                className={`btn-glow min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-btn-text)]'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border border-[var(--border-soft)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label} ({opt.count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Smart Shopping List Banner when items run low or expire */}
      {shoppingItems.length > 0 && (
        <section
          aria-label="Список покупок в аптеку"
          className="app-card bg-[var(--warn-soft)] border-[var(--warn-border)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[var(--warn-text)]">
              <ShoppingBag className="w-5 h-5 shrink-0" />
              <div>
                <h2 className="font-display font-bold text-base text-[var(--text-primary)]">
                  Пора докупить в аптеке ({shoppingItems.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Рассчитано автоматически по вашим активным курсам и срокам годности
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleShareShoppingList}
              className="app-btn min-h-[40px] px-4 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              {copiedList ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              <span>{copiedList ? 'Список скопирован' : 'Отправить список в аптеку'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {shoppingItems.map(({ med, forecast, exp }) => (
              <span
                key={med.id}
                className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--warn-border)] text-xs font-semibold text-[var(--text-primary)]"
              >
                {med.name} {med.dosage} ·{' '}
                <span className={exp.status === 'expired' || forecast.urgency === 'critical' || forecast.urgency === 'empty' ? 'text-[var(--danger-text)]' : 'text-[var(--warn-text)]'}>
                  {exp.status === 'expired'
                    ? 'просрочено'
                    : forecast.daysLeft !== null
                      ? `на ${forecast.daysLeft} дн.`
                      : 'закончилось'}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Medications Grid */}
      {filtered.length === 0 ? (
        <div className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-8 text-center space-y-2">
          <p className="font-display text-lg font-bold text-[var(--text-primary)]">Препараты не найдены</p>
          <p className="text-sm text-[var(--text-secondary)]">
            Попробуйте изменить запрос или добавьте лекарство в домашнюю аптечку.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((med, idx) => {
            const exp = getExpiryInfo(med.expiry_date, todayStr, db.settings.expiry_warning_days);
            const forecast = forecastMap.get(med.id) || calculateStockForecast(med, db.courses, todayStr);
            const pct =
              med.quantity_total > 0
                ? Math.min(100, Math.round((med.quantity_current / med.quantity_total) * 100))
                : 0;
            const isLow =
              med.quantity_current <= db.settings.low_stock_threshold ||
              forecast.urgency === 'empty' ||
              forecast.urgency === 'critical' ||
              forecast.urgency === 'soon';

            return (
              <article
                key={med.id}
                data-slot={exp.status === 'expired' ? undefined : idx % 6}
                className={`app-med-card p-5 flex flex-col justify-between gap-4 transition-colors ${
                  exp.status === 'expired'
                    ? 'bg-[var(--danger-soft)] border-[var(--danger-border)]'
                    : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start gap-4">
                    <div className="relative shrink-0">
                      <PillAvatar
                        formType={med.form_type}
                        colorPrimary={med.color_primary}
                        colorSecondary={med.color_secondary}
                        hasScoreLine={med.has_score_line}
                        photoPath={med.photo_path}
                        cleanPhoto
                        size={78}
                        className="shadow-xs"
                      />
                      {loadingImageMedIds.includes(med.id) && (
                        <div
                          aria-label="Подбираем фото препарата"
                          className="absolute inset-0 rounded-2xl bg-white/75 flex items-center justify-center"
                        >
                          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
                        </div>
                      )}
                      {onRefreshMedicationImage && !loadingImageMedIds.includes(med.id) && (
                        <button
                          type="button"
                          onClick={() => onRefreshMedicationImage(med.id)}
                          title="Найти или обновить фото упаковки"
                          aria-label={`Обновить фото ${med.name}`}
                          className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[var(--bg-surface)] border border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--accent-text)] shadow-xs flex items-center justify-center"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-display text-lg font-bold text-[var(--text-primary)] leading-snug">
                          {med.name}{' '}
                          <span className="font-normal text-[var(--text-secondary)]">{med.dosage}</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => onDeleteMedication(med.id)}
                          aria-label={`Удалить ${med.name} из аптечки`}
                          className="w-10 h-10 -mt-1 -mr-1 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--danger-text)] hover:bg-[var(--danger-soft)] transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)] truncate flex items-center gap-1.5">
                        {med.category === 'natural_remedy' && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] shrink-0">
                            <Leaf className="w-3.5 h-3.5" />
                            <span>Народное</span>
                            <span aria-hidden="true">·</span>
                          </span>
                        )}
                        <span className="truncate">{med.inn}</span>
                      </p>
                      {prescribedMedIds.has(med.id) && (
                        <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[11px] font-bold text-[var(--accent-text)]">
                          <Stethoscope className="w-3 h-3 shrink-0" />
                          <span>По рецепту врача</span>
                        </span>
                      )}
                      <p className="text-sm text-[var(--text-primary)] mt-1.5 line-clamp-2">{med.indications}</p>
                      {med.preparation_note && (
                        <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                          {med.preparation_note}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Stock bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className={isLow ? 'font-semibold text-[var(--warn-text)]' : 'text-[var(--text-secondary)]'}>
                        Осталось {med.quantity_current} из {med.quantity_total} {med.unit}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(med.id, -1)}
                          aria-label={`Уменьшить остаток ${med.name}`}
                          className="w-9 h-9 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--text-primary)]"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustQuantity(med.id, 1)}
                          aria-label={`Увеличить остаток ${med.name}`}
                          className="w-9 h-9 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--text-primary)]"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isLow ? 'var(--warn)' : 'var(--accent)',
                        }}
                      />
                    </div>

                    {/* Smart Stock Run-Out Forecast */}
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 border ${
                        forecast.urgency === 'empty' || forecast.urgency === 'critical'
                          ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-text)]'
                          : forecast.urgency === 'soon'
                            ? 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn-text)]'
                            : forecast.urgency === 'ok'
                              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent-text)]'
                              : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>{forecast.headline}</span>
                    </div>
                  </div>

                  {/* Expiry status */}
                  <div
                    className={`rounded-xl px-3.5 py-2.5 text-sm flex items-center gap-2 border ${
                      exp.status === 'expired'
                        ? 'bg-[var(--danger-soft)] border-[var(--danger-border)] text-[var(--danger-text)] font-semibold'
                        : exp.status === 'expiring_soon'
                          ? 'bg-[var(--warn-soft)] border-[var(--warn-border)] text-[var(--warn-text)] font-medium'
                          : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)]'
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

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setGuideMed(med)}
                    className="senior-btn app-btn min-h-[46px] px-3 py-2.5 bg-[var(--bg-surface)]/85 hover:bg-[var(--accent-soft)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                    <span className="truncate">Инструкция</span>
                  </button>
                  {onUpdateMedication && (
                    <button
                      type="button"
                      onClick={() => setEditingMed(med)}
                      aria-label={`Редактировать ${med.name}`}
                      className="senior-btn app-btn min-h-[46px] px-3 py-2.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      <span className="truncate">Редактировать</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Simple Guide Modal */}
      {guideMed && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-6 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <PillAvatar
                  formType={guideMed.form_type}
                  colorPrimary={guideMed.color_primary}
                  colorSecondary={guideMed.color_secondary}
                  hasScoreLine={guideMed.has_score_line}
                  photoPath={guideMed.photo_path}
                  cleanPhoto
                  size={60}
                />
                <div>
                  <h2 id="guide-modal-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
                    {guideMed.name} {guideMed.dosage}
                  </h2>
                  <p className="text-sm text-[var(--text-secondary)]">{guideMed.inn}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideMed(null)}
                aria-label="Закрыть инструкцию"
                className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-4">
                <p className="font-display font-bold text-sm text-[var(--accent-text)]">Для чего применяется</p>
                <p className="text-[var(--text-primary)] mt-1">{guideMed.simple_guide.purpose}</p>
              </div>
              <div className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-4">
                <p className="font-display font-bold text-sm text-[var(--accent-text)]">Как пить с едой</p>
                <p className="text-[var(--text-primary)] mt-1">{guideMed.simple_guide.with_food}</p>
              </div>
              <div className="rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn-border)] p-4">
                <p className="font-display font-bold text-sm text-[var(--warn-text)]">Чего избегать</p>
                <p className="text-[var(--text-primary)] mt-1">{guideMed.simple_guide.avoid}</p>
              </div>
              <div className="rounded-2xl bg-[var(--danger-soft)] border border-[var(--danger-border)] p-4">
                <p className="font-display font-bold text-sm text-[var(--danger-text)]">Когда срочно к врачу</p>
                <p className="text-[var(--text-primary)] mt-1">{guideMed.simple_guide.see_doctor}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGuideMed(null)}
              className="senior-btn w-full min-h-[48px] rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold"
            >
              Понятно, закрыть
            </button>
          </div>
        </div>
      )}

      {/* Edit Medication Modal */}
      {editingMed && onUpdateMedication && (
        <EditMedicationModal
          medication={editingMed}
          onSave={(medId, patch) => {
            onUpdateMedication(medId, patch);
            setEditingMed(null);
          }}
          onClose={() => setEditingMed(null)}
        />
      )}
    </div>
  );
};
