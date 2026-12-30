/**
 * Real Web Bluetooth Low Energy (BLE) GATT integration for universal smart bands,
 * fitness trackers, heart-rate monitors, blood pressure cuffs, and pulse oximeters
 * that expose standard Bluetooth SIG Health Services:
 * - Heart Rate Service (0x180D) -> Heart Rate Measurement (0x2A37)
 * - Blood Pressure Service (0x1810) -> Blood Pressure Measurement (0x2A35)
 * - Pulse Oximeter Service (0x1822) -> PLX Spot-Check (0x2A5E) / Continuous (0x2A5F)
 *
 * Also supports real CSV/JSON file import from fitness tracker apps
 * (Mi Fitness, Zepp Life, Apple Health, Google Fit, Garmin) when browser/iframe
 * blocks Web Bluetooth.
 */

export interface SmartBandVitalsReading {
  deviceName: string;
  pulse?: number;
  systolic?: number;
  diastolic?: number;
  spo2?: number;
  measuredAt: string;
}

export type SmartBandConnectionResult =
  | { ok: true; reading: SmartBandVitalsReading }
  | {
      ok: false;
      error: string;
      code: 'unsupported' | 'blocked_by_policy' | 'cancelled' | 'no_data' | 'error';
    };

export const GATT_HEART_RATE_SERVICE = 0x180d;
export const GATT_HEART_RATE_MEASUREMENT = 0x2a37;
export const GATT_BLOOD_PRESSURE_SERVICE = 0x1810;
export const GATT_BLOOD_PRESSURE_MEASUREMENT = 0x2a35;
export const GATT_PULSE_OXIMETER_SERVICE = 0x1822;
export const GATT_PLX_SPOT_CHECK = 0x2a5e;
export const GATT_PLX_CONTINUOUS = 0x2a5f;

/**
 * Decodes IEEE-11073 16-bit SFLOAT used in Bluetooth SIG Blood Pressure & Pulse Oximeter specs.
 */
export function decodeIeee11073Sfloat(raw: number): number {
  let mantissa = raw & 0x0fff;
  let exponent = (raw >> 12) & 0x0f;
  if (mantissa >= 0x0800) mantissa -= 0x1000;
  if (exponent >= 0x08) exponent -= 0x10;
  if (mantissa === 0x07ff || mantissa === 0x0800 || mantissa === 0x07fe || mantissa === -0x07fe) {
    return NaN;
  }
  return mantissa * Math.pow(10, exponent);
}

/**
 * Parses standard Bluetooth SIG Heart Rate Measurement characteristic (0x2A37).
 */
export function parseHeartRateMeasurement(data: DataView): number | null {
  if (data.byteLength < 2) return null;
  const flags = data.getUint8(0);
  const isUint16 = (flags & 0x01) !== 0;
  const bpm = isUint16
    ? data.byteLength >= 3
      ? data.getUint16(1, true)
      : NaN
    : data.getUint8(1);
  if (!Number.isFinite(bpm) || bpm < 25 || bpm > 240) return null;
  return Math.round(bpm);
}

/**
 * Parses standard Bluetooth SIG Blood Pressure Measurement characteristic (0x2A35).
 */
export function parseBloodPressureMeasurement(data: DataView): {
  systolic: number;
  diastolic: number;
  pulse?: number;
} | null {
  if (data.byteLength < 7) return null;
  const flags = data.getUint8(0);
  const isKpa = (flags & 0x01) !== 0;
  const hasTimestamp = (flags & 0x02) !== 0;
  const hasPulseRate = (flags & 0x04) !== 0;

  let sys = decodeIeee11073Sfloat(data.getUint16(1, true));
  let dia = decodeIeee11073Sfloat(data.getUint16(3, true));
  if (!Number.isFinite(sys) || !Number.isFinite(dia)) return null;

  if (isKpa) {
    sys = sys * 7.50062;
    dia = dia * 7.50062;
  }

  let offset = 7;
  if (hasTimestamp) offset += 7;
  let pulse: number | undefined;
  if (hasPulseRate && data.byteLength >= offset + 2) {
    const rawPulse = decodeIeee11073Sfloat(data.getUint16(offset, true));
    if (Number.isFinite(rawPulse) && rawPulse >= 25 && rawPulse <= 240) {
      pulse = Math.round(rawPulse);
    }
  }

  const roundedSys = Math.round(sys);
  const roundedDia = Math.round(dia);
  if (roundedSys < 50 || roundedSys > 260 || roundedDia < 30 || roundedDia > 180) return null;

  return {
    systolic: roundedSys,
    diastolic: roundedDia,
    pulse,
  };
}

/**
 * Parses standard Bluetooth SIG Pulse Oximeter Measurement (0x2A5E / 0x2A5F).
 */
export function parsePulseOximeterMeasurement(data: DataView): {
  spo2: number;
  pulse?: number;
} | null {
  if (data.byteLength < 5) return null;
  const spo2 = decodeIeee11073Sfloat(data.getUint16(1, true));
  const pr = decodeIeee11073Sfloat(data.getUint16(3, true));
  if (!Number.isFinite(spo2) || spo2 < 50 || spo2 > 100) return null;
  return {
    spo2: Math.round(spo2),
    pulse: Number.isFinite(pr) && pr >= 25 && pr <= 240 ? Math.round(pr) : undefined,
  };
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof (navigator as unknown as { bluetooth?: { requestDevice?: unknown } }).bluetooth
      ?.requestDevice === 'function'
  );
}

interface BluetoothCharacteristicLike {
  startNotifications: () => Promise<BluetoothCharacteristicLike>;
  stopNotifications: () => Promise<BluetoothCharacteristicLike>;
  addEventListener: (type: string, listener: (ev: Event) => void) => void;
  removeEventListener: (type: string, listener: (ev: Event) => void) => void;
  value?: DataView;
}

interface BluetoothServiceLike {
  getCharacteristic: (uuid: number) => Promise<BluetoothCharacteristicLike>;
}

interface BluetoothGattServerLike {
  connected: boolean;
  connect: () => Promise<BluetoothGattServerLike>;
  disconnect: () => void;
  getPrimaryService: (uuid: number) => Promise<BluetoothServiceLike>;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: BluetoothGattServerLike;
}

async function readSingleNotification(
  char: BluetoothCharacteristicLike,
  timeoutMs = 7000,
): Promise<DataView | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val: DataView | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      char.removeEventListener('characteristicvaluechanged', onChange);
      char.stopNotifications().catch(() => {});
      resolve(val);
    };
    const onChange = (ev: Event) => {
      const target = ev.target as unknown as { value?: DataView } | null;
      done(target?.value || char.value || null);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    char.addEventListener('characteristicvaluechanged', onChange);
    char.startNotifications().catch(() => done(null));
  });
}

/**
 * Connects to any real Bluetooth Low Energy smart band, heart-rate sensor, blood pressure
 * monitor, or pulse oximeter supporting standard Bluetooth SIG GATT profiles.
 */
export async function connectAndReadSmartBand(options?: {
  acceptAll?: boolean;
}): Promise<SmartBandConnectionResult> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      code: 'unsupported',
      error:
        'Прямое Bluetooth-подключение работает в Chrome / Edge и Android-приложении. Здесь вы можете загрузить файл замеров с браслета (CSV/JSON) или ввести данные голосом.',
    };
  }

  const bt = (
    navigator as unknown as {
      bluetooth: {
        requestDevice: (opts: Record<string, unknown>) => Promise<BluetoothDeviceLike>;
      };
    }
  ).bluetooth;

  let server: BluetoothGattServerLike | null = null;
  try {
    const requestOpts: Record<string, unknown> = options?.acceptAll
      ? {
          acceptAllDevices: true,
          optionalServices: [
            GATT_HEART_RATE_SERVICE,
            GATT_BLOOD_PRESSURE_SERVICE,
            GATT_PULSE_OXIMETER_SERVICE,
          ],
        }
      : {
          filters: [
            { services: [GATT_HEART_RATE_SERVICE] },
            { services: [GATT_BLOOD_PRESSURE_SERVICE] },
            { services: [GATT_PULSE_OXIMETER_SERVICE] },
          ],
          optionalServices: [
            GATT_HEART_RATE_SERVICE,
            GATT_BLOOD_PRESSURE_SERVICE,
            GATT_PULSE_OXIMETER_SERVICE,
          ],
        };

    const device = await bt.requestDevice(requestOpts);

    if (!device.gatt) {
      return {
        ok: false,
        code: 'error',
        error: 'Устройство не поддерживает передачу данных GATT.',
      };
    }

    server = await device.gatt.connect();
    const reading: SmartBandVitalsReading = {
      deviceName: device.name || 'Смарт-браслет',
      measuredAt: new Date().toISOString(),
    };

    try {
      const hrSvc = await server.getPrimaryService(GATT_HEART_RATE_SERVICE);
      const hrChar = await hrSvc.getCharacteristic(GATT_HEART_RATE_MEASUREMENT);
      const dv = await readSingleNotification(hrChar, 5500);
      if (dv) {
        const bpm = parseHeartRateMeasurement(dv);
        if (bpm !== null) reading.pulse = bpm;
      }
    } catch {
      // Service not present
    }

    try {
      const bpSvc = await server.getPrimaryService(GATT_BLOOD_PRESSURE_SERVICE);
      const bpChar = await bpSvc.getCharacteristic(GATT_BLOOD_PRESSURE_MEASUREMENT);
      const dv = await readSingleNotification(bpChar, 6000);
      if (dv) {
        const bp = parseBloodPressureMeasurement(dv);
        if (bp) {
          reading.systolic = bp.systolic;
          reading.diastolic = bp.diastolic;
          if (bp.pulse && !reading.pulse) reading.pulse = bp.pulse;
        }
      }
    } catch {
      // Service not present
    }

    try {
      const plxSvc = await server.getPrimaryService(GATT_PULSE_OXIMETER_SERVICE);
      const plxChar = await plxSvc
        .getCharacteristic(GATT_PLX_CONTINUOUS)
        .catch(() => plxSvc.getCharacteristic(GATT_PLX_SPOT_CHECK));
      const dv = await readSingleNotification(plxChar, 5500);
      if (dv) {
        const plx = parsePulseOximeterMeasurement(dv);
        if (plx) {
          reading.spo2 = plx.spo2;
          if (plx.pulse && !reading.pulse) reading.pulse = plx.pulse;
        }
      }
    } catch {
      // Service not present
    }

    if (
      reading.pulse === undefined &&
      reading.systolic === undefined &&
      reading.spo2 === undefined
    ) {
      return {
        ok: false,
        code: 'no_data',
        error: `Браслет «${reading.deviceName}» подключился, но не передал измерение. Включите измерение пульса или SpO₂ на браслете и повторите.`,
      };
    }

    return { ok: true, reading };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = (err instanceof Error ? err.message : '').toLowerCase();
    if (
      name === 'SecurityError' ||
      msg.includes('permissions policy') ||
      msg.includes('disallowed') ||
      msg.includes('globally disabled')
    ) {
      return {
        ok: false,
        code: 'blocked_by_policy',
        error:
          'Доступ к Bluetooth ограничен встроенным окном браузера. Откройте приложение напрямую в Chrome / Android APK или загрузите файл замеров с браслета (CSV / JSON).',
      };
    }
    if (name === 'NotFoundError' || msg.includes('cancel')) {
      return {
        ok: false,
        code: 'cancelled',
        error: 'Поиск устройства отменён.',
      };
    }
    return {
      ok: false,
      code: 'error',
      error:
        'Не удалось подключиться к браслету. Убедитесь, что Bluetooth включён, либо загрузите файл замеров (CSV / JSON) из приложения ваших часов.',
    };
  } finally {
    if (server?.connected) {
      try {
        server.disconnect();
      } catch {
        // ignore
      }
    }
  }
}

function clampNum(v: unknown, min: number, max: number): number | undefined {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.').trim());
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return Math.round(n);
}

function parseDateIso(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return new Date().toISOString();
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return new Date().toISOString();
}

/**
 * Pure parser for real exported vitals files (JSON or CSV) from smartwatches / fitness trackers
 * (Mi Fitness, Zepp Life, Apple Health, Google Fit, Garmin, Omron, Aptechka).
 */
export function parseVitalsImportFile(
  rawText: string,
  sourceName = 'Файл часов/браслета',
): SmartBandVitalsReading[] {
  const text = (rawText || '').trim();
  if (!text) return [];

  // 1. JSON array or object with readings/records/data
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      const rows: unknown[] = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? (
              (parsed as Record<string, unknown>).readings ||
              (parsed as Record<string, unknown>).records ||
              (parsed as Record<string, unknown>).data ||
              [parsed]
            ) as unknown[]
          : [];

      const out: SmartBandVitalsReading[] = [];
      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        const systolic = clampNum(r.systolic ?? r.sys ?? r.sbp ?? r.upper, 60, 260);
        const diastolic = clampNum(r.diastolic ?? r.dia ?? r.dbp ?? r.lower, 35, 170);
        const pulse = clampNum(r.pulse ?? r.hr ?? r.heartRate ?? r.heart_rate ?? r.bpm, 30, 230);
        const spo2 = clampNum(r.spo2 ?? r.SpO2 ?? r.oxygen ?? r.saturation, 60, 100);
        if (systolic === undefined && pulse === undefined && spo2 === undefined) continue;
        out.push({
          deviceName: String(r.deviceName ?? r.device ?? sourceName),
          systolic,
          diastolic: systolic !== undefined ? diastolic ?? 80 : undefined,
          pulse,
          spo2,
          measuredAt: parseDateIso(r.measuredAt ?? r.date ?? r.time ?? r.timestamp ?? r.recorded_at),
        });
      }
      return out.slice(0, 60);
    } catch {
      return [];
    }
  }

  // 2. CSV (comma or semicolon separated)
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));

  const findCol = (re: RegExp) => headers.findIndex((h) => re.test(h));
  const colDate = findCol(/date|time|дата|время|timestamp/);
  const colSys = findCol(/sys|sbp|верх|систол/);
  const colDia = findCol(/dia|dbp|нижн|диастол/);
  const colBp = findCol(/^(bp|blood.?pressure|давление)$/);
  const colPulse = findCol(/pulse|hr|heart|bpm|пульс|чсс/);
  const colSpo2 = findCol(/spo2|oxygen|sat|кислород/);

  const out: SmartBandVitalsReading[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    let systolic = colSys >= 0 ? clampNum(cells[colSys], 60, 260) : undefined;
    let diastolic = colDia >= 0 ? clampNum(cells[colDia], 35, 170) : undefined;

    if (systolic === undefined && colBp >= 0 && cells[colBp]) {
      const m = cells[colBp].match(/(\d{2,3})\s*[/\\-]\s*(\d{2,3})/);
      if (m) {
        systolic = clampNum(m[1], 60, 260);
        diastolic = clampNum(m[2], 35, 170);
      }
    }

    const pulse = colPulse >= 0 ? clampNum(cells[colPulse], 30, 230) : undefined;
    const spo2 = colSpo2 >= 0 ? clampNum(cells[colSpo2], 60, 100) : undefined;

    if (systolic === undefined && pulse === undefined && spo2 === undefined) continue;
    out.push({
      deviceName: sourceName,
      systolic,
      diastolic: systolic !== undefined ? diastolic ?? 80 : undefined,
      pulse,
      spo2,
      measuredAt: colDate >= 0 ? parseDateIso(cells[colDate]) : new Date().toISOString(),
    });
  }
  return out.slice(0, 60);
}
