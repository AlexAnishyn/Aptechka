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
    <div className="rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] p-4 space-y-4">
      <div className="flex items-center gap-4">
        <PillAvatar
          formType={formType}
          colorPrimary={colorPrimary}
          colorSecondary={colorSecondary}
          hasScoreLine={hasScoreLine}
          size={76}
          className="bg-white shadow-xs"
        />
        <div>
          <p className="font-display font-bold text-[#1C2421]">Внешний вид препарата</p>
          <p className="text-sm text-[#52605A]">
            Подберите форму и цвет, чтобы легко узнавать лекарство глазами.
          </p>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium text-[#1C2421] mb-2">Форма выпуска (12 видов)</p>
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
                    ? 'bg-[#E7F4EE] border-[#2E7D5B] text-[#1C2421]'
                    : 'bg-white border-[#E6E1D8] text-[#52605A] hover:border-[#2E7D5B]/50'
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
        <p className="text-sm font-medium text-[#1C2421] mb-2">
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
                  selected ? 'border-[#2E7D5B] scale-110 ring-2 ring-[#2E7D5B]/30' : 'border-[#D8D2C8]'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            );
          })}
        </div>
      </div>

      {showSecondaryColor && (
        <div>
          <p className="text-sm font-medium text-[#1C2421] mb-2">Цвет правой половины капсулы</p>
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
                    selected ? 'border-[#2E7D5B] scale-110 ring-2 ring-[#2E7D5B]/30' : 'border-[#D8D2C8]'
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
            className="w-5 h-5 accent-[#2E7D5B] rounded"
          />
          <span className="text-sm font-medium text-[#1C2421]">
            Есть разделительная риска на таблетке
          </span>
        </label>
      )}
    </div>
  );
};
