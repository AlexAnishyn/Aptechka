export interface EmergencyCountryInfo {
  countryCode: string;
  countryName: string;
  emergencyNumber: string;
  serviceLabel: string;
  source: 'ip' | 'fallback' | 'manual';
}

interface CountryEmergencyEntry {
  countryName: string;
  emergencyNumber: string;
  serviceLabel: string;
}

const COUNTRY_EMERGENCY_MAP: Record<string, CountryEmergencyEntry> = {
  RU: { countryName: 'Россия', emergencyNumber: '103', serviceLabel: 'Скорая' },
  BY: { countryName: 'Беларусь', emergencyNumber: '103', serviceLabel: 'Скорая' },
  KZ: { countryName: 'Казахстан', emergencyNumber: '103', serviceLabel: 'Скорая' },
  UA: { countryName: 'Украина', emergencyNumber: '103', serviceLabel: 'Скорая' },
  UZ: { countryName: 'Узбекистан', emergencyNumber: '103', serviceLabel: 'Скорая' },
  KG: { countryName: 'Кыргызстан', emergencyNumber: '103', serviceLabel: 'Скорая' },
  AM: { countryName: 'Армения', emergencyNumber: '103', serviceLabel: 'Скорая' },
  AZ: { countryName: 'Азербайджан', emergencyNumber: '103', serviceLabel: 'Скорая' },
  MD: { countryName: 'Молдова', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  GE: { countryName: 'Грузия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  TJ: { countryName: 'Таджикистан', emergencyNumber: '103', serviceLabel: 'Скорая' },
  TM: { countryName: 'Туркменистан', emergencyNumber: '103', serviceLabel: 'Скорая' },

  US: { countryName: 'США', emergencyNumber: '911', serviceLabel: 'Экстренная' },
  CA: { countryName: 'Канада', emergencyNumber: '911', serviceLabel: 'Экстренная' },
  MX: { countryName: 'Мексика', emergencyNumber: '911', serviceLabel: 'Экстренная' },
  GB: { countryName: 'Великобритания', emergencyNumber: '999', serviceLabel: 'Экстренная' },
  IE: { countryName: 'Ирландия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  AU: { countryName: 'Австралия', emergencyNumber: '000', serviceLabel: 'Экстренная' },
  NZ: { countryName: 'Новая Зеландия', emergencyNumber: '111', serviceLabel: 'Экстренная' },

  DE: { countryName: 'Германия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  FR: { countryName: 'Франция', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  IT: { countryName: 'Италия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  ES: { countryName: 'Испания', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  PT: { countryName: 'Португалия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  NL: { countryName: 'Нидерланды', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  BE: { countryName: 'Бельгия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  AT: { countryName: 'Австрия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  CH: { countryName: 'Швейцария', emergencyNumber: '144', serviceLabel: 'Скорая' },
  PL: { countryName: 'Польша', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  CZ: { countryName: 'Чехия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  SK: { countryName: 'Словакия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  HU: { countryName: 'Венгрия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  RO: { countryName: 'Румыния', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  BG: { countryName: 'Болгария', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  GR: { countryName: 'Греция', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  CY: { countryName: 'Кипр', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  SE: { countryName: 'Швеция', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  NO: { countryName: 'Норвегия', emergencyNumber: '113', serviceLabel: 'Скорая' },
  FI: { countryName: 'Финляндия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  DK: { countryName: 'Дания', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  EE: { countryName: 'Эстония', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  LV: { countryName: 'Латвия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  LT: { countryName: 'Литва', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  HR: { countryName: 'Хорватия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  RS: { countryName: 'Сербия', emergencyNumber: '194', serviceLabel: 'Скорая' },
  ME: { countryName: 'Черногория', emergencyNumber: '124', serviceLabel: 'Скорая' },
  SI: { countryName: 'Словения', emergencyNumber: '112', serviceLabel: 'Экстренная' },

  TR: { countryName: 'Турция', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  IL: { countryName: 'Израиль', emergencyNumber: '101', serviceLabel: 'Скорая' },
  AE: { countryName: 'ОАЭ', emergencyNumber: '998', serviceLabel: 'Скорая' },
  SA: { countryName: 'Саудовская Аравия', emergencyNumber: '997', serviceLabel: 'Скорая' },
  EG: { countryName: 'Египет', emergencyNumber: '123', serviceLabel: 'Скорая' },
  TH: { countryName: 'Таиланд', emergencyNumber: '1669', serviceLabel: 'Скорая' },
  VN: { countryName: 'Вьетнам', emergencyNumber: '115', serviceLabel: 'Скорая' },
  ID: { countryName: 'Индонезия', emergencyNumber: '118', serviceLabel: 'Скорая' },
  JP: { countryName: 'Япония', emergencyNumber: '119', serviceLabel: 'Скорая' },
  KR: { countryName: 'Южная Корея', emergencyNumber: '119', serviceLabel: 'Скорая' },
  CN: { countryName: 'Китай', emergencyNumber: '120', serviceLabel: 'Скорая' },
  IN: { countryName: 'Индия', emergencyNumber: '112', serviceLabel: 'Экстренная' },
  SG: { countryName: 'Сингапур', emergencyNumber: '995', serviceLabel: 'Скорая' },
  BR: { countryName: 'Бразилия', emergencyNumber: '192', serviceLabel: 'Скорая' },
  AR: { countryName: 'Аргентина', emergencyNumber: '107', serviceLabel: 'Скорая' },
  ZA: { countryName: 'ЮАР', emergencyNumber: '10177', serviceLabel: 'Скорая' },
};

const CACHE_KEY = 'aptechka_geo_emergency_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function getEmergencyInfoForCountry(
  countryCode?: string | null,
  source: 'ip' | 'fallback' = 'ip',
): EmergencyCountryInfo {
  const code = (countryCode || '').trim().toUpperCase();
  const match = COUNTRY_EMERGENCY_MAP[code];
  if (match) {
    return {
      countryCode: code,
      countryName: match.countryName,
      emergencyNumber: match.emergencyNumber,
      serviceLabel: match.serviceLabel,
      source,
    };
  }
  return {
    countryCode: code || 'INTL',
    countryName: code ? code : 'Международный',
    emergencyNumber: '112',
    serviceLabel: 'Экстренная',
    source: 'fallback',
  };
}

/**
 * Resolves the final emergency info to display:
 * - If the user explicitly typed a custom override in Settings (other than empty),
 *   respect it only if it's customized, OR use IP-detected when empty / auto.
 */
export function resolveActiveEmergencyInfo(
  detected: EmergencyCountryInfo | null,
  manualOverride?: string,
): EmergencyCountryInfo {
  const trimmed = (manualOverride || '').trim();
  if (trimmed) {
    return {
      countryCode: detected?.countryCode || 'CUSTOM',
      countryName: detected?.countryName || 'Вручную',
      emergencyNumber: trimmed,
      serviceLabel: 'Экстренная',
      source: 'manual',
    };
  }
  if (detected) {
    return detected;
  }
  return getEmergencyInfoForCountry('INTL', 'fallback');
}

function readCachedGeo(): EmergencyCountryInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; info: EmergencyCountryInfo };
    if (Date.now() - parsed.savedAt > CACHE_TTL_MS) return null;
    if (!parsed.info?.emergencyNumber) return null;
    return parsed.info;
  } catch {
    return null;
  }
}

function writeCachedGeo(info: EmergencyCountryInfo): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), info }));
  } catch {
    // ignore storage errors
  }
}

function resolveApiUrl(apiBaseUrl: string | undefined, endpoint: string): string {
  const cleanBase = (apiBaseUrl || '').trim().replace(/\/+$/, '');
  return cleanBase ? `${cleanBase}${endpoint}` : endpoint;
}

export async function detectEmergencyByIp(apiBaseUrl?: string): Promise<EmergencyCountryInfo> {
  const cached = readCachedGeo();
  if (cached) return cached;

  // 1. Try our server's /api/geo/emergency endpoint (reads proxy headers or IP lookup)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(resolveApiUrl(apiBaseUrl, '/api/geo/emergency'), {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { countryCode?: string; source?: 'ip' | 'fallback' };
      if (data?.countryCode && data.countryCode !== 'INTL') {
        const info = getEmergencyInfoForCountry(data.countryCode, data.source || 'ip');
        writeCachedGeo(info);
        return info;
      }
    }
  } catch {
    // fall through to client-side GeoIP
  }

  // 2. Fallback direct lightweight client GeoIP lookup (useful inside standalone Capacitor APK)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch('https://ipwho.is/?fields=success,country_code', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { success?: boolean; country_code?: string };
      if (data?.success && data.country_code) {
        const info = getEmergencyInfoForCountry(data.country_code, 'ip');
        writeCachedGeo(info);
        return info;
      }
    }
  } catch {
    // offline fallback
  }

  // 3. Offline timezone heuristic fallback before defaulting to international 112
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/Moscow|Samara|Yekaterinburg|Novosibirsk|Vladivostok|Kaliningrad|Omsk|Krasnoyarsk|Irkutsk/i.test(tz)) {
      return getEmergencyInfoForCountry('RU', 'fallback');
    }
    if (/Almaty|Qyzylorda|Aqtobe|Astana/i.test(tz)) {
      return getEmergencyInfoForCountry('KZ', 'fallback');
    }
    if (/Minsk/i.test(tz)) return getEmergencyInfoForCountry('BY', 'fallback');
    if (/Kyiv|Kiev/i.test(tz)) return getEmergencyInfoForCountry('UA', 'fallback');
    if (/America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix)/i.test(tz)) {
      return getEmergencyInfoForCountry('US', 'fallback');
    }
    if (/Europe\/London/i.test(tz)) return getEmergencyInfoForCountry('GB', 'fallback');
    if (/Europe\/Berlin/i.test(tz)) return getEmergencyInfoForCountry('DE', 'fallback');
  } catch {
    // ignore
  }

  return getEmergencyInfoForCountry('INTL', 'fallback');
}
