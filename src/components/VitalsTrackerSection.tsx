import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  CheckCircle2,
  Droplets,
  Heart,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Upload,
  Watch,
  X,
} from 'lucide-react';
import type { HealthDiaryEntry } from '../types/models';
import {
  aggregateVitalsByPeriod,
  buildLineSeriesCoords,
  extractVitalValues,
  parseSpokenVitals,
  type VitalsPeriod,
} from '../utils/vitalsChart';
import {
  connectAndReadSmartBand,
  isWebBluetoothSupported,
  parseVitalsImportFile,
} from '../utils/bluetoothVitals';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

interface VitalsTrackerSectionProps {
  entries: HealthDiaryEntry[];
  seniorMode: boolean;
  apiBaseUrl?: string;
  onAddEntry: (entry: Omit<HealthDiaryEntry, 'id' | 'member_id'>) => void;
}

const PERIOD_OPTIONS: Array<{ id: VitalsPeriod; label: string }> = [
  { id: 'day', label: 'По дням' },
  { id: 'week', label: 'По неделям' },
  { id: 'month', label: 'По месяцам' },
  { id: 'year', label: 'По годам' },
];

export const VitalsTrackerSection: React.FC<VitalsTrackerSectionProps> = ({
  entries,
  seniorMode,
  apiBaseUrl,
  onAddEntry,
}) => {
  const [period, setPeriod] = useState<VitalsPeriod>('day');
  const [metricView, setMetricView] = useState<'bp_pulse' | 'spo2'>('bp_pulse');

  const [sysInput, setSysInput] = useState('');
  const [diaInput, setDiaInput] = useState('');
  const [pulseInput, setPulseInput] = useState('');
  const [spo2Input, setSpo2Input] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [listening, setListening] = useState(false);
  const stopVoiceRef = useRef<(() => void) | null>(null);
  const [bleConnecting, setBleConnecting] = useState(false);
  const [showBandPanel, setShowBandPanel] = useState(false);
  const [bandHint, setBandHint] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const bleSupported = isWebBluetoothSupported();
  const voiceSupported = isSpeechRecognitionSupported();

  // Compute latest metrics across history
  const latestMetrics = useMemo(() => {
    const sorted = [...entries].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at));
    let latestBp: { sys: number; dia: number; at: string } | null = null;
    let latestPulse: { value: number; at: string } | null = null;
    let latestSpo2: { value: number; at: string } | null = null;

    for (const e of sorted) {
      const vals = extractVitalValues(e);
      if (!latestBp && vals.systolic && vals.diastolic) {
        latestBp = { sys: vals.systolic, dia: vals.diastolic, at: e.recorded_at };
      }
      if (!latestPulse && vals.pulse) {
        latestPulse = { value: vals.pulse, at: e.recorded_at };
      }
      if (!latestSpo2 && vals.spo2) {
        latestSpo2 = { value: vals.spo2, at: e.recorded_at };
      }
      if (latestBp && latestPulse && latestSpo2) break;
    }
    return { latestBp, latestPulse, latestSpo2 };
  }, [entries]);

  const buckets = useMemo(() => aggregateVitalsByPeriod(entries, period), [entries, period]);

  const chartWidth = 520;
  const chartHeight = 200;
  const padLeft = 38;
  const padRight = 38;
  const padTop = 18;
  const padBottom = 30;

  const { minVal, maxVal, yTicks } = useMemo(() => {
    if (metricView === 'spo2') {
      return { minVal: 86, maxVal: 100, yTicks: [100, 96, 92, 88] };
    }
    const vals: number[] = [];
    for (const b of buckets) {
      if (b.systolic) vals.push(b.systolic);
      if (b.diastolic) vals.push(b.diastolic);
      if (b.pulse) vals.push(b.pulse);
    }
    const lo = vals.length > 0 ? Math.max(40, Math.floor((Math.min(...vals) - 10) / 10) * 10) : 50;
    const hi = vals.length > 0 ? Math.min(220, Math.ceil((Math.max(...vals) + 12) / 10) * 10) : 160;
    const span = Math.max(40, hi - lo);
    const step = Math.round(span / 3);
    return {
      minVal: lo,
      maxVal: lo + step * 3,
      yTicks: [lo + step * 3, lo + step * 2, lo + step, lo],
    };
  }, [buckets, metricView]);

  const sysCoords = useMemo(
    () =>
      buildLineSeriesCoords(buckets, (b) => b.systolic, {
        width: chartWidth,
        height: chartHeight,
        padLeft,
        padRight,
        padTop,
        padBottom,
        minVal,
        maxVal,
      }),
    [buckets, minVal, maxVal],
  );

  const diaCoords = useMemo(
    () =>
      buildLineSeriesCoords(buckets, (b) => b.diastolic, {
        width: chartWidth,
        height: chartHeight,
        padLeft,
        padRight,
        padTop,
        padBottom,
        minVal,
        maxVal,
      }),
    [buckets, minVal, maxVal],
  );

  const pulseCoords = useMemo(
    () =>
      buildLineSeriesCoords(buckets, (b) => b.pulse, {
        width: chartWidth,
        height: chartHeight,
        padLeft,
        padRight,
        padTop,
        padBottom,
        minVal,
        maxVal,
      }),
    [buckets, minVal, maxVal],
  );

  const spo2Coords = useMemo(
    () =>
      buildLineSeriesCoords(buckets, (b) => b.spo2, {
        width: chartWidth,
        height: chartHeight,
        padLeft,
        padRight,
        padTop,
        padBottom,
        minVal,
        maxVal,
      }),
    [buckets, minVal, maxVal],
  );

  const handleSaveManual = (e: React.FormEvent) => {
    e.preventDefault();
    const sys = sysInput.trim() ? Number(sysInput) : undefined;
    const dia = diaInput.trim() ? Number(diaInput) : undefined;
    const pulse = pulseInput.trim() ? Number(pulseInput) : undefined;
    const spo2 = spo2Input.trim() ? Number(spo2Input) : undefined;

    const hasBp = Number.isFinite(sys) && Number.isFinite(dia) && (sys || 0) >= 60 && (dia || 0) >= 35;
    const hasPulse = Number.isFinite(pulse) && (pulse || 0) >= 35 && (pulse || 0) <= 220;
    const hasSpo2 = Number.isFinite(spo2) && (spo2 || 0) >= 60 && (spo2 || 0) <= 100;

    if (!hasBp && !hasPulse && !hasSpo2) {
      setFeedback({ kind: 'err', text: 'Введите хотя бы один показатель: давление, пульс или кислород SpO₂.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (hasBp || hasPulse) {
      onAddEntry({
        type: 'bp',
        value_primary: hasBp ? Math.round(sys!) : 0,
        value_secondary: hasBp ? Math.round(dia!) : undefined,
        pulse: hasPulse ? Math.round(pulse!) : undefined,
        spo2: hasSpo2 ? Math.round(spo2!) : undefined,
        note: noteInput.trim() || 'Замер показателей',
        recorded_at: nowIso,
      });
    } else if (hasSpo2) {
      onAddEntry({
        type: 'spo2',
        value_primary: Math.round(spo2!),
        spo2: Math.round(spo2!),
        note: noteInput.trim() || 'Замер кислорода SpO₂',
        recorded_at: nowIso,
      });
    }

    setSysInput('');
    setDiaInput('');
    setPulseInput('');
    setSpo2Input('');
    setNoteInput('');
    setFeedback({ kind: 'ok', text: 'Показатели сохранены и сразу отражены на графике.' });
  };

  const handleVoiceVitals = () => {
    if (listening) {
      stopVoiceRef.current?.();
      stopVoiceRef.current = null;
      setListening(false);
      return;
    }
    setFeedback(null);
    setListening(true);
    stopVoiceRef.current = startRussianVoiceInput(
      (spoken) => {
        const parsed = parseSpokenVitals(spoken);
        if (parsed.systolic) setSysInput(String(parsed.systolic));
        if (parsed.diastolic) setDiaInput(String(parsed.diastolic));
        if (parsed.pulse) setPulseInput(String(parsed.pulse));
        if (parsed.spo2) setSpo2Input(String(parsed.spo2));

        if (parsed.systolic || parsed.pulse || parsed.spo2) {
          setFeedback({
            kind: 'ok',
            text: `Распознано: «${spoken}». Проверьте цифры и нажмите «Сохранить».`,
          });
        } else {
          setFeedback({
            kind: 'err',
            text: `Услышано: «${spoken}». Скажите, например: «давление 125 на 80, пульс 70, кислород 98».`,
          });
        }
      },
      () => {
        setListening(false);
        stopVoiceRef.current = null;
      },
      {
        apiBaseUrl,
        onError: (msg) => setFeedback({ kind: 'err', text: msg }),
      },
    );
  };

  const handleConnectSmartBand = async (acceptAll = false) => {
    setBleConnecting(true);
    setFeedback(null);
    setBandHint(null);
    const res = await connectAndReadSmartBand({ acceptAll });
    setBleConnecting(false);

    if (!res.ok) {
      if (res.code === 'cancelled') {
        setFeedback({ kind: 'err', text: res.error });
        return;
      }
      setShowBandPanel(true);
      setBandHint(res.error);
      return;
    }

    const r = res.reading;
    if (r.systolic && r.diastolic) {
      onAddEntry({
        type: 'bp',
        value_primary: r.systolic,
        value_secondary: r.diastolic,
        pulse: r.pulse,
        spo2: r.spo2,
        note: `Браслет: ${r.deviceName}`,
        recorded_at: r.measuredAt,
      });
    } else if (r.spo2) {
      onAddEntry({
        type: 'spo2',
        value_primary: r.spo2,
        pulse: r.pulse,
        spo2: r.spo2,
        note: `Браслет: ${r.deviceName}`,
        recorded_at: r.measuredAt,
      });
    } else if (r.pulse) {
      onAddEntry({
        type: 'bp',
        value_primary: 0,
        pulse: r.pulse,
        note: `Браслет: ${r.deviceName}`,
        recorded_at: r.measuredAt,
      });
    }

    const parts: string[] = [];
    if (r.systolic && r.diastolic) parts.push(`давление ${r.systolic}/${r.diastolic}`);
    if (r.pulse) parts.push(`пульс ${r.pulse} уд/мин`);
    if (r.spo2) parts.push(`кислород ${r.spo2}%`);
    setShowBandPanel(false);
    setBandHint(null);
    setFeedback({
      kind: 'ok',
      text: `Получено с «${r.deviceName}»: ${parts.join(', ')}.`,
    });
  };

  const handleImportTrackerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const readings = parseVitalsImportFile(text, file.name);
      if (readings.length === 0) {
        setBandHint(
          'В файле не найдено распознаваемых замеров давления, пульса или кислорода. Поддерживаются CSV и JSON выгрузки из часов/браслетов.',
        );
        return;
      }

      for (const r of readings) {
        if (r.systolic && r.diastolic) {
          onAddEntry({
            type: 'bp',
            value_primary: r.systolic,
            value_secondary: r.diastolic,
            pulse: r.pulse,
            spo2: r.spo2,
            note: `Импорт: ${r.deviceName}`,
            recorded_at: r.measuredAt,
          });
        } else if (r.spo2) {
          onAddEntry({
            type: 'spo2',
            value_primary: r.spo2,
            pulse: r.pulse,
            spo2: r.spo2,
            note: `Импорт: ${r.deviceName}`,
            recorded_at: r.measuredAt,
          });
        } else if (r.pulse) {
          onAddEntry({
            type: 'bp',
            value_primary: 0,
            pulse: r.pulse,
            note: `Импорт: ${r.deviceName}`,
            recorded_at: r.measuredAt,
          });
        }
      }

      setShowBandPanel(false);
      setBandHint(null);
      setFeedback({
        kind: 'ok',
        text: `Импортировано замеров из «${file.name}»: ${readings.length}. График обновлён.`,
      });
    } catch {
      setBandHint('Не удалось прочитать выбранный файл.');
    }
  };

  const toPolyline = (coords: Array<{ x: number; y: number }>) =>
    coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <section className="glass-panel rounded-3xl p-4 sm:p-5 space-y-4 min-w-0 max-w-full overflow-hidden">
      {/* Header + BLE button */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Activity size={20} className="text-rose-500 shrink-0" />
            Давление, пульс и кислород (SpO₂)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Вводите показатели вручную, голосом или получайте с любого Bluetooth-браслета
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleConnectSmartBand(false)}
          disabled={bleConnecting}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-sky-600 text-white text-xs sm:text-sm font-bold shadow-sm hover:bg-sky-700 disabled:opacity-60 cursor-pointer transition-colors shrink-0"
        >
          {bleConnecting ? <Loader2 size={15} className="animate-spin" /> : <Bluetooth size={15} />}
          {bleConnecting ? 'Поиск браслета...' : 'Подключить браслет'}
        </button>
      </div>

      {/* Inline Smart Band / Watch Connection & File Import Panel */}
      {showBandPanel && (
        <div className="rounded-2xl bg-sky-50/90 border border-sky-200 p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <Watch size={18} className="text-sky-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900">
                  Подключение смарт-браслета и часов
                </p>
                {bandHint && (
                  <p className="text-xs font-medium text-slate-700 mt-1 leading-relaxed">
                    {bandHint}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowBandPanel(false)}
              aria-label="Скрыть панель подключения браслета"
              className="w-8 h-8 rounded-lg bg-white/80 hover:bg-white text-slate-600 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {bleSupported && (
              <button
                type="button"
                onClick={() => handleConnectSmartBand(true)}
                disabled={bleConnecting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                <Bluetooth size={14} />
                <span>Искать все Bluetooth-устройства</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-sky-300 text-sky-900 text-xs font-bold cursor-pointer"
            >
              <Upload size={14} />
              <span>Загрузить файл из часов (CSV / JSON)</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,.txt"
              onChange={handleImportTrackerFile}
              className="hidden"
            />
          </div>
          <p className="text-[11px] text-slate-600">
            Поддерживаются Bluetooth-тонометры, пульсоксиметры и фитнес-браслеты (Mi Band, Amazfit, Huawei, Omron, Beurer), а также импорт выгрузки замеров в CSV или JSON.
          </p>
        </div>
      )}

      {/* Latest Metric Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
        <div className="rounded-2xl bg-gradient-to-br from-rose-50 to-orange-50/70 border border-rose-200/80 p-3 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700">
            <Activity size={13} className="shrink-0" />
            <span className="truncate">Давление</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 mt-1 tabular-nums truncate">
            {latestMetrics.latestBp ? `${latestMetrics.latestBp.sys}/${latestMetrics.latestBp.dia}` : '—/—'}
          </p>
          <p className="text-[10px] text-slate-500 truncate">мм рт. ст.</p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-yellow-50/70 border border-amber-200/80 p-3 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-800">
            <Heart size={13} className="shrink-0" />
            <span className="truncate">Пульс</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 mt-1 tabular-nums truncate">
            {latestMetrics.latestPulse ? latestMetrics.latestPulse.value : '—'}
          </p>
          <p className="text-[10px] text-slate-500 truncate">уд / мин</p>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-sky-50 to-cyan-50/70 border border-sky-200/80 p-3 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-800">
            <Droplets size={13} className="shrink-0" />
            <span className="truncate">Кислород</span>
          </div>
          <p className="text-lg sm:text-xl font-black text-slate-900 mt-1 tabular-nums truncate">
            {latestMetrics.latestSpo2 ? `${latestMetrics.latestSpo2.value}%` : '—%'}
          </p>
          <p className="text-[10px] text-slate-500 truncate">SpO₂ норма ≥95%</p>
        </div>
      </div>

      {/* Multi-period SVG Line Chart */}
      <div className="rounded-2xl bg-white/95 border border-slate-200/80 p-3 sm:p-4 space-y-3 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Metric toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
            <button
              type="button"
              onClick={() => setMetricView('bp_pulse')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                metricView === 'bp_pulse'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Давление и пульс
            </button>
            <button
              type="button"
              onClick={() => setMetricView('spo2')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                metricView === 'spo2'
                  ? 'bg-white text-sky-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Кислород SpO₂
            </button>
          </div>

          {/* Period switcher */}
          <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold text-center cursor-pointer transition-colors truncate ${
                  period === opt.id
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label.replace('По ', '')}
              </button>
            ))}
          </div>
        </div>

        {/* SVG Line Chart */}
        {buckets.length === 0 ||
        (metricView === 'bp_pulse' && sysCoords.length === 0 && pulseCoords.length === 0) ||
        (metricView === 'spo2' && spo2Coords.length === 0) ? (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 py-8 px-4 text-center">
            <p className="text-sm font-semibold text-slate-600">
              Пока нет измерений для графика за выбранный период
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Добавьте первый замер ниже или подключите смарт-браслет
            </p>
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Линейный график показателей здоровья"
            >
              {/* Horizontal grid lines & Y axis labels */}
              {yTicks.map((tick) => {
                const y =
                  padTop +
                  (chartHeight - padTop - padBottom) -
                  ((tick - minVal) / Math.max(1, maxVal - minVal)) *
                    (chartHeight - padTop - padBottom);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartWidth - padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#64748B"
                      fontWeight="600"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* X axis bucket labels */}
              {buckets.map((b, idx) => {
                const x =
                  buckets.length <= 1
                    ? padLeft + (chartWidth - padLeft - padRight) / 2
                    : padLeft + (idx / (buckets.length - 1)) * (chartWidth - padLeft - padRight);
                return (
                  <text
                    key={b.key}
                    x={x}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#64748B"
                    fontWeight="600"
                  >
                    {b.label}
                  </text>
                );
              })}

              {metricView === 'bp_pulse' ? (
                <>
                  {/* Systolic line */}
                  {sysCoords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#E11D48"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={toPolyline(sysCoords)}
                    />
                  )}
                  {/* Diastolic line */}
                  {diaCoords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#FB923C"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={toPolyline(diaCoords)}
                    />
                  )}
                  {/* Pulse line */}
                  {pulseCoords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#0D9488"
                      strokeWidth="2.5"
                      strokeDasharray="5 3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={toPolyline(pulseCoords)}
                    />
                  )}

                  {/* Data points */}
                  {sysCoords.map((pt, i) => (
                    <g key={`sys-${i}`}>
                      <circle cx={pt.x} cy={pt.y} r="4.5" fill="#E11D48" stroke="#FFFFFF" strokeWidth="1.5" />
                      <text x={pt.x} y={pt.y - 8} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#BE123C">
                        {pt.value}
                      </text>
                    </g>
                  ))}
                  {diaCoords.map((pt, i) => (
                    <g key={`dia-${i}`}>
                      <circle cx={pt.x} cy={pt.y} r="4" fill="#FB923C" stroke="#FFFFFF" strokeWidth="1.5" />
                    </g>
                  ))}
                  {pulseCoords.map((pt, i) => (
                    <g key={`pul-${i}`}>
                      <circle cx={pt.x} cy={pt.y} r="4" fill="#0D9488" stroke="#FFFFFF" strokeWidth="1.5" />
                    </g>
                  ))}
                </>
              ) : (
                <>
                  {spo2Coords.length >= 2 && (
                    <polyline
                      fill="none"
                      stroke="#0284C7"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={toPolyline(spo2Coords)}
                    />
                  )}
                  {spo2Coords.map((pt, i) => (
                    <g key={`spo2-${i}`}>
                      <circle cx={pt.x} cy={pt.y} r="4.5" fill="#0284C7" stroke="#FFFFFF" strokeWidth="1.5" />
                      <text x={pt.x} y={pt.y - 8} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0369A1">
                        {pt.value}%
                      </text>
                    </g>
                  ))}
                </>
              )}
            </svg>

            {/* Chart legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-[11px] font-bold text-slate-600">
              {metricView === 'bp_pulse' ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1 rounded-full bg-rose-600 inline-block" /> Верхнее (систол.)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1 rounded-full bg-orange-400 inline-block" /> Нижнее (диастол.)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-1 rounded-full bg-teal-600 inline-block" /> Пульс
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1 rounded-full bg-sky-600 inline-block" /> Кислород в крови (SpO₂, %)
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Quick Add Measurement Form + Voice */}
      <form onSubmit={handleSaveManual} className="rounded-2xl bg-slate-50/90 border border-slate-200 p-3.5 space-y-3 min-w-0">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs sm:text-sm font-extrabold text-slate-800">
            Новый замер показателей
          </span>
          {voiceSupported && (
            <button
              type="button"
              onClick={handleVoiceVitals}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                listening
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-white border border-slate-300 text-slate-700 hover:border-teal-500'
              }`}
            >
              {listening ? <MicOff size={14} /> : <Mic size={14} />}
              {listening ? 'Слушаю...' : 'Продиктовать'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
          <label className="block min-w-0">
            <span className="block text-[11px] font-bold text-slate-600 mb-1">Верхнее</span>
            <input
              type="number"
              inputMode="numeric"
              min={60}
              max={250}
              value={sysInput}
              onChange={(e) => setSysInput(e.target.value)}
              placeholder="120"
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] font-bold text-slate-600 mb-1">Нижнее</span>
            <input
              type="number"
              inputMode="numeric"
              min={35}
              max={160}
              value={diaInput}
              onChange={(e) => setDiaInput(e.target.value)}
              placeholder="80"
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] font-bold text-slate-600 mb-1">Пульс</span>
            <input
              type="number"
              inputMode="numeric"
              min={35}
              max={220}
              value={pulseInput}
              onChange={(e) => setPulseInput(e.target.value)}
              placeholder="72"
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] font-bold text-slate-600 mb-1">SpO₂ (%)</span>
            <input
              type="number"
              inputMode="numeric"
              min={60}
              max={100}
              value={spo2Input}
              onChange={(e) => setSpo2Input(e.target.value)}
              placeholder="98"
              className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-teal-600 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 min-w-0">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Комментарий (например: утром после сна)"
            className="flex-1 min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          <button
            type="submit"
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 text-white font-bold hover:bg-teal-800 cursor-pointer shrink-0 ${
              seniorMode ? 'text-base' : 'text-sm'
            }`}
          >
            <Plus size={16} />
            Сохранить замер
          </button>
        </div>



        {feedback && (
          <div
            className={`rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
              feedback.kind === 'ok'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {feedback.kind === 'ok' && <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />}
            <span>{feedback.text}</span>
          </div>
        )}
      </form>
    </section>
  );
};
