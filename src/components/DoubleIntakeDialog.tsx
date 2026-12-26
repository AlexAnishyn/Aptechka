import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { ScheduledDoseItem } from '../types/models';
import { PillAvatar } from './PillAvatar';

interface DoubleIntakeDialogProps {
  dose: ScheduledDoseItem;
  minutesAgo: number;
  onCancel: () => void;
  onUndoTaken: () => void;
  onRecordExtraDose: () => void;
}

export const DoubleIntakeDialog: React.FC<DoubleIntakeDialogProps> = ({
  dose,
  minutesAgo,
  onCancel,
  onUndoTaken,
  onRecordExtraDose,
}) => {
  const timeText =
    minutesAgo < 1
      ? 'меньше минуты назад'
      : minutesAgo === 1
        ? '1 минуту назад'
        : `${minutesAgo} мин. назад`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="double-intake-title"
    >
      <div className="w-full max-w-md rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-6 shadow-xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn-text)] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h2 id="double-intake-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
              Защита от двойного приёма
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Вы уже отметили приём <strong className="text-[var(--text-primary)]">{dose.medication.name}</strong> ({timeText}).
              Вы точно выпили вторую дозу или нажали случайно?
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]">
          <PillAvatar
            formType={dose.medication.form_type}
            colorPrimary={dose.medication.color_primary}
            colorSecondary={dose.medication.color_secondary}
            hasScoreLine={dose.medication.has_score_line}
            photoPath={dose.medication.photo_path}
            size={52}
          />
          <div>
            <p className="font-display font-bold text-[var(--text-primary)]">{dose.medication.name}</p>
            <p className="text-sm text-[var(--text-secondary)]">
              {dose.course.dose_text} · По плану в {dose.time}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="senior-btn w-full min-h-[52px] rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold transition-colors"
          >
            Оставить как принято (я не пил вторую)
          </button>
          <button
            type="button"
            onClick={onUndoTaken}
            className="senior-btn w-full min-h-[50px] rounded-2xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border border-[var(--border-soft)] font-semibold transition-colors"
          >
            Отменить отметку приёма (верну в остаток)
          </button>
          <button
            type="button"
            onClick={onRecordExtraDose}
            className="senior-btn w-full min-h-[48px] rounded-2xl bg-[var(--danger-soft)] hover:opacity-90 border border-[var(--danger-border)] text-[var(--danger-text)] font-semibold transition-colors"
          >
            Да, я действительно выпил дополнительную дозу
          </button>
        </div>
      </div>
    </div>
  );
};
