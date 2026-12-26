import React from 'react';
import { UserPlus, Users } from 'lucide-react';
import type { FamilyMember, MemberRelation } from '../types/models';

export const RELATION_LABELS: Record<MemberRelation, string> = {
  self: 'Мой профиль',
  mother: 'Мама',
  father: 'Папа',
  grandmother: 'Бабушка',
  grandfather: 'Дедушка',
  spouse: 'Супруг(а)',
  child: 'Ребёнок',
  relative: 'Родственник',
  ward: 'Подопечный',
};

interface FamilySwitcherProps {
  members: FamilyMember[];
  activeMemberId: string;
  onSelectMember: (memberId: string) => void;
  onOpenFamilyManager: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'П';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const FamilySwitcher: React.FC<FamilySwitcherProps> = ({
  members,
  activeMemberId,
  onSelectMember,
  onOpenFamilyManager,
}) => {
  return (
    <section
      aria-label="Переключатель профилей семьи"
      className="rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-3.5 sm:p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-secondary)]">
          <Users className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <span>Семейная забота ({members.length} из 20)</span>
        </div>
        <button
          type="button"
          onClick={onOpenFamilyManager}
          className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <UserPlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          <span>Управлять</span>
        </button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {members.map((member) => {
          const active = member.id === activeMemberId;
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => onSelectMember(member.id)}
              aria-pressed={active}
              className={`min-h-[48px] px-3 py-1.5 rounded-2xl border transition-colors flex items-center gap-2.5 shrink-0 ${
                active
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)]'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                className="w-8 h-8 rounded-xl text-white font-display font-bold text-xs flex items-center justify-center shrink-0"
                style={{ backgroundColor: member.avatar_color || '#2E7D5B' }}
                aria-hidden="true"
              >
                {getInitials(member.name)}
              </span>
              <span className="text-left leading-tight">
                <span className="block text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                  {member.name}
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                  {RELATION_LABELS[member.relation] || 'Близкий'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
