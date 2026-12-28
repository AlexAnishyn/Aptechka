import React, { useEffect, useId, useState } from 'react';
import type { PillFormType } from '../types/models';

export const PILL_PALETTE: Array<{ hex: string; label: string }> = [
  { hex: '#FFFFFF', label: 'Белый' },
  { hex: '#F5EFE2', label: 'Молочный' },
  { hex: '#F5D76E', label: 'Жёлтый' },
  { hex: '#F0A85B', label: 'Оранжевый' },
  { hex: '#F2B8C6', label: 'Розовый' },
  { hex: '#DE6B5D', label: 'Коралловый' },
  { hex: '#7EB6E8', label: 'Голубой' },
  { hex: '#7AC9A7', label: 'Мятный' },
  { hex: '#9D84B7', label: 'Сиреневый' },
  { hex: '#B68B6B', label: 'Коричневый' },
  { hex: '#5A9E7D', label: 'Зелёный' },
  { hex: '#4B6E8C', label: 'Синий' },
];

export const PILL_FORM_OPTIONS: Array<{ value: PillFormType; label: string }> = [
  { value: 'tablet_round', label: 'Круглая таблетка' },
  { value: 'tablet_oval', label: 'Овальная таблетка' },
  { value: 'capsule', label: 'Капсула' },
  { value: 'effervescent', label: 'Шипучая таблетка' },
  { value: 'drops', label: 'Капли / пипетка' },
  { value: 'syrup', label: 'Сироп и стаканчик' },
  { value: 'spray', label: 'Спрей' },
  { value: 'ointment', label: 'Туба с мазью' },
  { value: 'inhaler', label: 'Ингалятор' },
  { value: 'sachet', label: 'Саше / порошок' },
  { value: 'ampoule', label: 'Ампула' },
  { value: 'patch', label: 'Пластырь' },
  { value: 'herbs', label: 'Травы / семена' },
  { value: 'infusion', label: 'Отвар / настой' },
  { value: 'food_remedy', label: 'Народное средство' },
];

function shadeHex(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#D8D2C8';
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + percent));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + percent));
  const b = Math.min(255, Math.max(0, (num & 255) + percent));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

interface PillAvatarProps {
  formType: PillFormType;
  colorPrimary: string;
  colorSecondary?: string;
  hasScoreLine?: boolean;
  photoPath?: string;
  cleanPhoto?: boolean;
  size?: number;
  className?: string;
}

export const PillAvatar: React.FC<PillAvatarProps> = ({
  formType,
  colorPrimary = '#FFFFFF',
  colorSecondary,
  hasScoreLine = false,
  photoPath,
  cleanPhoto = false,
  size = 64,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoPath]);
  const primary = colorPrimary || '#FFFFFF';
  const secondary = colorSecondary || '#FFFFFF';
  const primaryDark = shadeHex(primary, -28);
  const primaryLight = shadeHex(primary, 24);
  const secondaryDark = shadeHex(secondary, -28);
  const strokeColor = primary.toUpperCase() === '#FFFFFF' ? '#CFC8BC' : shadeHex(primary, -45);
  const scoreStroke = primary.toUpperCase() === '#FFFFFF' ? '#BFB8AC' : shadeHex(primary, -55);

  const renderVector = (px: number) => (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <radialGradient id={`g-rad-${uid}`} cx="34%" cy="28%" r="72%">
          <stop offset="0%" stopColor={primaryLight} />
          <stop offset="68%" stopColor={primary} />
          <stop offset="100%" stopColor={primaryDark} />
        </radialGradient>
        <linearGradient id={`g-lin-${uid}`} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={primaryLight} />
          <stop offset="55%" stopColor={primary} />
          <stop offset="100%" stopColor={primaryDark} />
        </linearGradient>
        <linearGradient id={`g-sec-${uid}`} x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={shadeHex(secondary, 20)} />
          <stop offset="55%" stopColor={secondary} />
          <stop offset="100%" stopColor={secondaryDark} />
        </linearGradient>
      </defs>

      {/* Soft ground shadow */}
      <ellipse cx="32" cy="56" rx="18" ry="4" fill="#1C2421" fillOpacity="0.09" />

      {formType === 'tablet_round' && (
        <g>
          <circle cx="32" cy="31" r="21" fill={`url(#g-rad-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <ellipse cx="25" cy="21" rx="7" ry="4" transform="rotate(-24 25 21)" fill="#FFFFFF" fillOpacity="0.52" />
          {hasScoreLine && (
            <path d="M18 31H46" stroke={scoreStroke} strokeWidth="2.2" strokeLinecap="round" />
          )}
        </g>
      )}

      {formType === 'tablet_oval' && (
        <g transform="rotate(-26 32 31)">
          <rect x="10" y="19" width="44" height="24" rx="12" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="16" y="22.5" width="22" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.5" />
          {hasScoreLine && (
            <path d="M32 21V41" stroke={scoreStroke} strokeWidth="2.2" strokeLinecap="round" />
          )}
        </g>
      )}

      {formType === 'capsule' && (
        <g transform="rotate(-32 32 31)">
          <clipPath id={`cap-left-${uid}`}>
            <rect x="10" y="19" width="22" height="24" />
          </clipPath>
          <clipPath id={`cap-right-${uid}`}>
            <rect x="32" y="19" width="22" height="24" />
          </clipPath>
          <rect
            x="10"
            y="19"
            width="44"
            height="24"
            rx="12"
            fill={`url(#g-lin-${uid})`}
            clipPath={`url(#cap-left-${uid})`}
          />
          <rect
            x="10"
            y="19"
            width="44"
            height="24"
            rx="12"
            fill={`url(#g-sec-${uid})`}
            clipPath={`url(#cap-right-${uid})`}
          />
          <rect x="10" y="19" width="44" height="24" rx="12" stroke={strokeColor} strokeWidth="1.5" />
          <line x1="32" y1="19.5" x2="32" y2="42.5" stroke="#1C2421" strokeOpacity="0.18" strokeWidth="1.4" />
          <rect x="16" y="23" width="28" height="4.5" rx="2.2" fill="#FFFFFF" fillOpacity="0.48" />
        </g>
      )}

      {formType === 'effervescent' && (
        <g>
          <ellipse cx="32" cy="36" rx="22" ry="15" fill={primaryDark} stroke={strokeColor} strokeWidth="1.4" />
          <ellipse cx="32" cy="30" rx="22" ry="15" fill={`url(#g-rad-${uid})`} stroke={strokeColor} strokeWidth="1.4" />
          <circle cx="22" cy="28" r="2.2" fill="#FFFFFF" fillOpacity="0.65" />
          <circle cx="38" cy="25" r="1.8" fill="#FFFFFF" fillOpacity="0.65" />
          <circle cx="44" cy="33" r="1.5" fill="#FFFFFF" fillOpacity="0.55" />
          <circle cx="46" cy="14" r="3" fill="#7EB6E8" fillOpacity="0.55" />
          <circle cx="52" cy="20" r="2" fill="#7EB6E8" fillOpacity="0.45" />
          <circle cx="39" cy="11" r="1.8" fill="#7EB6E8" fillOpacity="0.4" />
        </g>
      )}

      {formType === 'drops' && (
        <g>
          <rect x="26" y="9" width="12" height="9" rx="3" fill="#52605A" />
          <path d="M29 18H35L38 24H26L29 18Z" fill="#D5D0C5" stroke="#9B968B" strokeWidth="1.2" />
          <rect x="19" y="24" width="26" height="28" rx="6" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="23" y="31" width="18" height="14" rx="2.5" fill="#FFFFFF" fillOpacity="0.88" />
          <path d="M32 33.5C32 33.5 28.5 38 28.5 40C28.5 41.9 30.1 43.3 32 43.3C33.9 43.3 35.5 41.9 35.5 40C35.5 38 32 33.5 32 33.5Z" fill="#2E7D5B" />
        </g>
      )}

      {formType === 'syrup' && (
        <g>
          <rect x="18" y="10" width="14" height="7" rx="2.5" fill="#52605A" />
          <path d="M20 17H30L34 24V48C34 50.8 31.8 53 29 53H21C18.2 53 16 50.8 16 48V24L20 17Z" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="19" y="29" width="12" height="14" rx="2" fill="#FFFFFF" fillOpacity="0.86" />
          <line x1="21.5" y1="34" x2="28.5" y2="34" stroke="#2E7D5B" strokeWidth="2" strokeLinecap="round" />
          <line x1="21.5" y1="39" x2="26.5" y2="39" stroke="#52605A" strokeWidth="1.5" strokeLinecap="round" />
          {/* Measuring cup */}
          <path d="M39 36H51L49.2 52H40.8L39 36Z" fill="#FFFFFF" fillOpacity="0.9" stroke="#9B968B" strokeWidth="1.4" />
          <path d="M40.3 44H49.7L49 51.3H41L40.3 44Z" fill={primary} fillOpacity="0.7" />
        </g>
      )}

      {formType === 'spray' && (
        <g>
          <path d="M30 8H34L36 22H28L30 8Z" fill="#FFFFFF" stroke="#9B968B" strokeWidth="1.4" />
          <rect x="24" y="21" width="16" height="5" rx="2" fill="#52605A" />
          <rect x="20" y="26" width="24" height="27" rx="6" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="24" y="33" width="16" height="12" rx="2" fill="#FFFFFF" fillOpacity="0.85" />
          <path d="M41 11L46 9M42 15H48M41 19L46 21" stroke="#2E7D5B" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      )}

      {formType === 'ointment' && (
        <g transform="rotate(-30 32 32)">
          <rect x="10" y="23" width="32" height="18" rx="4" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="10" y="23" width="6" height="18" rx="1.5" fill={primaryDark} />
          <rect x="20" y="27" width="15" height="10" rx="2" fill="#FFFFFF" fillOpacity="0.86" />
          <path d="M42 26L48 28V36L42 38V26Z" fill="#D5D0C5" stroke="#9B968B" strokeWidth="1.2" />
          <rect x="48" y="28.5" width="7" height="7" rx="1.5" fill="#52605A" />
        </g>
      )}

      {formType === 'inhaler' && (
        <g>
          <rect x="24" y="10" width="15" height="15" rx="3" fill="#D5D0C5" stroke="#8C9690" strokeWidth="1.4" />
          <path
            d="M21 22H42V40C42 46.5 36.8 52 30 52H16V39H26V22H21Z"
            fill={`url(#g-lin-${uid})`}
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <rect x="13" y="39" width="5" height="13" rx="2" fill="#52605A" />
        </g>
      )}

      {formType === 'sachet' && (
        <g>
          <rect x="14" y="12" width="36" height="40" rx="4" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <path d="M14 18H50M14 46H50" stroke={strokeColor} strokeWidth="1.2" strokeDasharray="3 2" />
          <rect x="20" y="23" width="24" height="18" rx="3" fill="#FFFFFF" fillOpacity="0.88" />
          <path d="M26 32H38M32 26V38" stroke="#2E7D5B" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}

      {formType === 'ampoule' && (
        <g transform="rotate(24 32 32)">
          <path
            d="M29 10H35L34 19L39 26V48C39 51 36.8 53 34 53H30C27.2 53 25 51 25 48V26L30 19L29 10Z"
            fill="#FFFFFF"
            fillOpacity="0.92"
            stroke="#8C9690"
            strokeWidth="1.5"
          />
          <path d="M26.5 33H37.5V48C37.5 50 35.8 51.5 34 51.5H30C28.2 51.5 26.5 50 26.5 48V33Z" fill={`url(#g-lin-${uid})`} />
          <line x1="29" y1="19" x2="35" y2="19" stroke="#C94436" strokeWidth="2" />
        </g>
      )}

      {formType === 'patch' && (
        <g transform="rotate(-24 32 32)">
          <rect x="9" y="21" width="46" height="22" rx="11" fill={`url(#g-lin-${uid})`} stroke={strokeColor} strokeWidth="1.5" />
          <rect x="23" y="24" width="18" height="16" rx="3" fill="#FFFFFF" fillOpacity="0.88" stroke={strokeColor} strokeWidth="1" />
          <circle cx="15" cy="28" r="1.1" fill={scoreStroke} />
          <circle cx="15" cy="36" r="1.1" fill={scoreStroke} />
          <circle cx="19" cy="32" r="1.1" fill={scoreStroke} />
          <circle cx="49" cy="28" r="1.1" fill={scoreStroke} />
          <circle cx="49" cy="36" r="1.1" fill={scoreStroke} />
          <circle cx="45" cy="32" r="1.1" fill={scoreStroke} />
        </g>
      )}

      {formType === 'herbs' && (
        <g>
          {/* Herbal leaf + flax/natural seeds */}
          <path
            d="M17 44C17 26 30 14 48 13C47 31 37 44 17 44Z"
            fill={`url(#g-lin-${uid})`}
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M16 45C24 37 33 28 45 16" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M27 34V26M34 27H41" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round" />
          {/* Natural seeds */}
          <ellipse cx="42" cy="44" rx="5.5" ry="3.2" transform="rotate(-18 42 44)" fill="#B68B6B" stroke="#7A563B" strokeWidth="1.1" />
          <ellipse cx="32" cy="49" rx="5" ry="2.8" transform="rotate(14 32 49)" fill="#C99E76" stroke="#7A563B" strokeWidth="1.1" />
          <ellipse cx="47" cy="50" rx="4.6" ry="2.6" transform="rotate(8 47 50)" fill="#9E7352" stroke="#6B4A31" strokeWidth="1.1" />
        </g>
      )}

      {formType === 'infusion' && (
        <g>
          {/* Warm herbal tea/infusion cup with steam & leaf */}
          <path d="M23 13C23 10.5 25 10.5 25 8M31 14C31 11 33 11 33 8M39 13C39 10.5 41 10.5 41 8" stroke="#8C9690" strokeWidth="1.7" strokeLinecap="round" />
          <path
            d="M44 26H49C52.3 26 55 28.7 55 32C55 35.3 52.3 38 49 38H44"
            stroke={strokeColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M14 22H45V39C45 46.2 39.2 52 32 52H27C19.8 52 14 46.2 14 39V22Z"
            fill={`url(#g-lin-${uid})`}
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <ellipse cx="29.5" cy="22" rx="15.5" ry="3.8" fill={primaryLight} stroke={strokeColor} strokeWidth="1.3" />
          <path d="M24 36C24 31 28 28 35 28C35 34 31 38 24 36Z" fill="#2E7D5B" fillOpacity="0.85" />
          <path d="M24 36L33 29.5" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )}

      {formType === 'food_remedy' && (
        <g>
          {/* Natural botanical bulb (garlic / ginger / honey drop) */}
          <path
            d="M32 10C30.5 15 29.5 18 27 21C20 24 16 30.5 16 38C16 46 22.5 52 32 52C41.5 52 48 46 48 38C48 30.5 44 24 37 21C34.5 18 33.5 15 32 10Z"
            fill={`url(#g-rad-${uid})`}
            stroke={strokeColor}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M32 20C28 27 26 36 27 51" stroke={scoreStroke} strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          <path d="M32 20C36 27 38 36 37 51" stroke={scoreStroke} strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          {/* Sprout leaf on top */}
          <path d="M32 13C35 9 40 8 44 10C41 14 36 15 32 13Z" fill="#5A9E7D" stroke="#2E7D5B" strokeWidth="1" />
        </g>
      )}
    </svg>
  );

  if (photoPath && !imgFailed) {
    return (
      <div
        className={`med-photo-frame relative shrink-0 rounded-2xl overflow-hidden border border-[var(--border-soft)] bg-white ${className}`}
        style={{ width: size, height: size }}
      >
        <img
          src={photoPath}
          alt="Фото упаковки препарата"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="med-photo-vivid w-full h-full object-cover"
        />
        {!cleanPhoto && (
          <div
            className="absolute -bottom-1 -right-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-0.5 shadow-sm"
            title="Форма выпуска"
          >
            {renderVector(Math.max(24, Math.round(size * 0.44)))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`shrink-0 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] flex items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {renderVector(Math.round(size * 0.84))}
    </div>
  );
};
