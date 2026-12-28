import React from 'react';

interface AptechkaLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

/**
 * Conceptual Aptechka brand emblem:
 * A precision rounded shield framing a luminous pharmacy cross whose upper-right
 * petal unfolds into a botanical leaf (uniting modern pharmacy medications,
 * natural daily remedies, and gentle care in one recognizable mark).
 */
export const AptechkaLogo: React.FC<AptechkaLogoProps> = ({
  size = 36,
  showWordmark = true,
  className = '',
}) => {
  const uid = React.useId().replace(/:/g, '');
  const gradBg = `apt-bg-${uid}`;
  const gradLeaf = `apt-leaf-${uid}`;
  const gradShine = `apt-shine-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_3px_8px_rgba(14,165,233,0.28)]"
      >
        <defs>
          <linearGradient id={gradBg} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0284C7" />
            <stop offset="55%" stopColor="#0D9488" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
          <linearGradient id={gradLeaf} x1="25" y1="11" x2="39" y2="25" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="100%" stopColor="#6EE7B7" />
          </linearGradient>
          <linearGradient id={gradShine} x1="10" y1="4" x2="36" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Rounded squircle emblem body */}
        <rect x="2" y="2" width="44" height="44" rx="14" fill={`url(#${gradBg})`} />
        {/* Subtle top-left glass specular highlight */}
        <path
          d="M16 3.5H32C39.2 3.5 44.5 8.8 44.5 16V18C34 22.5 19 23.5 3.5 17.5V16C3.5 8.8 8.8 3.5 16 3.5Z"
          fill={`url(#${gradShine})`}
        />
        {/* Inner crisp rim */}
        <rect
          x="2.75"
          y="2.75"
          width="42.5"
          height="42.5"
          rx="13.25"
          stroke="#FFFFFF"
          strokeOpacity="0.24"
          strokeWidth="1.5"
        />

        {/* Conceptual capsule-cross vertical bar (rounded pill silhouette) */}
        <rect x="19.5" y="10.5" width="9" height="27" rx="4.5" fill="#FFFFFF" />
        {/* Conceptual horizontal arm (left + center pill bar) */}
        <rect x="10.5" y="19.5" width="27" height="9" rx="4.5" fill="#FFFFFF" />

        {/* Organic care leaf blossoming from the upper-right quadrant of the cross */}
        <path
          d="M27.5 20.5C27.5 14.5 31.8 10.5 38 10.5C38 16.7 34 20.5 27.5 20.5Z"
          fill={`url(#${gradLeaf})`}
        />
        {/* Subtle heart/pulse dot anchor in the center of the cross */}
        <circle cx="24" cy="24" r="2.6" fill="#0D9488" />
      </svg>

      {showWordmark && (
        <span className="font-display text-[21px] font-extrabold tracking-[-0.025em] leading-none text-[var(--text-primary)] whitespace-nowrap">
          Aptechka
        </span>
      )}
    </span>
  );
};
