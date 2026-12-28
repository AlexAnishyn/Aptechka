import React from 'react';

export type NavTabId = 'today' | 'pharmacy' | 'recipes' | 'card' | 'assistant';

interface NavCategoryIconProps {
  tab: NavTabId;
  size?: number;
  active?: boolean;
}

/**
 * Hand-crafted multi-color designer vector icons for the 5 main Aptechka sections.
 * Each category carries its own signature palette and visual silhouette.
 */
export const NavCategoryIcon: React.FC<NavCategoryIconProps> = ({
  tab,
  size = 24,
  active = false,
}) => {
  const uid = React.useId().replace(/:/g, '');

  switch (tab) {
    case 'today':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
        >
          <defs>
            <linearGradient id={`sun-${uid}`} x1="5" y1="4" x2="27" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          {/* Warm amber rounded tile */}
          <rect x="2" y="3" width="28" height="26" rx="8" fill={`url(#sun-${uid})`} />
          {/* Sun rays & rising orb */}
          <circle cx="16" cy="14.5" r="5.5" fill="#FEF3C7" />
          <path
            d="M16 6V7.8M9.8 8.6L11.1 9.9M22.2 8.6L20.9 9.9M7.5 14.5H9.3M22.7 14.5H24.5"
            stroke="#FEF3C7"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          {/* Crisp check ribbon across horizon */}
          <path
            d="M6.5 22.2C10.5 19.8 21.5 19.8 25.5 22.2"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="23.2" cy="23.2" r="5.8" fill="#FFFFFF" />
          <path
            d="M20.6 23.2L22.4 25L25.8 21.4"
            stroke="#EA580C"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'pharmacy':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
        >
          <defs>
            <linearGradient id={`med-${uid}`} x1="3" y1="4" x2="29" y2="29" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>
          {/* Case handle */}
          <path
            d="M11.5 7.5V6C11.5 4.9 12.4 4 13.5 4H18.5C19.6 4 20.5 4.9 20.5 6V7.5"
            stroke="#059669"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Emerald kit box */}
          <rect x="2.5" y="7" width="27" height="21" rx="7" fill={`url(#med-${uid})`} />
          {/* Crisp white pharmacy cross */}
          <rect x="13.7" y="11.5" width="4.6" height="12" rx="2.1" fill="#FFFFFF" />
          <rect x="10" y="15.2" width="12" height="4.6" rx="2.1" fill="#FFFFFF" />
          {/* Tiny warm gold accent capsule in bottom-right */}
          <rect
            x="20.2"
            y="21.2"
            width="9.4"
            height="5.2"
            rx="2.6"
            transform="rotate(-24 20.2 21.2)"
            fill="#FEF08A"
            stroke="#047857"
            strokeWidth="1.2"
          />
        </svg>
      );

    case 'recipes':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
        >
          <defs>
            <linearGradient id={`crs-${uid}`} x1="3" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          {/* Royal sapphire clipboard/schedule body */}
          <rect x="4" y="4" width="21" height="24" rx="6.5" fill={`url(#crs-${uid})`} />
          {/* White checklist lines */}
          <rect x="8.2" y="10" width="9.5" height="2.4" rx="1.2" fill="#FFFFFF" />
          <rect x="8.2" y="15" width="12.5" height="2.4" rx="1.2" fill="#E0F2FE" />
          <rect x="8.2" y="20" width="7.5" height="2.4" rx="1.2" fill="#BAE6FD" />
          {/* Bright clock badge for timing */}
          <circle cx="23.2" cy="22.5" r="6.3" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.6" />
          <path
            d="M23.2 19.3V22.5L25.4 23.9"
            stroke="#1D4ED8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Small green leaf accent at top-right */}
          <path
            d="M21 9.5C21 5.6 24.1 3 28.5 3C28.5 7.4 25.5 9.5 21 9.5Z"
            fill="#34D399"
          />
        </svg>
      );

    case 'card':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
        >
          <defs>
            <linearGradient id={`hrt-${uid}`} x1="4" y1="5" x2="28" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          {/* Sculpted coral-rose heart */}
          <path
            d="M16 28.2C15.5 28.2 15 28 14.5 27.6C8.1 22.8 3 18.1 3 12.1C3 7.6 6.4 4.3 10.6 4.3C12.9 4.3 15 5.4 16 7.1C17 5.4 19.1 4.3 21.4 4.3C25.6 4.3 29 7.6 29 12.1C29 18.1 23.9 22.8 17.5 27.6C17 28 16.5 28.2 16 28.2Z"
            fill={`url(#hrt-${uid})`}
          />
          {/* Soft highlight */}
          <ellipse cx="10.2" cy="9.4" rx="2.8" ry="1.6" transform="rotate(-28 10.2 9.4)" fill="#FFFFFF" fillOpacity="0.32" />
          {/* Crisp white ECG pulse wave */}
          <path
            d="M7.2 16.2H11.5L13.6 11.8L16.7 20.4L19 15.2L20.5 16.2H24.8"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'assistant':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-150 ${active ? 'scale-105' : ''}`}
        >
          <defs>
            <linearGradient id={`ast-${uid}`} x1="3" y1="3" x2="29" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#A78BFA" />
              <stop offset="55%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#4F46E5" />
            </linearGradient>
          </defs>
          {/* Friendly speech bubble */}
          <path
            d="M16 4C8.8 4 3 8.8 3 14.8C3 17.8 4.4 20.5 6.8 22.5L5.2 27.7C5 28.3 5.6 28.8 6.2 28.5L11.7 25.5C13.1 25.8 14.5 26 16 26C23.2 26 29 21.1 29 14.8C29 8.8 23.2 4 16 4Z"
            fill={`url(#ast-${uid})`}
          />
          {/* Primary glowing 4-point care star */}
          <path
            d="M14.5 9.4L16 13.3L19.9 14.8L16 16.3L14.5 20.2L13 16.3L9.1 14.8L13 13.3L14.5 9.4Z"
            fill="#FEF08A"
          />
          {/* Companion spark */}
          <path
            d="M21.8 10L22.5 11.9L24.4 12.6L22.5 13.3L21.8 15.2L21.1 13.3L19.2 12.6L21.1 11.9L21.8 10Z"
            fill="#FFFFFF"
          />
        </svg>
      );
  }
};
