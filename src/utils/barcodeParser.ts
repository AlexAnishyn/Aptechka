import type { BoxScanItem } from '../types/models';
import { OFFLINE_BARCODE_CATALOG } from '../data/seedData';

export interface ParsedBarcodeInfo {
  raw: string;
  format: 'datamatrix_gs1' | 'ean13' | 'ean8' | 'other';
  gtin?: string;
  ean13?: string;
  expiryDate?: string; // YYYY-MM-DD
  serial?: string;
  batch?: string;
  matchedItem?: BoxScanItem;
}

/**
 * Parses GS1 DataMatrix ("Честный ЗНАК" Russian pharma serialization code)
 * as well as standard EAN-13 / EAN-8 barcodes.
 *
 * GS1 DataMatrix example:
 *   0104607003241120215abc123\u001d1727103110AB12
 *   or human-readable: (01)04607003241120(21)5abc123(17)271031
 */
export function parsePharmaBarcode(rawInput: string): ParsedBarcodeInfo {
  const raw = rawInput.trim();
  if (!raw) {
    return { raw: '', format: 'other' };
  }

  // Strip GS1 symbology prefix like ]d2 or ]C1
  const cleaned = raw.replace(/^\]d2|^\]C1|^\]e0/i, '');

  // Case 1: GS1 DataMatrix with (01) or starting with 01 + 14 digits
  const hasGs1Paren = /\(01\)\d{14}/.test(cleaned);
  const hasGs1Raw = /^01\d{14}/.test(cleaned) && cleaned.length >= 16;

  if (hasGs1Paren || hasGs1Raw) {
    let gtin: string | undefined;
    let expiryDate: string | undefined;
    let serial: string | undefined;
    let batch: string | undefined;

    if (hasGs1Paren) {
      const mGtin = cleaned.match(/\(01\)(\d{14})/);
      if (mGtin) gtin = mGtin[1];
      const mExp = cleaned.match(/\(17\)(\d{6})/);
      if (mExp) expiryDate = gs1YYMMDDToIso(mExp[1]);
      const mSer = cleaned.match(/\(21\)([^(]+)/);
      if (mSer) serial = mSer[1].trim();
      const mLot = cleaned.match(/\(10\)([^(]+)/);
      if (mLot) batch = mLot[1].trim();
    } else {
      gtin = cleaned.slice(2, 16);
      const rest = cleaned.slice(16);
      // Split on ASCII GS (\u001d / 0x1D) or parse sequentially
      const segments = rest.split('\u001d');
      for (const seg of segments) {
        if (!seg) continue;
        if (seg.startsWith('21') && !serial) {
          // Check if 17YYMMDD follows without GS separator (e.g. fixed 13-char Russian pharma serial)
          const embeddedExp = seg.match(/^21(.{6,20}?)17(\d{6})(?:10(.+))?$/);
          if (embeddedExp && isPlausibleYYMMDD(embeddedExp[2])) {
            serial = embeddedExp[1];
            expiryDate = gs1YYMMDDToIso(embeddedExp[2]);
            if (embeddedExp[3]) batch = embeddedExp[3];
          } else {
            serial = seg.slice(2);
          }
        } else if (seg.startsWith('17') && seg.length >= 8 && !expiryDate) {
          const yymmdd = seg.slice(2, 8);
          if (isPlausibleYYMMDD(yymmdd)) {
            expiryDate = gs1YYMMDDToIso(yymmdd);
          }
          const afterExp = seg.slice(8);
          if (afterExp.startsWith('10') && !batch) {
            batch = afterExp.slice(2);
          }
        } else if (seg.startsWith('10') && !batch) {
          batch = seg.slice(2);
        }
      }
    }

    const ean13 = gtin ? (gtin.startsWith('0') ? gtin.slice(1) : gtin) : undefined;
    const matched = lookupCatalogByCode(ean13 || gtin || '');

    return {
      raw,
      format: 'datamatrix_gs1',
      gtin,
      ean13,
      expiryDate,
      serial,
      batch,
      matchedItem: matched
        ? {
            ...matched,
            expiry_date: expiryDate || matched.expiry_date,
          }
        : undefined,
    };
  }

  // Case 2: Standard numeric EAN-13 / EAN-8
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 13) {
    const matched = lookupCatalogByCode(digits);
    return {
      raw,
      format: 'ean13',
      ean13: digits,
      gtin: `0${digits}`,
      matchedItem: matched,
    };
  }
  if (digits.length === 8) {
    const matched = lookupCatalogByCode(digits);
    return {
      raw,
      format: 'ean8',
      ean13: digits,
      matchedItem: matched,
    };
  }

  const fallbackMatch = lookupCatalogByCode(digits || cleaned);
  return {
    raw,
    format: 'other',
    ean13: digits || undefined,
    matchedItem: fallbackMatch,
  };
}

function isPlausibleYYMMDD(yymmdd: string): boolean {
  if (!/^\d{6}$/.test(yymmdd)) return false;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  return yy >= 20 && yy <= 45 && mm >= 1 && mm <= 12 && dd >= 0 && dd <= 31;
}

function gs1YYMMDDToIso(yymmdd: string): string | undefined {
  if (!isPlausibleYYMMDD(yymmdd)) return undefined;
  const year = 2000 + Number(yymmdd.slice(0, 2));
  const month = Number(yymmdd.slice(2, 4));
  let day = Number(yymmdd.slice(4, 6));
  // GS1 allows DD = 00 meaning last day of month
  if (day === 0) {
    day = new Date(year, month, 0).getDate();
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function lookupCatalogByCode(code: string): BoxScanItem | undefined {
  if (!code) return undefined;
  const normalized = code.replace(/\D/g, '');
  if (OFFLINE_BARCODE_CATALOG[normalized]) {
    return OFFLINE_BARCODE_CATALOG[normalized];
  }
  if (normalized.length === 14 && normalized.startsWith('0')) {
    return OFFLINE_BARCODE_CATALOG[normalized.slice(1)];
  }
  return undefined;
}
