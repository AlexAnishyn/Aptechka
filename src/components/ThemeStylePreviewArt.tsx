import React from 'react';
import type { ThemeStyle } from '../types/models';

interface ThemeStylePreviewArtProps {
  styleId: ThemeStyle;
}

/**
 * Distinct miniature UI preview illustrations for all 6 visual themes so users
 * immediately see each style's layout personality before selecting it.
 */
export const ThemeStylePreviewArt: React.FC<ThemeStylePreviewArtProps> = ({ styleId }) => {
  switch (styleId) {
    case 'mosaic':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#F3F4F8" />
          {/* Header */}
          <rect x="8" y="7" width="144" height="12" rx="6" fill="#FFFFFF" stroke="#CFD6E6" strokeWidth="1.2" />
          <circle cx="16" cy="13" r="3.5" fill="#2563EB" />
          <rect x="24" y="11" width="38" height="4" rx="2" fill="#172030" />
          <rect x="128" y="10" width="18" height="6" rx="3" fill="#E5EFFF" />
          {/* 4 colorful bento tiles */}
          <rect x="8" y="24" width="69" height="27" rx="9" fill="#FFF9EB" stroke="#E8C987" strokeWidth="1.5" />
          <circle cx="19" cy="34" r="5" fill="#F59E0B" />
          <rect x="28" y="30" width="38" height="4.5" rx="2" fill="#9E5C0A" />
          <rect x="28" y="38" width="26" height="3.5" rx="1.75" fill="#D9A85B" />

          <rect x="83" y="24" width="69" height="27" rx="9" fill="#EDF6FF" stroke="#9EC5EE" strokeWidth="1.5" />
          <circle cx="94" cy="34" r="5" fill="#2563EB" />
          <rect x="103" y="30" width="38" height="4.5" rx="2" fill="#175796" />
          <rect x="103" y="38" width="28" height="3.5" rx="1.75" fill="#77AEE6" />

          <rect x="8" y="56" width="69" height="25" rx="9" fill="#ECFBF2" stroke="#94D4B0" strokeWidth="1.5" />
          <circle cx="19" cy="68" r="5" fill="#10B981" />
          <rect x="28" y="64" width="36" height="4.5" rx="2" fill="#186B43" />
          <rect x="28" y="72" width="24" height="3" rx="1.5" fill="#7AC89E" />

          <rect x="83" y="56" width="69" height="25" rx="9" fill="#FFF0F2" stroke="#ECAEBA" strokeWidth="1.5" />
          <circle cx="94" cy="68" r="5" fill="#F43F5E" />
          <rect x="103" y="64" width="34" height="4.5" rx="2" fill="#A12D48" />
          <rect x="103" y="72" width="26" height="3" rx="1.5" fill="#E38FA1" />
        </svg>
      );

    case 'apple':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#F2F4F7" />
          {/* Clean white iOS summary card */}
          <rect x="10" y="9" width="54" height="70" rx="12" fill="#FFFFFF" stroke="#DCE2EC" strokeWidth="1" />
          <circle cx="37" cy="36" r="15" fill="none" stroke="#EBF4FF" strokeWidth="4.5" />
          <circle
            cx="37"
            cy="36"
            r="15"
            fill="none"
            stroke="#0A7AFF"
            strokeWidth="4.5"
            strokeDasharray="68 28"
            strokeLinecap="round"
            transform="rotate(-90 37 36)"
          />
          <rect x="21" y="60" width="32" height="5" rx="2.5" fill="#111827" />
          <rect x="25" y="68" width="24" height="3.5" rx="1.75" fill="#94A3B8" />
          {/* Crisp stacked white list rows */}
          <rect x="70" y="9" width="80" height="32" rx="12" fill="#FFFFFF" stroke="#DCE2EC" strokeWidth="1" />
          <circle cx="83" cy="25" r="6" fill="#EBF4FF" />
          <circle cx="83" cy="25" r="3" fill="#0A7AFF" />
          <rect x="94" y="19" width="44" height="4.5" rx="2" fill="#111827" />
          <rect x="94" y="27" width="30" height="3.5" rx="1.75" fill="#94A3B8" />

          <rect x="70" y="47" width="80" height="32" rx="12" fill="#FFFFFF" stroke="#DCE2EC" strokeWidth="1" />
          <circle cx="83" cy="63" r="6" fill="#EEF9F2" />
          <path d="M80 63 l2 2 4-4" fill="none" stroke="#16A34A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="94" y="57" width="40" height="4.5" rx="2" fill="#111827" />
          <rect x="94" y="65" width="34" height="6" rx="3" fill="#0A7AFF" />
        </svg>
      );

    case 'material':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#F3F1EA" />
          {/* Organic tonal sage rounded cards & capsule buttons */}
          <rect x="9" y="9" width="142" height="34" rx="17" fill="#DCEFE5" />
          <circle cx="27" cy="26" r="9" fill="#2B7857" />
          <path d="M23 26 h8 M27 22 v8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="43" y="19" width="56" height="5" rx="2.5" fill="#1A2320" />
          <rect x="43" y="28" width="38" height="4" rx="2" fill="#4C5B55" />
          <rect x="108" y="19" width="34" height="14" rx="7" fill="#2B7857" />

          <rect x="9" y="49" width="68" height="30" rx="15" fill="#FAF0DC" />
          <rect x="20" y="58" width="36" height="4.5" rx="2.25" fill="#8A540E" />
          <rect x="20" y="66" width="46" height="7" rx="3.5" fill="#FFFDF8" />

          <rect x="83" y="49" width="68" height="30" rx="15" fill="#FFFDF8" stroke="#D6D0C2" strokeWidth="1" />
          <rect x="94" y="58" width="40" height="4.5" rx="2.25" fill="#1A2320" />
          <rect x="94" y="66" width="30" height="7" rx="3.5" fill="#2B7857" />
        </svg>
      );

    case 'neobrutal':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#FFFDF5" />
          {/* Hard black offset shadows + vibrant fills */}
          <rect x="12" y="12" width="66" height="32" rx="4" fill="#18181B" />
          <rect x="9" y="9" width="66" height="32" rx="4" fill="#FEF08A" stroke="#18181B" strokeWidth="2.2" />
          <rect x="16" y="17" width="36" height="5" rx="1.5" fill="#18181B" />
          <rect x="16" y="26" width="24" height="7" rx="2" fill="#FF6B35" stroke="#18181B" strokeWidth="1.4" />

          <rect x="88" y="12" width="63" height="32" rx="4" fill="#18181B" />
          <rect x="85" y="9" width="63" height="32" rx="4" fill="#BAE6FD" stroke="#18181B" strokeWidth="2.2" />
          <rect x="92" y="17" width="38" height="5" rx="1.5" fill="#18181B" />
          <rect x="92" y="26" width="28" height="4" rx="1" fill="#0C4A6E" />

          <rect x="12" y="53" width="139" height="27" rx="4" fill="#18181B" />
          <rect x="9" y="50" width="139" height="27" rx="4" fill="#DDD6FE" stroke="#18181B" strokeWidth="2.2" />
          <rect x="17" y="58" width="54" height="5" rx="1.5" fill="#18181B" />
          <rect x="17" y="66" width="38" height="4" rx="1" fill="#4C1D95" />
          <rect x="108" y="56" width="32" height="14" rx="3" fill="#FF6B35" stroke="#18181B" strokeWidth="1.8" />
        </svg>
      );

    case 'editorial':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#F7F2E8" />
          {/* Classic serif book page with hairline rules & burgundy masthead */}
          <rect x="10" y="8" width="140" height="72" rx="3" fill="#FFFDF8" stroke="#CBBFA9" strokeWidth="1.4" />
          <text
            x="20"
            y="24"
            fill="#7F2D3A"
            fontFamily="Lora, Georgia, serif"
            fontSize="11.5"
            fontWeight="700"
          >
            Аптечка
          </text>
          <line x1="20" y1="30" x2="140" y2="30" stroke="#7F2D3A" strokeWidth="1.4" />
          <line x1="20" y1="33" x2="140" y2="33" stroke="#CBBFA9" strokeWidth="0.7" />
          <rect x="20" y="40" width="76" height="4.5" rx="1" fill="#241C14" />
          <rect x="20" y="48" width="58" height="3.5" rx="1" fill="#8C7B68" />
          <rect x="106" y="40" width="34" height="12" rx="2" fill="#7F2D3A" />
          <line x1="20" y1="59" x2="140" y2="59" stroke="#E5DBCA" strokeWidth="1" />
          <rect x="20" y="65" width="66" height="4" rx="1" fill="#241C14" />
          <rect x="108" y="64" width="32" height="8" rx="2" fill="#F7E8EA" stroke="#D9B0B6" strokeWidth="1" />
        </svg>
      );

    case 'contrast':
      return (
        <svg viewBox="0 0 160 88" className="w-full h-20 rounded-xl overflow-hidden block" aria-hidden="true">
          <rect width="160" height="88" fill="#FFFFFF" />
          {/* WCAG AAA crisp thick black frames & bold high-contrast cobalt + gold */}
          <rect x="8" y="8" width="144" height="18" rx="4" fill="#000000" />
          <rect x="16" y="14" width="56" height="6" rx="2" fill="#FFFFFF" />
          <rect x="116" y="12" width="28" height="10" rx="3" fill="#FFD400" />

          <rect x="8" y="32" width="144" height="22" rx="6" fill="#FFFFFF" stroke="#000000" strokeWidth="2.4" />
          <rect x="16" y="39" width="64" height="6" rx="2" fill="#000000" />
          <rect x="104" y="36" width="40" height="14" rx="4" fill="#0047AB" />

          <rect x="8" y="60" width="144" height="20" rx="6" fill="#FFF7D6" stroke="#000000" strokeWidth="2.4" />
          <rect x="16" y="67" width="78" height="6" rx="2" fill="#000000" />
          <rect x="112" y="65" width="32" height="10" rx="3" fill="#000000" />
        </svg>
      );
  }
};
