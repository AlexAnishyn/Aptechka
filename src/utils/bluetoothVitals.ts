/**
 * Real Web Bluetooth Low Energy (BLE) GATT integration for universal smart bands,
 * fitness trackers, heart-rate monitors, blood pressure cuffs, and pulse oximeters
 * that expose standard Bluetooth SIG Health Services:
 * - Heart Rate Service (0x180D) -> Heart Rate Measurement (0x2A37)
 * - Blood Pressure Service (0x1810) -> Blood Pressure Measurement (0x2A35)
 * - Pulse Oximeter Service (0x1822) -> PLX Spot-Check (0x2A5E) / Continuous (0x2A5F)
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
  | { ok: false; error: string; code: 'unsupported' | 'cancelled' | 'no_data' | 'error' };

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
 * Bit 0 of flags byte: 0 = UINT8 HR at offset 1, 1 = UINT16 LE HR at offset 1.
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
 * Returns systolic, diastolic (in mmHg), and optional pulse rate if present.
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

  // Convert kPa to mmHg if cuff reports kPa
  if (isKpa) {
    sys = sys * 7.50062;
    dia = dia * 7.50062;
  }

  let offset = 7; // flags (1) + sys (2) + dia (2) + MAP (2)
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
 * Byte 0: flags, Bytes 1-2: SpO2 SFLOAT, Bytes 3-4: Pulse Rate SFLOAT.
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
    typeof (navigator as unknown as { bluetooth?: { requestDevice?: unknown } }).bluetooth?.requestDevice === 'function'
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
export async function connectAndReadSmartBand(): Promise<SmartBandConnectionResult> {
  if (!isWebBluetoothSupported()) {
    return {
      ok: false,
      code: 'unsupported',
      error:
        'Прямое подключение Bluetooth-браслета поддерживается в Chrome, Edge и Android Chrome по защищённому соединению. Введите показатели вручную или голосом.',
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
    const device = await bt.requestDevice({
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
    });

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

    // 1. Heart Rate Service (0x180D)
    try {
      const hrSvc = await server.getPrimaryService(GATT_HEART_RATE_SERVICE);
      const hrChar = await hrSvc.getCharacteristic(GATT_HEART_RATE_MEASUREMENT);
      const dv = await readSingleNotification(hrChar, 5500);
      if (dv) {
        const bpm = parseHeartRateMeasurement(dv);
        if (bpm !== null) reading.pulse = bpm;
      }
    } catch {
      // Service not present on this band
    }

    // 2. Blood Pressure Service (0x1810)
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
      // Service not present on this device
    }

    // 3. Pulse Oximeter Service (0x1822)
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
      // Service not present on this device
    }

    if (
      reading.pulse === undefined &&
      reading.systolic === undefined &&
      reading.spo2 === undefined
    ) {
      return {
        ok: false,
        code: 'no_data',
        error: `Браслет «${reading.deviceName}» подключился, но не передал измерение за отведённое время. Включите измерение пульса или SpO₂ на браслете и повторите.`,
      };
    }

    return { ok: true, reading };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'NotFoundError' || msg.toLowerCase().includes('cancel')) {
      return {
        ok: false,
        code: 'cancelled',
        error: 'Поиск устройства отменён.',
      };
    }
    return {
      ok: false,
      code: 'error',
      error: 'Не удалось подключиться к браслету. Убедитесь, что Bluetooth включён и браслет рядом.',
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
