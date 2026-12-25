import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Share2,
  ShoppingBag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  MealRelation,
  Medication,
  PrescribedItemDraft,
  PrescriptionScanResult,
} from '../types/models';
import {
  crossCheckPrescriptionWithPharmacy,
  MEAL_LABELS,
  toIsoDate,
} from '../utils/scheduleEngine';
import { evaluateMedicationSafety } from '../utils/safetyEngine';

interface PrescriptionVerificationModalProps {
  imageSrc: string;
  initialResult: PrescriptionScanResult;
  medications: Medication[];
  onClose: () => void;
  onConfirm: (payload: {
    doctorInfo: string;
    dateIssued: string;
    notes: string;
    imageSrc: string;
    items: PrescribedItemDraft[];
  }) => void;
}

export const PrescriptionVerificationModal: React.FC<PrescriptionVerificationModalProps> = ({
  imageSrc,
  initialResult,
  medications,
  onClose,
  onConfirm,
}) => {
  const [zoom, setZoom] = useState(1);
  const [doctorInfo, setDoctorInfo] = useState(initialResult.doctor_info || 'Лечащий врач');
  const [dateIssued, setDateIssued] = useState(
    initialResult.date_issued || toIsoDate(new Date()),
  );
  const [notes, setNotes] = useState(initialResult.overall_notes || '');
  const [items, setItems] = useState<PrescribedItemDraft[]>(
    initialResult.prescribed_items.map((item) => ({ ...item })),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const crossCheck = useMemo(
    () => crossCheckPrescriptionWithPharmacy(items, medications, todayStr),
    [items, medications, todayStr],
  );

  const combinedSafetyAlerts = useMemo(() => {
    const combined = [
      ...medications.map((m) => ({ name: m.name, inn: m.inn })),
      ...items.map((i) => ({ name: i.name, inn: i.inn })),
    ];
    return evaluateMedicationSafety(combined);
  }, [medications, items]);

  const updateItem = (idx: number, patch: Partial<PrescribedItemDraft>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const removeItem = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmClick = () => {
    if (items.length === 0) return;
    onConfirm({
      doctorInfo,
      dateIssued,
      notes,
      imageSrc,
      items,
    });
    setConfirmed(true);
  };

  const shoppingListText = useMemo(() => {
    const lines = [
      `Список покупок в аптеку (по рецепту от ${dateIssued}):`,
      ...crossCheck.toBuy.map(
        (b, idx) => `${idx + 1}. ${b.item.name} ${b.item.dosage} — ${b.reason}`,
      ),
    ];
    return lines.join('\n');
  }, [crossCheck.toBuy, dateIssued]);

  const handleShareList = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Список покупок в аптеку',
          text: shoppingListText,
        });
        return;
      }
      await navigator.clipboard.writeText(shoppingListText);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 3000);
    } catch {
      setCopiedMsg(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C2421]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rx-verify-title"
    >
      <div className="w-full max-w-5xl max-h-[93vh] overflow-y-auto rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="rx-verify-title" className="font-display text-xl sm:text-2xl font-bold text-[#1C2421]">
              {confirmed ? 'Рецепт сохранён и сверен с аптечкой' : 'Проверка распознанного рецепта'}
            </h2>
            <p className="text-sm text-[#52605A] mt-0.5">
              {confirmed
                ? 'Расписание приёмов создано. Проверьте, какие лекарства нужно докупить в аптеке.'
                : 'Сверьте каждое назначение с оригиналом бланка. Поля с нечётким почерком выделены янтарным цветом.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть проверку рецепта"
            className="w-11 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1C2421]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {confirmed ? (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[#E7F4EE] border border-[#BBDCC9] p-5 flex items-center gap-3">
              <CheckCircle2 className="w-7 h-7 text-[#2E7D5B] shrink-0" />
              <div>
                <p className="font-display font-bold text-lg text-[#1C2421]">
                  В аптечке есть: {crossCheck.available.length} · Нужно купить в аптеке:{' '}
                  {crossCheck.toBuy.length}
                </p>
                <p className="text-sm text-[#52605A]">
                  Все выбранные курсы добавлены в ваше расписание во вкладке «Сегодня».
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] p-4 space-y-2.5">
                <h3 className="font-display font-bold text-[#2E7D5B]">Уже есть в домашней аптечке</h3>
                {crossCheck.available.length === 0 ? (
                  <p className="text-sm text-[#52605A]">Совпадений в домашней аптечке не найдено.</p>
                ) : (
                  <ul className="space-y-2">
                    {crossCheck.available.map(({ item, matchedMedication }, idx) => (
                      <li key={idx} className="rounded-xl bg-white border border-[#E6E1D8] p-3 text-sm">
                        <p className="font-semibold text-[#1C2421]">{item.name} ({item.dosage})</p>
                        <p className="text-[#52605A]">
                          Дома: {matchedMedication.name} · остаток {matchedMedication.quantity_current}{' '}
                          {matchedMedication.unit}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E6CFA8] bg-[#FDF2E3] p-4 space-y-2.5">
                <h3 className="font-display font-bold text-[#9C5C0A] flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" />
                  <span>Нужно купить в аптеке</span>
                </h3>
                {crossCheck.toBuy.length === 0 ? (
                  <p className="text-sm text-[#52605A]">Все препараты из рецепта есть дома.</p>
                ) : (
                  <ul className="space-y-2">
                    {crossCheck.toBuy.map(({ item, reason }, idx) => (
                      <li key={idx} className="rounded-xl bg-white border border-[#E6CFA8] p-3 text-sm">
                        <p className="font-semibold text-[#1C2421]">{item.name} ({item.dosage})</p>
                        <p className="text-[#9C5C0A]">{reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              {crossCheck.toBuy.length > 0 && (
                <button
                  type="button"
                  onClick={handleShareList}
                  className="senior-btn min-h-[48px] px-5 rounded-2xl bg-[#FAF8F5] hover:bg-[#EFEAE0] border border-[#E6E1D8] text-[#1C2421] font-semibold inline-flex items-center gap-2"
                >
                  {copiedMsg ? <Copy className="w-4 h-4 text-[#2E7D5B]" /> : <Share2 className="w-4 h-4 text-[#2E7D5B]" />}
                  <span>
                    {copiedMsg ? 'Список скопирован в буфер' : 'Поделиться списком покупок'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold"
              >
                Готово
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Zoomable original prescription */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-[#1C2421]">Оригинал рецепта</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
                    aria-label="Уменьшить фото рецепта"
                    className="w-10 h-10 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] flex items-center justify-center"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="font-mono-num text-xs text-[#52605A] w-11 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                    aria-label="Увеличить фото рецепта"
                    className="w-10 h-10 rounded-xl border border-[#E6E1D8] bg-[#FAF8F5] flex items-center justify-center"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] overflow-auto max-h-[420px]">
                <img
                  src={imageSrc}
                  alt="Фотография врачебного рецепта"
                  referrerPolicy="no-referrer"
                  className="origin-top-left transition-transform duration-150 w-full h-auto"
                  style={{ transform: `scale(${zoom})` }}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="rx-doctor" className="block text-xs font-medium text-[#52605A] mb-1">
                    Врач / клиника
                  </label>
                  <input
                    id="rx-doctor"
                    type="text"
                    value={doctorInfo}
                    onChange={(e) => setDoctorInfo(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-sm text-[#1C2421]"
                  />
                </div>
                <div>
                  <label htmlFor="rx-date" className="block text-xs font-medium text-[#52605A] mb-1">
                    Дата выдачи
                  </label>
                  <input
                    id="rx-date"
                    type="date"
                    value={dateIssued}
                    onChange={(e) => setDateIssued(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-sm text-[#1C2421]"
                  />
                </div>
              </div>
            </div>

            {/* Editable recognized items */}
            <div className="lg:col-span-7 space-y-4">
              {(initialResult.safety_warnings.length > 0 || combinedSafetyAlerts.length > 0) && (
                <div className="rounded-2xl bg-[#FDECE9] border border-[#EABAB4] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[#C94436] font-display font-bold text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Проверка безопасности и совместимости</span>
                  </div>
                  <ul className="text-sm text-[#1C2421] space-y-1 list-disc pl-5">
                    {initialResult.safety_warnings.map((w, i) => (
                      <li key={`ai-${i}`}>{w}</li>
                    ))}
                    {combinedSafetyAlerts
                      .filter((a) => a.severity === 'critical')
                      .map((a) => (
                        <li key={a.id}>
                          <strong>{a.title}:</strong> {a.description}
                        </li>
                      ))}
                  </ul>
                </div>
              )}

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const lowConfidence = item.confidence < 0.85;
                  return (
                    <div
                      key={idx}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        lowConfidence
                          ? 'bg-[#FDF2E3] border-[#DFB676]'
                          : 'bg-[#FAF8F5] border-[#E6E1D8]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-display font-bold text-[#1C2421]">
                            Назначение {idx + 1}
                          </p>
                          {lowConfidence && (
                            <p className="text-xs font-semibold text-[#9C5C0A] mt-0.5">
                              Проверьте по рецепту (уверенность {Math.round(item.confidence * 100)}%)
                              {item.uncertainty_note ? ` — ${item.uncertainty_note}` : ''}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="text-xs font-semibold text-[#C94436] hover:underline min-h-[36px] px-2"
                        >
                          Убрать
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">Препарат</label>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => updateItem(idx, { name: e.target.value })}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] text-sm font-medium text-[#1C2421]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">МНН</label>
                          <input
                            type="text"
                            value={item.inn}
                            onChange={(e) => updateItem(idx, { inn: e.target.value })}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] text-sm text-[#1C2421]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">Дозировка / приём</label>
                          <input
                            type="text"
                            value={item.dose_text}
                            onChange={(e) => updateItem(idx, { dose_text: e.target.value })}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] text-sm text-[#1C2421]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">Связь с едой</label>
                          <select
                            value={item.meal_relation}
                            onChange={(e) =>
                              updateItem(idx, { meal_relation: e.target.value as MealRelation })
                            }
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] text-sm text-[#1C2421]"
                          >
                            {Object.entries(MEAL_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">
                            Время приёма (через запятую)
                          </label>
                          <input
                            type="text"
                            value={item.suggested_times.join(', ')}
                            onChange={(e) =>
                              updateItem(idx, {
                                suggested_times: e.target.value
                                  .split(',')
                                  .map((t) => t.trim())
                                  .filter(Boolean),
                              })
                            }
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] font-mono-num text-sm text-[#1C2421]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#52605A] mb-1">Длительность (дней)</label>
                          <input
                            type="number"
                            min={1}
                            value={item.duration_days}
                            onChange={(e) =>
                              updateItem(idx, { duration_days: Math.max(1, Number(e.target.value)) })
                            }
                            className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E6E1D8] font-mono-num text-sm text-[#1C2421]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label htmlFor="rx-notes" className="block text-xs font-medium text-[#52605A] mb-1">
                  Общие рекомендации врача
                </label>
                <input
                  id="rx-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-sm text-[#1C2421]"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] text-[#1C2421] font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={items.length === 0}
                  onClick={handleConfirmClick}
                  className="senior-btn min-h-[50px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-2"
                >
                  <Check className="w-5 h-5" />
                  <span>Подтвердить и создать расписание</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
