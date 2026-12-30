import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, Leaf, Search } from 'lucide-react';
import type { Medication } from '../types/models';
import { PillAvatar } from './PillAvatar';
import { getExpiryInfo, toIsoDate } from '../utils/scheduleEngine';

interface MedicationSelectProps {
  medications: Medication[];
  value: string;
  onChange: (medicationId: string) => void;
  id?: string;
  label?: string;
  ariaLabel?: string;
  placeholder?: string;
  showStock?: boolean;
  expiryWarningDays?: number;
}

export const MedicationSelect: React.FC<MedicationSelectProps> = ({
  medications,
  value,
  onChange,
  id,
  label,
  ariaLabel,
  placeholder = 'Выберите лекарство из аптечки',
  showStock = true,
  expiryWarningDays = 60,
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const selected = useMemo(
    () => medications.find((m) => m.id === value) || null,
    [medications, value],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return medications;
    return medications.filter((m) =>
      `${m.name} ${m.inn} ${m.dosage} ${m.indications}`.toLowerCase().includes(q),
    );
  }, [medications, search]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedExp = selected
    ? getExpiryInfo(selected.expiry_date, todayStr, expiryWarningDays)
    : null;

  return (
    <div ref={rootRef} className="relative min-w-0">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
        >
          {label}
        </label>
      )}

      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setSearch('');
        }}
        className={`w-full min-h-[58px] px-3 py-2 rounded-2xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border text-left flex items-center gap-3 transition-colors cursor-pointer ${
          open ? 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]' : 'border-[var(--border-soft)]'
        }`}
      >
        {selected ? (
          <>
            <PillAvatar
              formType={selected.form_type}
              colorPrimary={selected.color_primary}
              colorSecondary={selected.color_secondary}
              hasScoreLine={selected.has_score_line}
              photoPath={selected.photo_path}
              cleanPhoto
              size={42}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-display font-bold text-sm text-[var(--text-primary)] truncate">
                  {selected.name}
                </span>
                {selected.dosage && (
                  <span className="text-xs font-semibold text-[var(--accent-text)] shrink-0">
                    {selected.dosage}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] mt-0.5 min-w-0">
                {selected.category === 'natural_remedy' && (
                  <span className="inline-flex items-center gap-0.5 text-[var(--accent-text)] font-semibold shrink-0">
                    <Leaf className="w-3 h-3" />
                    Народное
                  </span>
                )}
                {showStock && (
                  <span className="truncate">
                    Остаток: {selected.quantity_current} {selected.unit}
                  </span>
                )}
                {selectedExp?.status === 'expired' && (
                  <span className="inline-flex items-center gap-0.5 font-bold text-[var(--danger-text)] shrink-0">
                    <AlertCircle className="w-3 h-3" />
                    Просрочено
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <span className="flex-1 text-sm font-medium text-[var(--text-secondary)] truncate">
            {placeholder}
          </span>
        )}
        <ChevronDown
          className={`w-5 h-5 text-[var(--text-secondary)] shrink-0 transition-transform ${
            open ? 'rotate-180 text-[var(--accent-text)]' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={label || 'Выбор лекарства'}
          className="absolute left-0 right-0 z-40 mt-2 rounded-2xl bg-[var(--bg-surface)] border-2 border-[var(--accent-border)] shadow-xl overflow-hidden"
        >
          {medications.length > 5 && (
            <div className="p-2 border-b border-[var(--border-soft)] bg-[var(--bg-surface-muted)]">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Найти препарат..."
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-soft)]/70">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-secondary)]">
                Препарат не найден
              </div>
            ) : (
              filtered.map((med) => {
                const isSelected = med.id === value;
                const exp = getExpiryInfo(med.expiry_date, todayStr, expiryWarningDays);
                return (
                  <button
                    key={med.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(med.id);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-[var(--bg-surface-muted)]'
                    }`}
                  >
                    <PillAvatar
                      formType={med.form_type}
                      colorPrimary={med.color_primary}
                      colorSecondary={med.color_secondary}
                      hasScoreLine={med.has_score_line}
                      photoPath={med.photo_path}
                      cleanPhoto
                      size={44}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display font-bold text-sm text-[var(--text-primary)] truncate">
                          {med.name}
                        </span>
                        {med.dosage && (
                          <span className="text-xs font-bold text-[var(--accent-text)] shrink-0">
                            {med.dosage}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {med.inn}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px]">
                        {showStock && (
                          <span className="font-semibold text-[var(--text-secondary)]">
                            В наличии: {med.quantity_current} {med.unit}
                          </span>
                        )}
                        {exp.status === 'expired' && (
                          <span className="font-bold text-[var(--danger-text)]">
                            · Просрочено
                          </span>
                        )}
                        {exp.status === 'expiring_soon' && (
                          <span className="font-semibold text-[var(--warn-text)]">
                            · Истекает через {exp.daysRemaining} дн.
                          </span>
                        )}
                      </div>
                    </div>
                    {isSelected && (
                      <span className="w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--accent-btn-text)] flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
