import type { Medication, PillFormType } from '../types/models';
import { resolveApiUrl } from '../services/aiClient';

export const CATALOG_MED_PHOTOS: Array<{ keywords: string[]; photoPath: string }> = [
  {
    keywords: ['амлодипин', 'amlodipine', 'норваск'],
    photoPath: '/assets/meds/amlodipine.jpg',
  },
  {
    keywords: ['кардиомагнил', 'cardiomagnyl', 'аспирин кардио', 'тромбо асс'],
    photoPath: '/assets/meds/cardiomagnyl.jpg',
  },
  {
    keywords: ['аторвастатин', 'atorvastatin', 'липримар', 'аторис'],
    photoPath: '/assets/meds/atorvastatin.jpg',
  },
  {
    keywords: ['омепразол', 'omeprazole', 'омез', 'ультоп'],
    photoPath: '/assets/meds/omeprazole.jpg',
  },
  {
    keywords: ['парацетамол', 'paracetamol', 'панадол', 'эффералган'],
    photoPath: '/assets/meds/paracetamol.jpg',
  },
  {
    keywords: ['називин', 'nazivin', 'оксиметазолин', 'oxymetazoline'],
    photoPath: '/assets/meds/nazivin.jpg',
  },
];

export function matchCatalogMedicationPhoto(name?: string, inn?: string): string | null {
  const hay = `${name || ''} ${inn || ''}`.toLowerCase();
  if (!hay.trim()) return null;
  for (const item of CATALOG_MED_PHOTOS) {
    if (item.keywords.some((kw) => hay.includes(kw))) {
      return item.photoPath;
    }
  }
  return null;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pickDeterministicPalette(name: string, formType: PillFormType): { primary: string; accent: string; soft: string } {
  if (formType === 'herbs' || formType === 'infusion' || formType === 'food_remedy') {
    return { primary: '#059669', accent: '#65A30D', soft: '#D1FAE5' };
  }
  if (formType === 'syrup') {
    return { primary: '#EA580C', accent: '#F59E0B', soft: '#FFEDD5' };
  }
  if (formType === 'spray' || formType === 'drops') {
    return { primary: '#0284C7', accent: '#06B6D4', soft: '#E0F2FE' };
  }
  if (formType === 'ointment') {
    return { primary: '#0D9488', accent: '#10B981', soft: '#CCFBF1' };
  }
  const palettes = [
    { primary: '#2563EB', accent: '#06B6D4', soft: '#DBEAFE' },
    { primary: '#059669', accent: '#10B981', soft: '#D1FAE5' },
    { primary: '#7C3AED', accent: '#EC4899', soft: '#EDE9FE' },
    { primary: '#EA580C', accent: '#F59E0B', soft: '#FFEDD5' },
    { primary: '#E11D48', accent: '#FB7185', soft: '#FFE4E6' },
    { primary: '#0284C7', accent: '#38BDF8', soft: '#E0F2FE' },
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return palettes[hash % palettes.length];
}

export interface PackArtworkOptions {
  name: string;
  dosage?: string;
  inn?: string;
  formType: PillFormType;
  primaryColor?: string;
  accentColor?: string;
  subtitle?: string;
}

/**
 * Generates a realistic 3D-shaded pharmaceutical product packaging visual (carton box / bottle /
 * syrup / spray / tube / eco-pouch) as a crisp SVG data URL when no real internet photo is found.
 */
export function buildAiStyleMedicationPackSvgDataUrl(opts: PackArtworkOptions): string {
  const palette = pickDeterministicPalette(opts.name, opts.formType);
  const primary = opts.primaryColor || palette.primary;
  const accent = opts.accentColor || palette.accent;
  const soft = palette.soft;
  const safeName = escapeXml((opts.name || 'Препарат').trim().slice(0, 18));
  const safeDosage = escapeXml((opts.dosage || '').trim().slice(0, 14));
  const safeSub = escapeXml((opts.subtitle || opts.inn || '').trim().slice(0, 22));

  const isBottle = opts.formType === 'syrup' || opts.formType === 'drops';
  const isSpray = opts.formType === 'spray' || opts.formType === 'inhaler';
  const isTube = opts.formType === 'ointment';
  const isNatural =
    opts.formType === 'herbs' || opts.formType === 'infusion' || opts.formType === 'food_remedy';

  let bodySvg = '';
  if (isBottle) {
    bodySvg = `
      <!-- Carton Box Behind -->
      <rect x="24" y="34" width="114" height="148" rx="10" fill="#FFFFFF" stroke="#D5DCE4" stroke-width="2" />
      <rect x="24" y="34" width="114" height="36" rx="10" fill="${primary}" />
      <rect x="24" y="58" width="114" height="12" fill="${primary}" />
      <rect x="24" y="70" width="114" height="6" fill="${accent}" />
      <text x="36" y="102" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="800" fill="#0F172A">${safeName}</text>
      <text x="36" y="122" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" fill="${primary}">${safeDosage}</text>
      <text x="36" y="142" font-family="system-ui, -apple-system, sans-serif" font-size="9" fill="#64748B">${safeSub}</text>
      <!-- Amber Glass Bottle -->
      <rect x="136" y="58" width="26" height="14" rx="4" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.5" />
      <path d="M138 72H160L170 92V172C170 178 165 182 159 182H139C133 182 128 178 128 172V92L138 72Z" fill="url(#amberBottle)" stroke="#78350F" stroke-width="1.5" />
      <rect x="132" y="104" width="34" height="52" rx="4" fill="#FFFFFF" fill-opacity="0.95" />
      <rect x="132" y="104" width="34" height="11" rx="3" fill="${primary}" />
      <rect x="137" y="123" width="24" height="4" rx="2" fill="#1E293B" />
      <rect x="137" y="132" width="18" height="3.5" rx="1.75" fill="${accent}" />
    `;
  } else if (isSpray) {
    bodySvg = `
      <!-- Spray Box -->
      <rect x="82" y="34" width="90" height="148" rx="10" fill="#FFFFFF" stroke="#D5DCE4" stroke-width="2" />
      <rect x="82" y="34" width="90" height="42" rx="10" fill="${primary}" />
      <rect x="82" y="64" width="90" height="12" fill="${primary}" />
      <path d="M82 142 Q127 126 172 148 L172 182 L82 182 Z" fill="${soft}" />
      <text x="92" y="102" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="#0F172A">${safeName}</text>
      <text x="92" y="122" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" fill="${primary}">${safeDosage}</text>
      <!-- Nasal Spray Bottle -->
      <path d="M52 44H60L64 82H48L52 44Z" fill="#FFFFFF" stroke="#94A3B8" stroke-width="1.5" />
      <rect x="42" y="80" width="28" height="10" rx="3" fill="#CBD5E1" />
      <rect x="34" y="90" width="44" height="92" rx="10" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.5" />
      <rect x="38" y="112" width="36" height="46" rx="5" fill="#FFFFFF" stroke="#E2E8F0" />
      <rect x="38" y="112" width="36" height="12" rx="4" fill="${primary}" />
      <rect x="44" y="131" width="24" height="4" rx="2" fill="#0F172A" />
      <rect x="44" y="140" width="16" height="3.5" rx="1.75" fill="${accent}" />
    `;
  } else if (isTube) {
    bodySvg = `
      <!-- Carton Box -->
      <rect x="20" y="36" width="160" height="82" rx="10" fill="#FFFFFF" stroke="#D5DCE4" stroke-width="2" />
      <rect x="20" y="36" width="160" height="22" rx="10" fill="${primary}" />
      <rect x="20" y="50" width="160" height="8" fill="${primary}" />
      <text x="32" y="84" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="800" fill="#0F172A">${safeName}</text>
      <text x="32" y="104" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" fill="${primary}">${safeDosage}</text>
      <!-- Ointment Tube -->
      <g transform="translate(22, 128)">
        <rect x="0" y="10" width="118" height="36" rx="6" fill="#FFFFFF" stroke="#94A3B8" stroke-width="1.6" />
        <rect x="0" y="10" width="14" height="36" rx="2" fill="#CBD5E1" />
        <rect x="22" y="10" width="82" height="11" fill="${primary}" />
        <rect x="22" y="21" width="82" height="4" fill="${accent}" />
        <path d="M118 16L134 21V35L118 40V16Z" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1.4" />
        <rect x="134" y="19" width="20" height="18" rx="3" fill="#475569" />
      </g>
    `;
  } else if (isNatural) {
    bodySvg = `
      <!-- Eco Kraft Pouch -->
      <path d="M44 36H156L164 174C164 180 159 184 153 184H47C41 184 36 180 36 174L44 36Z" fill="url(#kraftGrad)" stroke="#A16207" stroke-width="1.8" />
      <line x1="43" y1="54" x2="157" y2="54" stroke="#A16207" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="5 3" />
      <rect x="52" y="68" width="96" height="84" rx="10" fill="#FFFFFF" fill-opacity="0.96" stroke="#D9F99D" stroke-width="1.5" />
      <circle cx="100" cy="90" r="14" fill="${soft}" />
      <path d="M93 96C93 86 100 81 108 81C107 90 102 96 93 96Z" fill="${primary}" />
      <text x="100" y="120" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="#1E293B">${safeName}</text>
      <text x="100" y="138" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="700" fill="${primary}">${safeDosage || 'Натуральное'}</text>
    `;
  } else {
    // Classic European Pharmacy Carton Box + Metallic Foil Blister Strip
    const pillFill = opts.formType === 'capsule' ? accent : '#FFFFFF';
    bodySvg = `
      <!-- 3D Box Side -->
      <path d="M22 46L34 38V140L22 148V46Z" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1.2" />
      <!-- Front Carton Box -->
      <rect x="34" y="38" width="136" height="102" rx="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.8" />
      <path d="M34 46C34 41.6 37.6 38 42 38H162C166.4 38 170 41.6 170 46V64H34V46Z" fill="${primary}" />
      <path d="M34 114 Q102 98 170 120 L170 132 C170 136.4 166.4 140 162 140 H42 C37.6 140 34 136.4 34 132 Z" fill="${soft}" />
      <rect x="148" y="45" width="12" height="12" rx="3" fill="#FFFFFF" fill-opacity="0.92" />
      <path d="M154 47.5V54.5M150.5 51H157.5" stroke="${primary}" stroke-width="2" stroke-linecap="round" />
      <text x="44" y="88" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="800" fill="#0F172A">${safeName}</text>
      <text x="44" y="108" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${primary}">${safeDosage}</text>
      <text x="44" y="128" font-family="system-ui, -apple-system, sans-serif" font-size="9" fill="#64748B">${safeSub}</text>
      <!-- Metallic Foil Blister in foreground -->
      <g transform="translate(66, 134) rotate(-8)">
        <rect x="0" y="0" width="108" height="44" rx="10" fill="url(#foilGrad)" stroke="#94A3B8" stroke-width="1.5" />
        <ellipse cx="22" cy="14" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
        <ellipse cx="54" cy="14" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
        <ellipse cx="86" cy="14" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
        <ellipse cx="22" cy="30" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
        <ellipse cx="54" cy="30" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
        <ellipse cx="86" cy="30" rx="11" ry="6.5" fill="${pillFill}" stroke="#CBD5E1" stroke-width="1.2" />
      </g>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    <defs>
      <linearGradient id="bgStudio" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#F8FAFC" />
        <stop offset="100%" stop-color="#E8EEF5" />
      </linearGradient>
      <linearGradient id="foilGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#F1F5F9" />
        <stop offset="50%" stop-color="#CBD5E1" />
        <stop offset="100%" stop-color="#E2E8F0" />
      </linearGradient>
      <linearGradient id="amberBottle" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#78350F" />
        <stop offset="45%" stop-color="#B45309" />
        <stop offset="100%" stop-color="#451A03" />
      </linearGradient>
      <linearGradient id="kraftGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FEF3C7" />
        <stop offset="100%" stop-color="#E7CBA0" />
      </linearGradient>
    </defs>
    <rect width="200" height="200" fill="url(#bgStudio)" />
    <ellipse cx="100" cy="182" rx="74" ry="10" fill="#0F172A" fill-opacity="0.1" />
    ${bodySvg}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`;
}

export interface ResolvedMedicationImage {
  photoPath: string;
  source: 'catalog' | 'internet' | 'ai_generated';
}

/**
 * Resolves a real photograph for a medication:
 * 1) Checks built-in studio product photos for common seed medications.
 * 2) Queries backend `/api/medications/image` which searches real photos on the internet
 *    (Wikimedia Commons / Wikipedia) and falls back to AI-styled package design via Gemini.
 * 3) Offline/fallback: synthesizes a tailored pharmaceutical product package visual locally.
 */
export async function resolveMedicationImage(
  med: Pick<Medication, 'name' | 'inn' | 'dosage' | 'form_type' | 'color_primary'>,
  apiBaseUrl?: string,
  options?: { forceRefresh?: boolean },
): Promise<ResolvedMedicationImage> {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (!forceRefresh) {
    const catalogMatch = matchCatalogMedicationPhoto(med.name, med.inn);
    if (catalogMatch) {
      return { photoPath: catalogMatch, source: 'catalog' };
    }
  }

  try {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 22_000);
    const res = await fetch(resolveApiUrl('/api/medications/image', apiBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: med.name,
        inn: med.inn,
        dosage: med.dosage,
        formType: med.form_type,
        forceRefresh,
      }),
      signal: controller.signal,
    });
    globalThis.clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        photoUrl?: string;
        source?: 'internet' | 'ai_generated';
        aiPalette?: { primaryColor?: string; accentColor?: string; subtitle?: string };
      };
      if (data.photoUrl && typeof data.photoUrl === 'string') {
        return {
          photoPath: data.photoUrl,
          source: data.source === 'internet' ? 'internet' : 'ai_generated',
        };
      }
      if (data.aiPalette) {
        return {
          photoPath: buildAiStyleMedicationPackSvgDataUrl({
            name: med.name,
            dosage: med.dosage,
            inn: med.inn,
            formType: med.form_type,
            primaryColor: data.aiPalette.primaryColor,
            accentColor: data.aiPalette.accentColor,
            subtitle: data.aiPalette.subtitle,
          }),
          source: 'ai_generated',
        };
      }
    }
  } catch {
    // Offline or network timeout — fall back cleanly to local tailored package render
  }

  return {
    photoPath: buildAiStyleMedicationPackSvgDataUrl({
      name: med.name,
      dosage: med.dosage,
      inn: med.inn,
      formType: med.form_type,
    }),
    source: 'ai_generated',
  };
}
