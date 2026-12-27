import React from 'react';
import { Lock, PhoneCall, ShieldAlert, UserPlus, Users } from 'lucide-react';
import type { FamilyMember, MemberAccessLevel, MemberRelation } from '../types/models';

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

export const ACCESS_LEVEL_LABELS: Record<MemberAccessLevel, string> = {
  none: 'Нет доступа',
  schedule: 'Только график',
  full_card: 'Полная медкарта',
};

export function cleanTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned || '103'}`;
}

interface FamilySwitcherProps {
  members: FamilyMember[];
  activeMemberId: string;
  emergencyPhone?: string;
  onSelectMember: (memberId: string) => void;
  onOpenFamilyManager: () => void;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[^а-яА-ЯёЁa-zA-Z0-9]/g, ''))
    .filter(Boolean);
  if (parts.length === 0) return 'П';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const FamilySwitcher: React.FC<FamilySwitcherProps> = ({
  members,
  activeMemberId,
  emergencyPhone = '103',
  onSelectMember,
  onOpenFamilyManager,
}) => {
  const activeMember = members.find((m) => m.id === activeMemberId) || members[0];
  const emPhone = (emergencyPhone || '103').trim();

  return (
    <section
      aria-label="Переключатель профилей семьи и быстрый вызов"
      className="app-card bg-[var(--bg-surface)] border-[var(--border-soft)] p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-secondary)]">
          <Users className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <span>Семейная забота ({members.length} из 20)</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <a
            href={cleanTelHref(emPhone)}
            aria-label={`Набрать номер скорой помощи ${emPhone}`}
            className="min-h-[36px] px-3 rounded-xl bg-[var(--danger-soft)] hover:bg-[var(--danger)] hover:text-white border border-[var(--danger-border)] text-xs font-bold text-[var(--danger-text)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Скорая {emPhone}</span>
          </a>
          <a
            href="tel:112"
            aria-label="Набрать единый номер экстренных служб 112"
            className="min-h-[36px] px-2.5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--danger-soft)] border border-[var(--border-soft)] text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5 text-[var(--danger-text)] shrink-0" />
            <span>112</span>
          </a>
          <button
            type="button"
            onClick={onOpenFamilyManager}
            className="min-h-[36px] px-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>Доступ и семья</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {members.map((member) => {
          const active = member.id === activeMemberId;
          const theirAccess = member.their_access_granted_to_me || (member.relation === 'self' ? 'full_card' : 'schedule');
          const isRestricted = member.relation !== 'self' && theirAccess !== 'full_card';
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => onSelectMember(member.id)}
              aria-pressed={active}
              className={`min-h-[50px] px-3 py-1.5 rounded-2xl border-2 transition-colors flex items-center gap-2.5 shrink-0 ${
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
                <span className="flex items-center gap-1 text-sm font-bold text-[var(--text-primary)] whitespace-nowrap">
                  <span>{member.name}</span>
                  {isRestricted && (
                    <Lock className="w-3 h-3 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
                  )}
                </span>
                <span className="block text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                  {member.relation === 'self'
                    ? 'Мой профиль'
                    : `${RELATION_LABELS[member.relation] || 'Близкий'} · ${
                        theirAccess === 'none'
                          ? 'данные скрыты'
                          : theirAccess === 'schedule'
                            ? 'только график'
                            : 'полная карта'
                      }`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Quick one-tap dial bar for the selected family member */}
      {activeMember && activeMember.relation !== 'self' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-soft)] text-xs">
          <div className="text-[var(--text-secondary)]">
            Мой доступ для {activeMember.name}:{' '}
            <span className="font-bold text-[var(--text-primary)]">
              {ACCESS_LEVEL_LABELS[activeMember.my_access_granted_to_them || 'none']}
            </span>
          </div>
          {activeMember.phone ? (
            <a
              href={cleanTelHref(activeMember.phone)}
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Позвонить: {activeMember.phone}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenFamilyManager}
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
            >
              Указать номер телефона
            </button>
          )}
        </div>
      )}
    </section>
  );
};
