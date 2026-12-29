import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Moon, Sun, Sunrise, Sunset, Trash2 } from 'lucide-react';

interface DesignerTimePickerProps {
  value: string; // "HH:MM"
  onChange: (nextTime: string) => void;
  onRemove?: () => void;
  canRemove?: boolean;
  indexLabel?: string;
}

interface PeriodTheme {
  id: 'morning' | 'day' | 'evening' | 'night';
  label: string;
  gradient: string;
  border: string;
  chipBg: string;
  textColor: string;
  accentBg: string;
  presets: string[];
  Icon: React.FC<{ size?: number; className?: string }>;
}

const PERIOD_THEMES: Record<PeriodTheme['id'], PeriodTheme> = {
  morning: {
    id: 'morning',
    label: 'Утро',
    gradient: 'from-amber-50 via-orange-50/80 to-yellow-50',
    border: 'border-amber-300/90',
    chipBg: 'bg-amber-500 text-white',
    textColor: 'text-amber-900',
    accentBg: 'bg-amber-100 text-amber-900 hover:bg-amber-200',
    presets: ['07:30', '08:00', '08:30', '09:00', '10:00'],
    Icon: Sunrise,
  },
  day: {
    id: 'day',
    label: 'День',
    gradient: 'from-emerald-50 via-teal-50/80 to-cyan-50',
    border: 'border-teal-300/90',
    chipBg: 'bg-teal-600 text-white',
    textColor: 'text-teal-900',
    accentBg: 'bg-teal-100 text-teal-900 hover:bg-teal-200',
    presets: ['12:00', '13:00', '13:30', '14:00', '15:30'],
    Icon: Sun,
  },
  evening: {
    id: 'evening',
    label: 'Вечер',
    gradient: 'from-sky-50 via-indigo-50/80 to-blue-50',
    border: 'border-indigo-300/90',
    chipBg: 'bg-indigo-600 text-white',
    textColor: 'text-indigo-900',
    accentBg: 'bg-indigo-100 text-indigo-900 hover:bg-indigo-200',
    presets: ['18:00', '19:00', '19:30', '20:00', '21:00'],
    Icon: Sunset,
  },
  night: {
    id: 'night',
    label: 'На ночь',
    gradient: 'from-violet-50 via-purple-50/80 to-fuchsia-50',
    border: 'border-violet-300/90',
    chipBg: 'bg-violet-600 text-white',
    textColor: 'text-violet-900',
    accentBg: 'bg-violet-100 text-violet-900 hover:bg-violet-200',
    presets: ['21:30', '22:00', '22:30', '23:00', '23:30'],
    Icon: Moon,
  },
};

function getPeriodForHour(hour: number): PeriodTheme {
  if (hour >= 5 && hour < 12) return PERIOD_THEMES.morning;
  if (hour >= 12 && hour < 17) return PERIOD_THEMES.day;
  if (hour >= 17 && hour < 21) return PERIOD_THEMES.evening;
  return PERIOD_THEMES.night;
}

function parseTime(value: string): { hour: number; minute: number } {
  const [hStr, mStr] = (value || '08:30').split(':');
  const h = Number.isFinite(Number(hStr)) ? Math.min(23, Math.max(0, Number(hStr))) : 8;
  const m = Number.isFinite(Number(mStr)) ? Math.min(59, Math.max(0, Number(mStr))) : 30;
  return { hour: h, minute: m };
}

function fmt(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const DesignerTimePicker: React.FC<DesignerTimePickerProps> = ({
  value,
  onChange,
  onRemove,
  canRemove = false,
  indexLabel,
}) => {
  const { hour, minute } = parseTime(value);
  const theme = getPeriodForHour(hour);
  const PeriodIcon = theme.Icon;
  const [expanded, setExpanded] = useState(false);

  const shiftHour = (delta: number) => {
    const nextH = (hour + delta + 24) % 24;
    onChange(fmt(nextH, minute));
  };

  const shiftMinute = (delta: number) => {
    const nextM = (minute + delta + 60) % 60;
    onChange(fmt(hour, nextM));
  };

  const periodSwitchers: Array<{ id: PeriodTheme['id']; label: string; sample: string }> = [
    { id: 'morning', label: 'Утро', sample: '08:30' },
    { id: 'day', label: 'День', sample: '13:30' },
    { id: 'evening', label: 'Вечер', sample: '19:30' },
    { id: 'night', label: 'Ночь', sample: '22:00' },
  ];

  return (
    <div
      className={`min-w-0 max-w-full rounded-2xl border-2 bg-gradient-to-br ${theme.gradient} ${theme.border} p-3 shadow-sm transition-all`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-extrabold shadow-sm ${theme.chipBg}`}
          >
            <PeriodIcon size={14} />
            {indexLabel || theme.label}
          </span>

          {/* Interactive Hour : Minute digital dial */}
          <div className="inline-flex items-center gap-1 bg-white/90 border border-white rounded-xl px-2 py-1 shadow-xs">
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => shiftHour(1)}
                aria-label="Увеличить час"
                className="p-0.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <ChevronUp size={15} />
              </button>
              <span className={`text-lg font-black tabular-nums leading-none px-1 ${theme.textColor}`}>
                {String(hour).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => shiftHour(-1)}
                aria-label="Уменьшить час"
                className="p-0.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <ChevronDown size={15} />
              </button>
            </div>
            <span className={`text-lg font-black ${theme.textColor}`}>:</span>
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => shiftMinute(5)}
                aria-label="Увеличить минуты"
                className="p-0.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <ChevronUp size={15} />
              </button>
              <span className={`text-lg font-black tabular-nums leading-none px-1 ${theme.textColor}`}>
                {String(minute).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => shiftMinute(-5)}
                aria-label="Уменьшить минуты"
                className="p-0.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
              >
                <ChevronDown size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${theme.accentBg}`}
          >
            {expanded ? 'Скрыть' : 'Быстрый выбор'}
          </button>
          {canRemove && onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="Убрать время приёма"
              className="p-2 rounded-xl bg-white/80 text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Period quick switchers always compactly visible */}
      <div className="grid grid-cols-4 gap-1.5 mt-2.5">
        {periodSwitchers.map((p) => {
          const isCurrent = theme.id === p.id;
          const pTheme = PERIOD_THEMES[p.id];
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange(p.sample)}
              className={`py-1.5 px-1 rounded-xl text-[11px] font-extrabold text-center transition-all cursor-pointer truncate ${
                isCurrent
                  ? `${pTheme.chipBg} shadow-xs`
                  : 'bg-white/80 text-slate-700 hover:bg-white border border-slate-200/80'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-white/70 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {theme.presets.map((preset) => {
              const active = preset === value;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums cursor-pointer transition-all ${
                    active
                      ? `${theme.chipBg} shadow-xs`
                      : 'bg-white/90 text-slate-800 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold text-slate-600">Минуты:</span>
            {[0, 15, 30, 45].map((mVal) => (
              <button
                key={mVal}
                type="button"
                onClick={() => onChange(fmt(hour, mVal))}
                className={`px-2 py-0.5 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                  minute === mVal
                    ? `${theme.chipBg}`
                    : 'bg-white/80 text-slate-700 border border-slate-200'
                }`}
              >
                :{String(mVal).padStart(2, '0')}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
