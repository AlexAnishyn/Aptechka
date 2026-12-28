import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  QrCode,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { BoxScanItem, Medication, PillFormType, RemedyCategory } from '../types/models';
import { PillBuilder } from './PillBuilder';
import {
  MED_UNIT_SUGGESTIONS,
  NATURAL_REMEDY_PRESETS,
  NATURAL_UNIT_SUGGESTIONS,
  type NaturalRemedyPreset,
} from '../data/naturalRemedies';
import {
  DEMO_DATAMATRIX_SAMPLES,
  DEMO_MED_BOX_IMAGE,
} from '../data/seedData';
import { compressPhotoDataUrl } from '../data/localDb';
import { scanMedicineBox } from '../services/aiClient';
import { parsePharmaBarcode } from '../utils/barcodeParser';
import {
  measureVideoFrame,
  selectTopSharpFrames,
  type ScoredFrame,
} from '../utils/imageProcessing';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

type AddMode = 'barcode' | 'photo' | 'video' | 'manual';

interface AddMedicationModalProps {
  demoMode: boolean;
  apiBaseUrl?: string;
  onClose: () => void;
  onSave: (med: Omit<Medication, 'id' | 'created_at'>) => void;
}

export const AddMedicationModal: React.FC<AddMedicationModalProps> = ({
  demoMode,
  apiBaseUrl,
  onClose,
  onSave,
}) => {
  const [mode, setMode] = useState<AddMode>('manual');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeMessage, setBarcodeMessage] = useState<string | null>(null);
  const [cameraScanning, setCameraScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const barcodeVideoRef = useRef<HTMLVideoElement | null>(null);
  const barcodeStreamRef = useRef<MediaStream | null>(null);
  const barcodeLoopRef = useRef<number | null>(null);

  const [photos, setPhotos] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // 4-5 sec rotational video scanning state
  const [videoRecording, setVideoRecording] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [selectedFrames, setSelectedFrames] = useState<Array<ScoredFrame<string>>>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Form fields (shared / prefilled from scan)
  const [category, setCategory] = useState<RemedyCategory>('medication');
  const [name, setName] = useState('');
  const [inn, setInn] = useState('');
  const [dosage, setDosage] = useState('');
  const [formType, setFormType] = useState<PillFormType>('tablet_round');
  const [colorPrimary, setColorPrimary] = useState('#FFFFFF');
  const [colorSecondary, setColorSecondary] = useState('#F0A85B');
  const [hasScoreLine, setHasScoreLine] = useState(true);
  const [quantityTotal, setQuantityTotal] = useState(20);
  const [unit, setUnit] = useState('табл.');
  const [expiryDate, setExpiryDate] = useState('2027-12-31');
  const [indications, setIndications] = useState('');
  const [preparationNote, setPreparationNote] = useState('');
  const [photoPath, setPhotoPath] = useState<string | undefined>(undefined);
  const [guidePurpose, setGuidePurpose] = useState('');
  const [guideFood, setGuideFood] = useState('');
  const [guideAvoid, setGuideAvoid] = useState('');
  const [guideDoctor, setGuideDoctor] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [listeningField, setListeningField] = useState<'name' | 'indications' | null>(null);

  const applyNaturalPreset = (preset: NaturalRemedyPreset) => {
    setCategory('natural_remedy');
    setName(preset.name);
    setInn(preset.inn);
    setDosage(preset.dosage);
    setFormType(preset.form_type);
    setColorPrimary(preset.color_primary);
    setHasScoreLine(false);
    setQuantityTotal(preset.quantity_total);
    setUnit(preset.unit);
    setIndications(preset.indications);
    setPreparationNote(preset.preparation_note);
    setGuidePurpose(preset.simple_guide.purpose);
    setGuideFood(preset.simple_guide.with_food);
    setGuideAvoid(preset.simple_guide.avoid);
    setGuideDoctor(preset.simple_guide.see_doctor);
    setFormError(null);
  };

  const speechOk = isSpeechRecognitionSupported();

  const stopBarcodeCamera = () => {
    if (barcodeLoopRef.current !== null) {
      window.clearInterval(barcodeLoopRef.current);
      barcodeLoopRef.current = null;
    }
    barcodeStreamRef.current?.getTracks().forEach((t) => t.stop());
    barcodeStreamRef.current = null;
    setCameraScanning(false);
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      stopBarcodeCamera();
    };
  }, []);

  useEffect(() => {
    if (mode !== 'barcode') {
      stopBarcodeCamera();
    }
  }, [mode]);

  const handleVoiceDictate = (field: 'name' | 'indications') => {
    if (listeningField) return;
    setListeningField(field);
    const stop = startRussianVoiceInput(
      (transcript) => {
        if (field === 'name') {
          setName(transcript);
        } else {
          setIndications(transcript);
        }
      },
      () => setListeningField(null),
      { apiBaseUrl },
    );
    if (!stop) setListeningField(null);
  };

  const applyScannedItem = (item: BoxScanItem, capturedPhoto?: string) => {
    setName(item.name || '');
    setInn(item.inn || '');
    setDosage(item.dosage || '');
    setFormType(item.form_type || 'tablet_round');
    setColorPrimary(item.suggested_color || '#FFFFFF');
    setQuantityTotal(item.quantity_in_pack || 20);
    setUnit(item.unit || 'табл.');
    setExpiryDate(item.expiry_date || '2027-12-31');
    setIndications(item.indications || '');
    setGuidePurpose(item.simple_guide?.purpose || '');
    setGuideFood(item.simple_guide?.with_food || '');
    setGuideAvoid(item.simple_guide?.avoid || '');
    setGuideDoctor(item.simple_guide?.see_doctor || '');
    if (capturedPhoto) setPhotoPath(capturedPhoto);
    setMode('manual');
  };

  const handleBarcodeLookup = (codeRaw?: string) => {
    const code = (codeRaw ?? barcodeInput).trim();
    if (!code) {
      setBarcodeMessage('Введите штрих-код, код «Честный ЗНАК» или наведите камеру.');
      return;
    }
    const parsed = parsePharmaBarcode(code);
    if (parsed.matchedItem) {
      const dmNote =
        parsed.format === 'datamatrix_gs1' && parsed.expiryDate
          ? ` (DataMatrix: срок годности до ${parsed.expiryDate} заполнен автоматически!)`
          : '';
      setBarcodeMessage(
        `Найдено: ${parsed.matchedItem.name} (${parsed.matchedItem.dosage})${dmNote}`,
      );
      setBarcodeInput(parsed.ean13 || code);
      applyScannedItem(parsed.matchedItem);
      return;
    }
    if (parsed.format === 'datamatrix_gs1' && parsed.expiryDate) {
      setExpiryDate(parsed.expiryDate);
      setBarcodeInput(parsed.ean13 || code);
      setBarcodeMessage(
        `Код «Честный ЗНАК» распознан: срок годности ${parsed.expiryDate} подставлен! Укажите название препарата вручную или сделайте фото коробки.`,
      );
      setMode('manual');
      return;
    }
    setBarcodeMessage(
      'Код не найден в локальном справочнике. Сделайте фото коробки (вкладка «Фото коробки») — ИИ распознает препарат за пару секунд.',
    );
  };

  const handleStartBarcodeCamera = async () => {
    setCameraError(null);
    setBarcodeMessage(null);
    if (cameraScanning) {
      stopBarcodeCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Камера недоступна в этом браузере. Используйте фото коробки или введите цифры вручную.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      barcodeStreamRef.current = stream;
      setCameraScanning(true);

      // Attach stream on next tick once video element mounts
      window.setTimeout(async () => {
        const video = barcodeVideoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
            };
          }
        ).BarcodeDetector;

        if (!DetectorCtor) {
          setCameraError(
            'Живое чтение DataMatrix поддерживается в Chrome / Android WebView. Вы можете нажать «Снять фото коробки» ниже — ИИ прочтёт упаковку.',
          );
          return;
        }

        const detector = new DetectorCtor({
          formats: ['data_matrix', 'ean_13', 'ean_8', 'qr_code', 'code_128'],
        });

        barcodeLoopRef.current = window.setInterval(async () => {
          if (!barcodeVideoRef.current || barcodeVideoRef.current.readyState < 2) return;
          try {
            const hits = await detector.detect(barcodeVideoRef.current);
            if (hits.length > 0 && hits[0].rawValue) {
              const value = hits[0].rawValue;
              stopBarcodeCamera();
              setBarcodeInput(value);
              handleBarcodeLookup(value);
            }
          } catch {
            // keep scanning
          }
        }, 350);
      }, 80);
    } catch {
      setCameraError('Нет доступа к камере. Разрешите камеру или введите код вручную.');
      stopBarcodeCamera();
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files)
      .slice(0, 2)
      .forEach((file) => {
        const reader = new FileReader();
        reader.onload = async () => {
          if (typeof reader.result === 'string') {
            const compressed = await compressPhotoDataUrl(reader.result, 1000, 0.72);
            setPhotos((prev) => [...prev, compressed].slice(0, 2));
          }
        };
        reader.readAsDataURL(file);
      });
  };

  const handleRunBoxScan = async (imagesToSend: string[], isDemoSample = false) => {
    setScanning(true);
    setScanError(null);
    try {
      const { items } = await scanMedicineBox(imagesToSend, demoMode || isDemoSample, apiBaseUrl);
      if (items.length === 0) {
        setScanError('Не удалось распознать препарат. Попробуйте сделать снимок чётче при хорошем свете.');
      } else {
        const compressedPreview = await compressPhotoDataUrl(imagesToSend[0], 720, 0.7);
        applyScannedItem(items[0], compressedPreview);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Ошибка распознавания');
    } finally {
      setScanning(false);
    }
  };

  const handleStartRotationVideo = async () => {
    setScanError(null);
    setSelectedFrames([]);
    setVideoRecording(true);
    setVideoProgress(0);

    let useRealCamera = false;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          useRealCamera = true;
        }
      }
    } catch {
      useRealCamera = false;
    }

    const collected: Array<ScoredFrame<string>> = [];
    const totalSteps = 15;
    for (let step = 1; step <= totalSteps; step++) {
      await new Promise((r) => setTimeout(r, 240));
      setVideoProgress(Math.round((step / totalSteps) * 100));

      if (useRealCamera && videoRef.current) {
        const measured = measureVideoFrame(videoRef.current);
        if (measured) {
          collected.push({
            id: `frame-${step}`,
            data: measured.dataUrl,
            sharpness: measured.sharpness,
            timestampMs: step * 300,
          });
        }
      } else {
        const syntheticSharpness = [180, 420, 890, 310, 220, 740, 960, 510, 190, 620, 910, 480, 290, 810, 350][step - 1] || 400;
        collected.push({
          id: `frame-${step}`,
          data: DEMO_MED_BOX_IMAGE,
          sharpness: syntheticSharpness,
          timestampMs: step * 300,
        });
      }
    }

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setVideoRecording(false);

    const bestFrames = selectTopSharpFrames(collected, 4);
    setSelectedFrames(bestFrames);
  };

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const isNatural = category === 'natural_remedy';
    if (!name.trim()) {
      setFormError(isNatural ? 'Укажите название средства (например, Семена льна или Чеснок).' : 'Укажите название препарата.');
      return;
    }
    const resolvedUnit = unit.trim() || (isNatural ? 'ст. л.' : 'табл.');
    const resolvedDosage = dosage.trim() || (isNatural ? `1 ${resolvedUnit}` : '');
    if (!resolvedDosage) {
      setFormError('Укажите дозировку (например, 5 мг или 500 мг).');
      return;
    }
    setFormError(null);
    onSave({
      name: name.trim(),
      inn: inn.trim() || name.trim(),
      dosage: resolvedDosage,
      form_type: formType,
      color_primary: colorPrimary,
      color_secondary: formType === 'capsule' ? colorSecondary : undefined,
      has_score_line: hasScoreLine,
      quantity_current: Math.max(0, Number(quantityTotal) || 0),
      quantity_total: Math.max(1, Number(quantityTotal) || 1),
      unit: resolvedUnit,
      expiry_date: expiryDate || '2027-12-31',
      barcode: barcodeInput.trim() || undefined,
      photo_path: photoPath,
      category,
      preparation_note: preparationNote.trim() || undefined,
      indications: indications.trim() || (isNatural ? 'Народное / натуральное средство' : 'По назначению врача'),
      simple_guide: {
        purpose:
          guidePurpose.trim() ||
          (isNatural
            ? `Народное средство «${name.trim()}» (${resolvedDosage}).`
            : `Препарат ${name.trim()} (${resolvedDosage}). Уточните показания в инструкции.`),
        with_food:
          guideFood.trim() ||
          preparationNote.trim() ||
          'Запивайте достаточным количеством чистой воды.',
        avoid:
          guideAvoid.trim() ||
          (isNatural
            ? 'Учитывайте совместимость с постоянными лекарствами и возможную аллергию.'
            : 'Не совмещайте с алкоголем и не превышайте назначенную врачом дозу.'),
        see_doctor: guideDoctor.trim() || 'При появлении сыпи, головокружения или ухудшении самочувствия.',
      },
    });
  };

  const modes: Array<{ id: AddMode; label: string; icon: React.ReactNode }> = [
    { id: 'barcode', label: 'Штрих-код', icon: <QrCode className="w-4 h-4" /> },
    { id: 'photo', label: 'Фото коробки', icon: <Camera className="w-4 h-4" /> },
    { id: 'video', label: 'Видео 4 сек', icon: <Video className="w-4 h-4" /> },
    { id: 'manual', label: 'Вручную', icon: <Edit3 className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-med-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="add-med-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
              Добавить лекарство в аптечку
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">Выберите удобный способ добавления</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно добавления"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--text-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Mode Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="tablist">
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(m.id)}
                className={`min-h-[46px] px-3 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-btn-text)]'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode 1: Camera Barcode & GS1 DataMatrix («Честный ЗНАК») */}
        {mode === 'barcode' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Сканер штрих-кода и «Честный ЗНАК» (DataMatrix)
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Наведите камеру на квадратный код «Честный ЗНАК» или обычный штрих-код на пачке — название и срок годности заполнятся автоматически.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleStartBarcodeCamera}
                className={`min-h-[46px] px-4 rounded-xl font-semibold text-sm inline-flex items-center gap-2 transition-colors ${
                  cameraScanning
                    ? 'bg-[var(--danger)] text-white'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)]'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>{cameraScanning ? 'Остановить камеру' : 'Сканировать камерой'}</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('photo')}
                className="min-h-[46px] px-4 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-soft)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2"
              >
                <Upload className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Или сфотографировать пачку</span>
              </button>
            </div>

            {cameraScanning && (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video border-2 border-[var(--accent)]">
                <video
                  ref={barcodeVideoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-44 h-44 rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                </div>
                <p className="absolute bottom-2 inset-x-0 text-center text-xs font-semibold text-white">
                  Поместите штрих-код или DataMatrix в рамку
                </p>
              </div>
            )}

            {cameraError && (
              <p className="text-xs sm:text-sm font-medium text-[var(--warn-text)]">{cameraError}</p>
            )}

            <div className="flex gap-2">
              <label htmlFor="barcode-field" className="sr-only">
                Штрих-код или строка GS1 DataMatrix
              </label>
              <input
                id="barcode-field"
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="EAN-13 или код DataMatrix (01)..."
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] font-mono-num text-sm text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={() => handleBarcodeLookup()}
                className="min-h-[48px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold whitespace-nowrap"
              >
                Найти
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Быстрая проверка (включая коды «Честный ЗНАК» со сроком годности):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DEMO_DATAMATRIX_SAMPLES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setBarcodeInput(sample.code);
                      handleBarcodeLookup(sample.code);
                    }}
                    className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--accent)] text-left transition-colors"
                  >
                    <span className="block text-sm font-bold text-[var(--text-primary)]">
                      {sample.label}
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)] mt-0.5">
                      {sample.hint}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {barcodeMessage && (
              <p role="status" className="text-sm font-medium text-[var(--accent-text)]">
                {barcodeMessage}
              </p>
            )}
          </div>
        )}

        {/* Mode 2: Box Photo */}
        {mode === 'photo' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Фото коробки и торца со сроком годности
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Сделайте 1–2 снимка (лицевая сторона + срок годности). Фото автоматически сжимается и хранится в IndexedDB.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--accent)] text-[var(--text-primary)] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-[var(--accent-text)]" />
                <span>Загрузить фото (до 2 шт.)</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  setPhotos([DEMO_MED_BOX_IMAGE]);
                  handleRunBoxScan([DEMO_MED_BOX_IMAGE], true);
                }}
                disabled={scanning}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] font-semibold text-sm inline-flex items-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>Проверить на демо-коробке</span>
              </button>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {photos.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt={`Снимок коробки ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded-xl border border-[var(--border-soft)]"
                  />
                ))}
              </div>
            )}

            {scanError && <p className="text-sm font-medium text-[var(--danger-text)]">{scanError}</p>}

            {photos.length > 0 && (
              <button
                type="button"
                disabled={scanning}
                onClick={() => handleRunBoxScan(photos, false)}
                className="senior-btn w-full min-h-[48px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold flex items-center justify-center gap-2"
              >
                {scanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                <span>{scanning ? 'Распознаём упаковку...' : 'Распознать препарат'}</span>
              </button>
            )}
          </div>
        )}

        {/* Mode 3: 4-5 sec Rotational Video */}
        {mode === 'video' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Круговое видео коробки (4–5 секунд)
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Нажмите «Старт» и медленно покрутите коробку в руках. Приложение локально оценит резкость кадров и отберёт 4 лучших ракурса.
              </p>
            </div>

            <div className="relative rounded-2xl overflow-hidden bg-[#121816] aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${videoRecording ? 'block' : 'hidden'}`}
              />
              {!videoRecording && selectedFrames.length === 0 && (
                <div className="text-center p-4 space-y-2">
                  <Video className="w-10 h-10 text-[#9AD9BC] mx-auto" />
                  <p className="text-sm text-[#E7F4EE]">
                    Покажите лицевую сторону, бок с дозировкой и торец со сроком годности
                  </p>
                </div>
              )}
              {videoRecording && (
                <div className="absolute inset-x-4 bottom-4 space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold text-white">
                    <span>Запись и отбор резких кадров...</span>
                    <span className="font-mono-num">{videoProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full bg-[#7AC9A7] transition-all"
                      style={{ width: `${videoProgress}%` }}
                    />
                  </div>
                </div>
              )}
              {!videoRecording && selectedFrames.length > 0 && (
                <img
                  src={selectedFrames[0].data}
                  alt="Лучший отобранный кадр упаковки"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            {selectedFrames.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Отобрано {selectedFrames.length} самых чётких ракурса:
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {selectedFrames.map((f, idx) => (
                    <div key={f.id} className="rounded-xl overflow-hidden border border-[var(--border-soft)] bg-[var(--bg-surface)]">
                      <img
                        src={f.data}
                        alt={`Отобранный кадр ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-16 object-cover"
                      />
                      <p className="text-[11px] font-mono-num text-center py-1 text-[var(--text-secondary)]">
                        Резкость {Math.round(f.sharpness)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {scanError && <p className="text-sm font-medium text-[var(--danger-text)]">{scanError}</p>}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={videoRecording || scanning}
                onClick={handleStartRotationVideo}
                className="senior-btn flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] font-semibold"
              >
                {videoRecording ? 'Идёт съёмка...' : 'Старт записи (4 сек)'}
              </button>
              {selectedFrames.length > 0 && (
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() =>
                    handleRunBoxScan(
                      selectedFrames.map((f) => f.data),
                      selectedFrames[0].data === DEMO_MED_BOX_IMAGE,
                    )
                  }
                  className="senior-btn flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold flex items-center justify-center gap-2"
                >
                  {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{scanning ? 'Анализируем...' : 'Распознать по кадрам'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mode 4: Manual Form & Visual Pill Builder with Voice Input */}
        {mode === 'manual' && (
          <form onSubmit={handleSubmitManual} className="space-y-4">
            {/* Category toggle: Medication vs Natural/Folk Remedy */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)]">
              <button
                type="button"
                onClick={() => {
                  setCategory('medication');
                  if (formType === 'herbs' || formType === 'infusion' || formType === 'food_remedy') {
                    setFormType('tablet_round');
                    setUnit('табл.');
                  }
                }}
                className={`min-h-[42px] px-3 rounded-lg text-sm font-semibold transition-colors ${
                  category === 'medication'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Лекарство / БАД
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategory('natural_remedy');
                  if (formType !== 'herbs' && formType !== 'infusion' && formType !== 'food_remedy') {
                    setFormType('herbs');
                    setColorPrimary('#5A9E7D');
                    setHasScoreLine(false);
                    setUnit('ст. л.');
                  }
                }}
                className={`min-h-[42px] px-3 rounded-lg text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                  category === 'natural_remedy'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-text)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Leaf className="w-4 h-4" />
                <span>Народное средство / травы</span>
              </button>
            </div>

            {category === 'natural_remedy' && (
              <div className="rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] p-3.5 space-y-2.5">
                <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                  Быстрый выбор народного средства (или введите своё ниже):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {NATURAL_REMEDY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyNaturalPreset(preset)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                        name === preset.name
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <PillBuilder
              formType={formType}
              colorPrimary={colorPrimary}
              colorSecondary={colorSecondary}
              hasScoreLine={hasScoreLine}
              onChange={(next) => {
                setFormType(next.form_type);
                setColorPrimary(next.color_primary);
                setColorSecondary(next.color_secondary);
                setHasScoreLine(next.has_score_line);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="med-name" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {category === 'natural_remedy' ? 'Название средства *' : 'Название препарата *'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="med-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={
                      category === 'natural_remedy'
                        ? 'Например: Семена льна, Чеснок, Ромашка'
                        : 'Например: Бисопролол'
                    }
                    className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                  />
                  {speechOk && (
                    <button
                      type="button"
                      onClick={() => handleVoiceDictate('name')}
                      aria-label="Надиктовать название препарата"
                      title="Надиктовать голосом"
                      className={`w-11 min-h-[46px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                        listeningField === 'name'
                          ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                          : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                      }`}
                    >
                      {listeningField === 'name' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label htmlFor="med-dosage" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {category === 'natural_remedy' ? 'Порция на приём' : 'Дозировка *'}
                </label>
                <input
                  id="med-dosage"
                  type="text"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder={
                    category === 'natural_remedy'
                      ? 'Например: 1 ст. л., 1 зубчик, ½ стакана'
                      : 'Например: 5 мг'
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="med-inn" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {category === 'natural_remedy' ? 'Растение / основной компонент' : 'Действующее вещество (МНН)'}
                </label>
                <input
                  id="med-inn"
                  type="text"
                  value={inn}
                  onChange={(e) => setInn(e.target.value)}
                  placeholder={
                    category === 'natural_remedy'
                      ? 'Например: Семена льна (для проверки совместимости)'
                      : 'Например: Бисопролол (Bisoprolol)'
                  }
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="med-expiry" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {category === 'natural_remedy' ? 'Хранить до (необязательно)' : 'Срок годности'}
                </label>
                <input
                  id="med-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="med-qty" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  {category === 'natural_remedy' ? 'Примерно порций дома' : 'Количество в упаковке'}
                </label>
                <input
                  id="med-qty"
                  type="number"
                  min={1}
                  value={quantityTotal}
                  onChange={(e) => setQuantityTotal(Number(e.target.value))}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label htmlFor="med-unit" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  Единица измерения
                </label>
                <input
                  id="med-unit"
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder={category === 'natural_remedy' ? 'ст. л., зубчик, стакан, г' : 'табл., капс., мл, доз'}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(category === 'natural_remedy' ? NATURAL_UNIT_SUGGESTIONS : MED_UNIT_SUGGESTIONS).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnit(u)}
                      className={`px-2 py-0.5 rounded-lg text-xs font-medium border ${
                        unit === u
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {category === 'natural_remedy' && (
              <div>
                <label htmlFor="med-prep" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                  Как готовить / принимать (памятка)
                </label>
                <input
                  id="med-prep"
                  type="text"
                  value={preparationNote}
                  onChange={(e) => setPreparationNote(e.target.value)}
                  placeholder="Например: заварить 1 ст. л. кипятком, настоять 20 минут"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
              </div>
            )}

            <div>
              <label htmlFor="med-indications" className="block text-sm font-medium text-[var(--text-primary)] mb-1">
                От чего помогает (для поиска по симптомам)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="med-indications"
                  type="text"
                  value={indications}
                  onChange={(e) => setIndications(e.target.value)}
                  placeholder={
                    category === 'natural_remedy'
                      ? 'Например: желудок, иммунитет, спокойный сон'
                      : 'Например: давление, пульс, от головы'
                  }
                  className="flex-1 min-w-0 min-h-[46px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                />
                {speechOk && (
                  <button
                    type="button"
                    onClick={() => handleVoiceDictate('indications')}
                    aria-label="Надиктовать симптомы"
                    title="Надиктовать голосом"
                    className={`w-11 min-h-[46px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      listeningField === 'indications'
                        ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                        : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {listeningField === 'indications' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>

            {formError && (
              <p className="text-sm font-semibold text-[var(--danger-text)]">{formError}</p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface-muted)] text-[var(--text-primary)] font-semibold"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold"
              >
                Сохранить в аптечку
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
