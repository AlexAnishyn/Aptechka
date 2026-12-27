import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePharmaBarcode, lookupCatalogByCode } from './barcodeParser';

test('parsePharmaBarcode decodes GS1 DataMatrix (Честный ЗНАК) with GTIN, expiry date, serial, and catalog match', () => {
  const code = '0104607003241120215A9K8X7M12345\u001d1728061510LOT42';
  const parsed = parsePharmaBarcode(code);

  assert.equal(parsed.format, 'datamatrix_gs1');
  assert.equal(parsed.gtin, '04607003241120');
  assert.equal(parsed.ean13, '4607003241120');
  assert.equal(parsed.expiryDate, '2028-06-15');
  assert.equal(parsed.batch, 'LOT42');
  assert.ok(parsed.matchedItem);
  assert.equal(parsed.matchedItem.name, 'Амлодипин');
  assert.equal(parsed.matchedItem.expiry_date, '2028-06-15');
});

test('parsePharmaBarcode decodes parenthesized GS1 DataMatrix with day=00 (end of month)', () => {
  const code = '(01)04605077001347(21)8B3Q9Z4P(17)270200(10)B77';
  const parsed = parsePharmaBarcode(code);

  assert.equal(parsed.format, 'datamatrix_gs1');
  assert.equal(parsed.ean13, '4605077001347');
  assert.equal(parsed.expiryDate, '2027-02-28');
  assert.equal(parsed.batch, 'B77');
  assert.equal(parsed.matchedItem?.name, 'Конкор (Бисопролол)');
});

test('parsePharmaBarcode recognizes standard EAN-13 codes from offline Russian pharma catalog', () => {
  const parsed = parsePharmaBarcode('4602565001100');
  assert.equal(parsed.format, 'ean13');
  assert.equal(parsed.ean13, '4602565001100');
  assert.equal(parsed.matchedItem?.name, 'Нурофен Экспресс');
});

test('parsePharmaBarcode extracts expiry date from unknown GTIN DataMatrix without throwing', () => {
  const parsed = parsePharmaBarcode(']d2010469999999999121SERIAL999\u001d17291231');
  assert.equal(parsed.format, 'datamatrix_gs1');
  assert.equal(parsed.gtin, '04699999999991');
  assert.equal(parsed.expiryDate, '2029-12-31');
  assert.equal(parsed.matchedItem, undefined);
});

test('lookupCatalogByCode supports both 13-digit EAN and 14-digit leading-zero GTIN', () => {
  assert.equal(lookupCatalogByCode('4601808001525')?.name, 'Парацетамол');
  assert.equal(lookupCatalogByCode('04601808001525')?.name, 'Парацетамол');
  assert.equal(lookupCatalogByCode('0000000000000'), undefined);
});
