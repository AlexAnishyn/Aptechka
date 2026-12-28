import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMessengerLinks,
  getPreferredMessengerUrl,
  normalizePhoneDigits,
} from './messengerLinks';

test('normalizePhoneDigits normalizes Russian 8-prefix and formatted phones', () => {
  assert.equal(normalizePhoneDigits('+7 (916) 555-24-18'), '79165552418');
  assert.equal(normalizePhoneDigits('8 (916) 555-24-18'), '79165552418');
  assert.equal(normalizePhoneDigits('+49 170 123-4567'), '491701234567');
  assert.equal(normalizePhoneDigits('123'), '');
  assert.equal(normalizePhoneDigits(''), '');
});

test('buildMessengerLinks builds valid Telegram, WhatsApp, and Viber URLs from phone', () => {
  const links = buildMessengerLinks('+7 (916) 555-24-18', 'Сводка Aptechka');
  assert.equal(links.isValid, true);
  assert.equal(links.formattedIntl, '+79165552418');
  assert.ok(links.telegramUrl.startsWith('https://t.me/+79165552418'));
  assert.ok(links.whatsappUrl.startsWith('https://wa.me/79165552418?text='));
  assert.equal(links.viberUrl, 'viber://chat?number=%2B79165552418');
});

test('getPreferredMessengerUrl respects selected messenger and handles invalid numbers', () => {
  assert.ok(getPreferredMessengerUrl('+79165552418', 'telegram', 'Hi').includes('t.me/+79165552418'));
  assert.ok(getPreferredMessengerUrl('+79165552418', 'whatsapp', 'Hi').includes('wa.me/79165552418'));
  assert.ok(getPreferredMessengerUrl('+79165552418', 'viber').startsWith('viber://chat?number=%2B79165552418'));
  assert.equal(getPreferredMessengerUrl('invalid', 'whatsapp'), '');
});
