/**
 * Normalizes a phone string into a safe tel: URI for one-tap dialing.
 */
export function cleanTelHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return `tel:${cleaned || '103'}`;
}
