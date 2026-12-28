import React from 'react';
import type { PillFormType } from '../types/models';
import { PILL_FORM_OPTIONS, PILL_PALETTE, PillAvatar } from './PillAvatar';

interface PillBuilderProps {
  formType: PillFormType;
  colorPrimary: string;
  colorSecondary: string;
  hasScoreLine: boolean;
  onChange: (next: {
    form_type: PillFormType;
    color_primary: string;
    color_secondary: string;
    has_score_line: boolean;
  }) => void;
}

export const PillBuilder: React.FC<PillBuilderProps> = ({
  formType,
  colorPrimary,
  colorSecondary,
  hasScoreLine,
  onChange,
}) => {
  const showScoreOption = formType === 'tablet_round' || formType === 'tablet_oval';
  const showSecondaryColor = formType === 'capsule';

  return (
    <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] p-4 space-y-4">
      <div className="flex items-center gap-4">
        <PillAvatar
          formType={formType}
          colorPrimary={colorPrimary}
          colorSecondary={colorSecondary}
          hasScoreLine={hasScoreLine}
          size={76}
          className="bg-[var(--bg-surface)] shadow-xs"
        />
        <div>
          <p className="font-display font-bold text-[var(--text-primary)]">Внешний вид препарата</p>
          <p className="text-sm text-[var(--text-secondary)]">
            Подберите форму и цвет, чтобы легко узнавать лекарство глазами.
          </p>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium text-[var(--text-primary)] mb-2">Форма выпуска (15 видов, включая травы и народные)</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {PILL_FORM_OPTIONS.map((opt) => {
            const active = formType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  onChange({
                    form_type: opt.value,
                    color_primary: colorPrimary,
                    color_secondary: colorSecondary,
                    has_score_line: hasScoreLine,
                  })
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium transition-colors border flex items-center gap-2 ${
                  active
                    ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
                }`}
              >
                <PillAvatar
                  formType={opt.value}
                  colorPrimary={colorPrimary}
                  colorSecondary={colorSecondary}
                  hasScoreLine={hasScoreLine}
                  size={28}
                  className="border-0 bg-transparent"
                />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-sm font-medium text-[var(--text-primary)] mb-2">
          {showSecondaryColor ? 'Цвет левой половины капсулы' : 'Основной цвет'}
        </p>
        <div className="flex flex-wrap gap-2">
          {PILL_PALETTE.map((c) => {
            const selected = colorPrimary.toUpperCase() === c.hex.toUpperCase();
            return (
              <button
                key={c.hex}
                type="button"
                aria-label={`Основной цвет: ${c.label}`}
                title={c.label}
                onClick={() =>
                  onChange({
                    form_type: formType,
                    color_primary: c.hex,
                    color_secondary: colorSecondary,
                    has_score_line: hasScoreLine,
                  })
                }
                className={`w-10 h-10 rounded-xl border-2 transition-transform ${
                  selected
                    ? 'border-[var(--accent)] scale-110 ring-2 ring-[var(--accent)]/35'
                    : 'border-[var(--border-strong)]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            );
          })}
        </div>
      </div>

      {showSecondaryColor && (
        <div>
          <p className="text-sm font-medium text-[var(--text-primary)] mb-2">Цвет правой половины капсулы</p>
          <div className="flex flex-wrap gap-2">
            {PILL_PALETTE.map((c) => {
              const selected = colorSecondary.toUpperCase() === c.hex.toUpperCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  aria-label={`Второй цвет: ${c.label}`}
                  title={c.label}
                  onClick={() =>
                    onChange({
                      form_type: formType,
                      color_primary: colorPrimary,
                      color_secondary: c.hex,
                      has_score_line: hasScoreLine,
                    })
                  }
                  className={`w-10 h-10 rounded-xl border-2 transition-transform ${
                    selected
                      ? 'border-[var(--accent)] scale-110 ring-2 ring-[var(--accent)]/35'
                      : 'border-[var(--border-strong)]'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
          </div>
        </div>
      )}

      {showScoreOption && (
        <label className="flex items-center gap-3 min-h-[44px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hasScoreLine}
            onChange={(e) =>
              onChange({
                form_type: formType,
                color_primary: colorPrimary,
                color_secondary: colorSecondary,
                has_score_line: e.target.checked,
              })
            }
            className="w-5 h-5 accent-[var(--accent)] rounded"
          />
          <span className="text-sm font-medium text-[var(--text-primary)]">
            Есть разделительная риска на таблетке
          </span>
        </label>
      )}
    </div>
  );
};
