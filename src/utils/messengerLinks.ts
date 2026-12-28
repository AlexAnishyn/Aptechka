import type { PreferredMessenger } from '../types/models';

export interface MessengerContactLinks {
  isValid: boolean;
  normalizedDigits: string;
  formattedIntl: string;
  telegramUrl: string;
  whatsappUrl: string;
  viberUrl: string;
}

/**
 * Extracts and normalizes international phone digits for messenger deep links.
 * Converts 11-digit Russian/KZ numbers starting with `8` into `7...` automatically.
 */
export function normalizePhoneDigits(rawPhone?: string): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.length === 11 && digits.startsWith('8')) {
    return `7${digits.slice(1)}`;
  }
  return digits;
}

export function buildMessengerLinks(
  rawPhone?: string,
  messageText?: string,
): MessengerContactLinks {
  const digits = normalizePhoneDigits(rawPhone);
  if (!digits) {
    return {
      isValid: false,
      normalizedDigits: '',
      formattedIntl: '',
      telegramUrl: '',
      whatsappUrl: '',
      viberUrl: '',
    };
  }

  const formattedIntl = `+${digits}`;
  const encodedMsg = messageText ? encodeURIComponent(messageText) : '';

  const telegramUrl = encodedMsg
    ? `https://t.me/+${digits}?text=${encodedMsg}`
    : `https://t.me/+${digits}`;
  const whatsappUrl = encodedMsg
    ? `https://wa.me/${digits}?text=${encodedMsg}`
    : `https://wa.me/${digits}`;
  const viberUrl = `viber://chat?number=%2B${digits}`;

  return {
    isValid: true,
    normalizedDigits: digits,
    formattedIntl,
    telegramUrl,
    whatsappUrl,
    viberUrl,
  };
}

export function getPreferredMessengerUrl(
  rawPhone: string | undefined,
  preferred: PreferredMessenger = 'whatsapp',
  messageText?: string,
): string {
  const links = buildMessengerLinks(rawPhone, messageText);
  if (!links.isValid) return '';
  if (preferred === 'telegram') return links.telegramUrl;
  if (preferred === 'viber') return links.viberUrl;
  return links.whatsappUrl;
}
