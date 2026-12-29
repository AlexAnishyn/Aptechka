import type { HealthDiaryEntry } from '../types/models';

export type VitalsPeriod = 'day' | 'week' | 'month' | 'year';

export interface VitalsBucketPoint {
  key: string;
  label: string;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  spo2?: number;
  count: number;
}

export interface ChartCoordinate {
  x: number;
  y: number;
  value: number;
  label: string;
}

const MONTH_SHORT_RU = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const WEEKDAY_SHORT_RU = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export function extractVitalValues(entry: HealthDiaryEntry): {
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  spo2?: number;
} {
  let systolic: number | undefined;
  let diastolic: number | undefined;
  let pulse: number | undefined = typeof entry.pulse === 'number' && entry.pulse > 0 ? entry.pulse : undefined;
  let spo2: number | undefined = typeof entry.spo2 === 'number' && entry.spo2 > 0 ? entry.spo2 : undefined;

  if (entry.type === 'bp') {
    if (entry.value_primary >= 50 && entry.value_primary <= 260) {
      systolic = Math.round(entry.value_primary);
    }
    if (entry.value_secondary && entry.value_secondary >= 30 && entry.value_secondary <= 180) {
      diastolic = Math.round(entry.value_secondary);
    }
  } else if (entry.type === 'spo2') {
    if (entry.value_primary >= 50 && entry.value_primary <= 100) {
      spo2 = Math.round(entry.value_primary);
    }
  }

  return { systolic, diastolic, pulse, spo2 };
}

function getIsoWeekKey(d: Date): { key: string; label: string } {
  const copy = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((copy.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return {
    key: `${copy.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    label: `Нед ${weekNo}`,
  };
}

function getBucketInfo(d: Date, period: VitalsPeriod): { key: string; label: string; sortKey: number } {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');

  if (period === 'day') {
    const key = `${yyyy}-${mm}-${dd}`;
    const label = `${dd}.${mm} (${WEEKDAY_SHORT_RU[d.getDay()]})`;
    return { key, label, sortKey: new Date(yyyy, d.getMonth(), d.getDate()).getTime() };
  }
  if (period === 'week') {
    const { key, label } = getIsoWeekKey(d);
    const mondayOffset = (d.getDay() + 6) % 7;
    const monday = new Date(yyyy, d.getMonth(), d.getDate() - mondayOffset);
    return { key, label, sortKey: monday.getTime() };
  }
  if (period === 'month') {
    const key = `${yyyy}-${mm}`;
    const label = `${MONTH_SHORT_RU[d.getMonth()]} ${String(yyyy).slice(2)}`;
    return { key, label, sortKey: new Date(yyyy, d.getMonth(), 1).getTime() };
  }
  const key = `${yyyy}`;
  return { key, label: `${yyyy}`, sortKey: new Date(yyyy, 0, 1).getTime() };
}

/**
 * Aggregates HealthDiaryEntry vitals into chronological buckets for Day, Week, Month, or Year charts.
 */
export function aggregateVitalsByPeriod(
  entries: HealthDiaryEntry[],
  period: VitalsPeriod,
  now = new Date(),
): VitalsBucketPoint[] {
  const cutoffMs = (() => {
    const t = now.getTime();
    if (period === 'day') return t - 14 * 86400000; // last 14 days
    if (period === 'week') return t - 84 * 86400000; // last 12 weeks
    if (period === 'month') return t - 365 * 86400000; // last 12 months
    return t - 5 * 365 * 86400000; // last 5 years
  })();

  interface Accumulator {
    key: string;
    label: string;
    sortKey: number;
    sysSum: number;
    sysCnt: number;
    diaSum: number;
    diaCnt: number;
    pulseSum: number;
    pulseCnt: number;
    spo2Sum: number;
    spo2Cnt: number;
    count: number;
  }

  const buckets = new Map<string, Accumulator>();

  const validEntries = entries
    .map((e) => ({ entry: e, dt: new Date(e.recorded_at) }))
    .filter(({ entry, dt }) => !Number.isNaN(dt.getTime()) && (entry.type === 'bp' || entry.type === 'spo2'));

  // If all entries are older than cutoff (e.g. demo history), still include them so charts never go blank
  const filtered = validEntries.filter(({ dt }) => dt.getTime() >= cutoffMs);
  const source = filtered.length > 0 ? filtered : validEntries;

  for (const { entry, dt } of source) {
    const vals = extractVitalValues(entry);
    if (
      vals.systolic === undefined &&
      vals.diastolic === undefined &&
      vals.pulse === undefined &&
      vals.spo2 === undefined
    ) {
      continue;
    }
    const info = getBucketInfo(dt, period);
    let acc = buckets.get(info.key);
    if (!acc) {
      acc = {
        key: info.key,
        label: info.label,
        sortKey: info.sortKey,
        sysSum: 0,
        sysCnt: 0,
        diaSum: 0,
        diaCnt: 0,
        pulseSum: 0,
        pulseCnt: 0,
        spo2Sum: 0,
        spo2Cnt: 0,
        count: 0,
      };
      buckets.set(info.key, acc);
    }
    acc.count += 1;
    if (vals.systolic !== undefined) {
      acc.sysSum += vals.systolic;
      acc.sysCnt += 1;
    }
    if (vals.diastolic !== undefined) {
      acc.diaSum += vals.diastolic;
      acc.diaCnt += 1;
    }
    if (vals.pulse !== undefined) {
      acc.pulseSum += vals.pulse;
      acc.pulseCnt += 1;
    }
    if (vals.spo2 !== undefined) {
      acc.spo2Sum += vals.spo2;
      acc.spo2Cnt += 1;
    }
  }

  const maxPoints = period === 'day' ? 10 : period === 'week' ? 10 : period === 'month' ? 12 : 6;

  return Array.from(buckets.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .slice(-maxPoints)
    .map((acc) => ({
      key: acc.key,
      label: acc.label,
      systolic: acc.sysCnt > 0 ? Math.round(acc.sysSum / acc.sysCnt) : undefined,
      diastolic: acc.diaCnt > 0 ? Math.round(acc.diaSum / acc.diaCnt) : undefined,
      pulse: acc.pulseCnt > 0 ? Math.round(acc.pulseSum / acc.pulseCnt) : undefined,
      spo2: acc.spo2Cnt > 0 ? Math.round(acc.spo2Sum / acc.spo2Cnt) : undefined,
      count: acc.count,
    }));
}

/**
 * Computes normalized SVG polyline coordinates for a given series.
 */
export function buildLineSeriesCoords(
  buckets: VitalsBucketPoint[],
  selector: (b: VitalsBucketPoint) => number | undefined,
  opts: {
    width: number;
    height: number;
    padLeft: number;
    padRight: number;
    padTop: number;
    padBottom: number;
    minVal: number;
    maxVal: number;
  },
): ChartCoordinate[] {
  const { width, height, padLeft, padRight, padTop, padBottom, minVal, maxVal } = opts;
  const usableW = Math.max(1, width - padLeft - padRight);
  const usableH = Math.max(1, height - padTop - padBottom);
  const span = Math.max(1, maxVal - minVal);
  const total = buckets.length;

  const coords: ChartCoordinate[] = [];
  buckets.forEach((b, idx) => {
    const val = selector(b);
    if (val === undefined || !Number.isFinite(val)) return;
    const x = total <= 1 ? padLeft + usableW / 2 : padLeft + (idx / (total - 1)) * usableW;
    const clamped = Math.min(maxVal, Math.max(minVal, val));
    const y = padTop + usableH - ((clamped - minVal) / span) * usableH;
    coords.push({
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      value: val,
      label: b.label,
    });
  });

  return coords;
}

/**
 * Parses spoken Russian vitals phrases such as:
 * "давление 128 на 82 пульс 72 кислород 98"
 */
export function parseSpokenVitals(raw: string): {
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  spo2?: number;
} {
  const lower = raw.toLowerCase();
  let systolic: number | undefined;
  let diastolic: number | undefined;
  let pulse: number | undefined;
  let spo2: number | undefined;

  const bpMatch = lower.match(/(\d{2,3})\s*(?:\/|на|и|-)\s*(\d{2,3})/);
  if (bpMatch) {
    const s = Number(bpMatch[1]);
    const d = Number(bpMatch[2]);
    if (s >= 70 && s <= 250 && d >= 40 && d <= 160) {
      systolic = s;
      diastolic = d;
    }
  }

  const pulseMatch = lower.match(/(?:пульс|чсс|сердцебиение)\s*(?:—|:)?\s*(\d{2,3})/);
  if (pulseMatch) {
    const p = Number(pulseMatch[1]);
    if (p >= 35 && p <= 220) pulse = p;
  }

  const spo2Match = lower.match(/(?:кислород|сатураци\w*|spo2|сп\s*о\s*2)\s*(?:—|:)?\s*(\d{2,3})/);
  if (spo2Match) {
    const o = Number(spo2Match[1]);
    if (o >= 60 && o <= 100) spo2 = o;
  }

  return { systolic, diastolic, pulse, spo2 };
}
