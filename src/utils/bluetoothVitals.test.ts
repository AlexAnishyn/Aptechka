import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeIeee11073Sfloat,
  parseBloodPressureMeasurement,
  parseHeartRateMeasurement,
  parsePulseOximeterMeasurement,
  parseVitalsImportFile,
} from './bluetoothVitals';

test('decodeIeee11073Sfloat decodes positive, negative exponent, and NaN values', () => {
  // 120 * 10^0 => exponent=0, mantissa=120 => 0x0078
  assert.equal(decodeIeee11073Sfloat(0x0078), 120);
  // 98.5 => 985 * 10^-1 => exponent=0xF (-1), mantissa=985 (0x3D9) => 0xF3D9
  assert.ok(Math.abs(decodeIeee11073Sfloat(0xf3d9) - 98.5) < 0.001);
  // NaN sentinel 0x07FF
  assert.ok(Number.isNaN(decodeIeee11073Sfloat(0x07ff)));
});

test('parseHeartRateMeasurement parses both UINT8 and UINT16 LE payloads', () => {
  const buf8 = new ArrayBuffer(2);
  const view8 = new DataView(buf8);
  view8.setUint8(0, 0x00); // UINT8 flag
  view8.setUint8(1, 74);
  assert.equal(parseHeartRateMeasurement(view8), 74);

  const buf16 = new ArrayBuffer(3);
  const view16 = new DataView(buf16);
  view16.setUint8(0, 0x01); // UINT16 flag
  view16.setUint16(1, 108, true);
  assert.equal(parseHeartRateMeasurement(view16), 108);
});

test('parseBloodPressureMeasurement parses mmHg with pulse and converts kPa to mmHg', () => {
  // mmHg + pulse flag (0x04): sys=124, dia=80, map=95, pulse=72
  const buf = new ArrayBuffer(9);
  const view = new DataView(buf);
  view.setUint8(0, 0x04);
  view.setUint16(1, 124, true);
  view.setUint16(3, 80, true);
  view.setUint16(5, 95, true);
  view.setUint16(7, 72, true);
  const parsed = parseBloodPressureMeasurement(view);
  assert.deepEqual(parsed, { systolic: 124, diastolic: 80, pulse: 72 });

  // kPa flag (0x01): sys=16.0 kPa (~120 mmHg), dia=10.6 kPa (~80 mmHg)
  const bufKpa = new ArrayBuffer(7);
  const viewKpa = new DataView(bufKpa);
  viewKpa.setUint8(0, 0x01);
  viewKpa.setUint16(1, 0xf0a0, true); // 160 * 10^-1 = 16.0
  viewKpa.setUint16(3, 0xf06a, true); // 106 * 10^-1 = 10.6
  viewKpa.setUint16(5, 0xf07d, true);
  const parsedKpa = parseBloodPressureMeasurement(viewKpa);
  assert.ok(parsedKpa);
  assert.equal(parsedKpa.systolic, 120);
  assert.equal(parsedKpa.diastolic, 80);
});

test('parsePulseOximeterMeasurement parses SpO2 and pulse rate', () => {
  const buf = new ArrayBuffer(5);
  const view = new DataView(buf);
  view.setUint8(0, 0x00);
  view.setUint16(1, 98, true); // SpO2 98%
  view.setUint16(3, 69, true); // PR 69 bpm
  const parsed = parsePulseOximeterMeasurement(view);
  assert.deepEqual(parsed, { spo2: 98, pulse: 69 });
});

test('parseVitalsImportFile imports CSV and JSON readings from smartwatches/bands', () => {
  const csv = [
    'date,systolic,diastolic,pulse,spo2',
    '2026-12-28T08:15:00Z,126,82,71,98',
    '2026-12-29T09:00:00Z,120,78,68,99',
  ].join('\n');
  const csvRows = parseVitalsImportFile(csv, 'mi-band.csv');
  assert.equal(csvRows.length, 2);
  assert.equal(csvRows[0].systolic, 126);
  assert.equal(csvRows[0].diastolic, 82);
  assert.equal(csvRows[0].pulse, 71);
  assert.equal(csvRows[0].spo2, 98);

  const json = JSON.stringify([
    { sys: 132, dia: 85, hr: 76, oxygen: 97, timestamp: '2026-12-29T10:00:00Z' },
  ]);
  const jsonRows = parseVitalsImportFile(json, 'watch.json');
  assert.equal(jsonRows.length, 1);
  assert.equal(jsonRows[0].systolic, 132);
  assert.equal(jsonRows[0].diastolic, 85);
  assert.equal(jsonRows[0].pulse, 76);
  assert.equal(jsonRows[0].spo2, 97);
});
