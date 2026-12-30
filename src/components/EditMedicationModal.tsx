import React, { useEffect, useState } from 'react';
import { Camera, Check, Save, Trash2, X } from 'lucide-react';
import type { Medication, PillFormType } from '../types/models';
import { PillAvatar } from './PillAvatar';
import { FORM_MEASURE_PRESETS } from '../utils/medicationLookup';
import { compressImageFile } from '../utils/imageProcessing';

interface EditMedicationModalProps {
  medication: Medication;
  onSave: (medId: string, patch: Partial<Medication>) => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  '#FFFFFF',
  '#F5EFE2',
  '#F5D76E',
  '#F0A85B',
  '#DE6B5D',
  '#F2B8C6',
  '#7EB6E8',
  '#7AC49A',
  '#B68B6B',
];

const FORM_OPTIONS: PillFormType[] = [
  'tablet_round',
  'tablet_oval',
  'capsule',
  'effervescent',
  'drops',
  'syrup',
  'spray',
  'ointment',
  'inhaler',
  'sachet',
  'ampoule',
  'patch',
  'herbs',
  'infusion',
  'food_remedy',
];

export const EditMedicationModal: React.FC<EditMedicationModalProps> = ({
  medication,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(medication.name);
  const [inn, setInn] = useState(medication.inn);
  const [dosage, setDosage] = useState(medication.dosage);
  const [formType, setFormType] = useState<PillFormType>(medication.form_type);
  const [colorPrimary, setColorPrimary] = useState(medication.color_primary || '#FFFFFF');
  const [quantityCurrent, setQuantityCurrent] = useState(String(medication.quantity_current));
  const [quantityTotal, setQuantityTotal] = useState(String(medication.quantity_total));
  const [unit, setUnit] = useState(medication.unit || 'табл.');
  const [expiryDate, setExpiryDate] = useState(medication.expiry_date || '');
  const [indications, setIndications] = useState(medication.indications || '');
  const [photoPath, setPhotoPath] = useState<string | undefined>(medication.photo_path);
  const [purpose, setPurpose] = useState(medication.simple_guide.purpose || '');
  const [withFood, setWithFood] = useState(medication.simple_guide.with_food || '');
  const [avoid, setAvoid] = useState(medication.simple_guide.avoid || '');
  const [seeDoctor, setSeeDoctor] = useState(medication.simple_guide.see_doctor || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 720, 0.82);
      setPhotoPath(compressed);
    } catch {
      setError('Не удалось загрузить фотографию.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Укажите название препарата.');
      return;
    }

    const qCur = Math.max(0, Number(quantityCurrent.replace(',', '.')) || 0);
    const qTot = Math.max(qCur, Math.max(1, Number(quantityTotal.replace(',', '.')) || qCur || 1));

    onSave(medication.id, {
      name: cleanName,
      inn: inn.trim() || cleanName,
      dosage: dosage.trim() || medication.dosage,
      form_type: formType,
      color_primary: colorPrimary,
      has_score_line: formType === 'tablet_round' || formType === 'tablet_oval',
      quantity_current: qCur,
      quantity_total: qTot,
      unit: unit.trim() || 'табл.',
      expiry_date: expiryDate.trim(),
      indications: indications.trim(),
      photo_path: photoPath,
      photo_source: photoPath && photoPath !== medication.photo_path ? 'user' : medication.photo_source,
      simple_guide: {
        purpose: purpose.trim() || medication.simple_guide.purpose,
        with_food: withFood.trim() || medication.simple_guide.with_food,
        avoid: avoid.trim() || medication.simple_guide.avoid,
        see_doctor: seeDoctor.trim() || medication.simple_guide.see_doctor,
      },
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-med-title"
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 sm:p-6 shadow-xl space-y-5 min-w-0"
      >
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-soft)]">
          <div className="min-w-0">
            <h2 id="edit-med-title" className="font-display text-xl font-bold text-[var(--text-primary)] truncate">
              Редактировать препарат
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
              Измените название, форму, остаток, срок годности или инструкцию
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть редактирование"
            className="w-10 h-10 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Photo + Name Preview */}
        <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]">
          <PillAvatar
            formType={formType}
            colorPrimary={colorPrimary}
            hasScoreLine={formType === 'tablet_round' || formType === 'tablet_oval'}
            photoPath={photoPath}
            cleanPhoto
            size={72}
          />
          <div className="flex-1 min-w-[180px] space-y-2">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Фотография упаковки или таблетки
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Загрузить своё фото</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              {photoPath && (
                <button
                  type="button"
                  onClick={() => setPhotoPath(undefined)}
                  className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--danger-soft)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--danger-text)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Убрать фото</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Basic fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="edit-med-name" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Название препарата
            </label>
            <input
              id="edit-med-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-dosage" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Дозировка
            </label>
            <input
              id="edit-med-dosage"
              type="text"
              value={dosage}
              onChange={(e) => setDosage(e.target.value)}
              placeholder="Например: 5 мг, 500 мг, 0,05%"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-inn" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Действующее вещество (МНН)
            </label>
            <input
              id="edit-med-inn"
              type="text"
              value={inn}
              onChange={(e) => setInn(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-form" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Форма выпуска
            </label>
            <select
              id="edit-med-form"
              value={formType}
              onChange={(e) => setFormType(e.target.value as PillFormType)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
            >
              {FORM_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {FORM_MEASURE_PRESETS[f]?.label || f}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Stock & Expiry */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label htmlFor="edit-med-cur" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Осталось
            </label>
            <input
              id="edit-med-cur"
              type="number"
              min={0}
              step="any"
              value={quantityCurrent}
              onChange={(e) => setQuantityCurrent(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm font-bold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-tot" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Всего в пачке
            </label>
            <input
              id="edit-med-tot"
              type="number"
              min={1}
              step="any"
              value={quantityTotal}
              onChange={(e) => setQuantityTotal(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-sm font-bold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-unit" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Единица
            </label>
            <input
              id="edit-med-unit"
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="табл."
              className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
            />
          </div>
          <div>
            <label htmlFor="edit-med-exp" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Годен до
            </label>
            <input
              id="edit-med-exp"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full min-h-[44px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-xs sm:text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {/* Color swatch */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-[var(--text-secondary)]">
            Цвет таблетки / упаковки
          </span>
          <div className="flex flex-wrap gap-2">
            {COLOR_SWATCHES.map((hex) => {
              const active = colorPrimary.toUpperCase() === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColorPrimary(hex)}
                  aria-label={`Выбрать цвет ${hex}`}
                  className={`w-9 h-9 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform ${
                    active ? 'border-[var(--accent)] scale-110' : 'border-[var(--border-strong)]'
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {active && <Check className="w-4 h-4 text-slate-900" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Indications + Instruction */}
        <div className="space-y-3">
          <div>
            <label htmlFor="edit-med-ind" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              От чего применяется
            </label>
            <input
              id="edit-med-ind"
              type="text"
              value={indications}
              onChange={(e) => setIndications(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] space-y-3">
            <p className="text-xs font-bold text-[var(--text-primary)]">Инструкция препарата</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-guide-purpose" className="block text-xs text-[var(--text-secondary)] mb-1">
                  Для чего применяется
                </label>
                <textarea
                  id="edit-guide-purpose"
                  rows={2}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="edit-guide-food" className="block text-xs text-[var(--text-secondary)] mb-1">
                  Как принимать с едой
                </label>
                <textarea
                  id="edit-guide-food"
                  rows={2}
                  value={withFood}
                  onChange={(e) => setWithFood(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="edit-guide-avoid" className="block text-xs text-[var(--text-secondary)] mb-1">
                  Чего избегать
                </label>
                <textarea
                  id="edit-guide-avoid"
                  rows={2}
                  value={avoid}
                  onChange={(e) => setAvoid(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="edit-guide-doc" className="block text-xs text-[var(--text-secondary)] mb-1">
                  Когда обратиться к врачу
                </label>
                <textarea
                  id="edit-guide-doc"
                  rows={2}
                  value={seeDoctor}
                  onChange={(e) => setSeeDoctor(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm font-semibold text-[var(--danger-text)]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-[var(--border-soft)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            className="min-h-[46px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Сохранить изменения</span>
          </button>
        </div>
      </form>
    </div>
  );
};
