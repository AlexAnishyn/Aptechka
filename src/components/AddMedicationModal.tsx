import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Edit3,
  Loader2,
  QrCode,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { BoxScanItem, Medication, PillFormType } from '../types/models';
import { PillBuilder } from './PillBuilder';
import { DEMO_MED_BOX_IMAGE, OFFLINE_BARCODE_CATALOG } from '../data/seedData';
import { scanMedicineBox } from '../services/aiClient';
import {
  measureVideoFrame,
  selectTopSharpFrames,
  type ScoredFrame,
} from '../utils/imageProcessing';

type AddMode = 'barcode' | 'photo' | 'video' | 'manual';

interface AddMedicationModalProps {
  demoMode: boolean;
  onClose: () => void;
  onSave: (med: Omit<Medication, 'id' | 'created_at'>) => void;
}

export const AddMedicationModal: React.FC<AddMedicationModalProps> = ({
  demoMode,
  onClose,
  onSave,
}) => {
  const [mode, setMode] = useState<AddMode>('manual');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeMessage, setBarcodeMessage] = useState<string | null>(null);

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
  const [photoPath, setPhotoPath] = useState<string | undefined>(undefined);
  const [guidePurpose, setGuidePurpose] = useState('');
  const [guideFood, setGuideFood] = useState('');
  const [guideAvoid, setGuideAvoid] = useState('');
  const [guideDoctor, setGuideDoctor] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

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
      setBarcodeMessage('Введите цифры штрих-кода с коробки.');
      return;
    }
    const found = OFFLINE_BARCODE_CATALOG[code];
    if (found) {
      setBarcodeMessage(`Найдено офлайн: ${found.name} (${found.dosage}). Карточка предзаполнена.`);
      applyScannedItem(found);
    } else {
      setBarcodeMessage(
        'Штрих-код не найден в локальном справочнике. Вы можете сфотографировать коробку или заполнить вручную.',
      );
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files)
      .slice(0, 2)
      .forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setPhotos((prev) => [...prev, reader.result as string].slice(0, 2));
          }
        };
        reader.readAsDataURL(file);
      });
  };

  const handleRunBoxScan = async (imagesToSend: string[], isDemoSample = false) => {
    setScanning(true);
    setScanError(null);
    try {
      const { items } = await scanMedicineBox(imagesToSend, demoMode || isDemoSample);
      if (items.length === 0) {
        setScanError('Не удалось распознать препарат. Попробуйте сделать снимок чётче при хорошем свете.');
      } else {
        applyScannedItem(items[0], imagesToSend[0]);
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
    const totalSteps = 15; // 4.5 seconds (every 300ms)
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
        // Deterministic sharpness curve simulating turning a box in hand (front, side, expiry face)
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
    if (!name.trim()) {
      setFormError('Укажите название препарата.');
      return;
    }
    if (!dosage.trim()) {
      setFormError('Укажите дозировку (например, 5 мг или 500 мг).');
      return;
    }
    setFormError(null);
    onSave({
      name: name.trim(),
      inn: inn.trim() || name.trim(),
      dosage: dosage.trim(),
      form_type: formType,
      color_primary: colorPrimary,
      color_secondary: formType === 'capsule' ? colorSecondary : undefined,
      has_score_line: hasScoreLine,
      quantity_current: Math.max(0, Number(quantityTotal) || 0),
      quantity_total: Math.max(1, Number(quantityTotal) || 1),
      unit: unit.trim() || 'табл.',
      expiry_date: expiryDate || '2027-12-31',
      barcode: barcodeInput.trim() || undefined,
      photo_path: photoPath,
      indications: indications.trim() || 'По назначению врача',
      simple_guide: {
        purpose: guidePurpose.trim() || `Препарат ${name.trim()} (${dosage.trim()}). Уточните показания в инструкции.`,
        with_food: guideFood.trim() || 'Запивайте достаточным количеством чистой воды.',
        avoid: guideAvoid.trim() || 'Не совмещайте с алкоголем и не превышайте назначенную врачом дозу.',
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
      className="fixed inset-0 z-50 bg-[#1C2421]/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-med-title"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[20px] bg-white border border-[#E6E1D8] p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="add-med-title" className="font-display text-xl font-bold text-[#1C2421]">
              Добавить лекарство в аптечку
            </h2>
            <p className="text-sm text-[#52605A]">Выберите удобный способ добавления</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно добавления"
            className="w-11 h-11 rounded-xl bg-[#FAF8F5] hover:bg-[#EFEAE0] flex items-center justify-center text-[#1C2421]"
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
                    ? 'bg-[#2E7D5B] text-white'
                    : 'bg-[#FAF8F5] text-[#1C2421] border border-[#E6E1D8] hover:bg-[#EFEAE0]'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode 1: Offline Barcode */}
        {mode === 'barcode' && (
          <div className="space-y-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-5">
            <div>
              <h3 className="font-display font-bold text-[#1C2421]">Офлайн-поиск по штрих-коду</h3>
              <p className="text-sm text-[#52605A] mt-1">
                Введите цифры под штрих-кодом на упаковке или выберите готовый пример для проверки.
              </p>
            </div>
            <div className="flex gap-2">
              <label htmlFor="barcode-field" className="sr-only">
                Штрих-код препарата
              </label>
              <input
                id="barcode-field"
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Например: 4602565001100"
                className="flex-1 min-h-[48px] px-4 rounded-xl bg-white border border-[#E6E1D8] font-mono-num text-[#1C2421]"
              />
              <button
                type="button"
                onClick={() => handleBarcodeLookup()}
                className="min-h-[48px] px-5 rounded-xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold whitespace-nowrap"
              >
                Найти
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(OFFLINE_BARCODE_CATALOG).map(([code, item]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setBarcodeInput(code);
                    handleBarcodeLookup(code);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#E6E1D8] hover:border-[#2E7D5B] text-sm text-[#1C2421]"
                >
                  {item.name} · <span className="font-mono-num text-[#52605A]">{code}</span>
                </button>
              ))}
            </div>
            {barcodeMessage && (
              <p className="text-sm font-medium text-[#2E7D5B]">{barcodeMessage}</p>
            )}
          </div>
        )}

        {/* Mode 2: Box Photo */}
        {mode === 'photo' && (
          <div className="space-y-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-5">
            <div>
              <h3 className="font-display font-bold text-[#1C2421]">
                Фото коробки и торца со сроком годности
              </h3>
              <p className="text-sm text-[#52605A] mt-1">
                Сделайте 1–2 снимка (лицевая сторона + срок годности). ИИ объединит данные и заполнит карточку на проверку.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-[#E6E1D8] hover:border-[#2E7D5B] text-[#1C2421] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4 text-[#2E7D5B]" />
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
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#E7F4EE] hover:bg-[#D5ECE1] text-[#2E7D5B] font-semibold text-sm inline-flex items-center gap-2"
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
                    className="w-full h-36 object-cover rounded-xl border border-[#E6E1D8]"
                  />
                ))}
              </div>
            )}

            {scanError && <p className="text-sm font-medium text-[#C94436]">{scanError}</p>}

            {photos.length > 0 && (
              <button
                type="button"
                disabled={scanning}
                onClick={() => handleRunBoxScan(photos, false)}
                className="senior-btn w-full min-h-[48px] rounded-xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold flex items-center justify-center gap-2"
              >
                {scanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                <span>{scanning ? 'Распознаём упаковку...' : 'Распознать препарат'}</span>
              </button>
            )}
          </div>
        )}

        {/* Mode 3: 4-5 sec Rotational Video with Laplacian sharpness selection */}
        {mode === 'video' && (
          <div className="space-y-4 rounded-2xl bg-[#FAF8F5] border border-[#E6E1D8] p-5">
            <div>
              <h3 className="font-display font-bold text-[#1C2421]">
                Круговое видео коробки (4–5 секунд)
              </h3>
              <p className="text-sm text-[#52605A] mt-1">
                Нажмите «Старт» и медленно покрутите коробку в руках. Приложение локально оценит резкость каждого кадра (дисперсия Лапласиана) и отберёт 4 самых чётких ракурса.
              </p>
            </div>

            <div className="relative rounded-2xl overflow-hidden bg-[#1C2421] aspect-video flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${videoRecording ? 'block' : 'hidden'}`}
              />
              {!videoRecording && selectedFrames.length === 0 && (
                <div className="text-center p-4 space-y-2">
                  <Video className="w-10 h-10 text-[#E7F4EE] mx-auto" />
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
                <p className="text-sm font-semibold text-[#1C2421]">
                  Отобрано {selectedFrames.length} самых чётких ракурса:
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {selectedFrames.map((f, idx) => (
                    <div key={f.id} className="rounded-xl overflow-hidden border border-[#E6E1D8] bg-white">
                      <img
                        src={f.data}
                        alt={`Отобранный кадр ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-16 object-cover"
                      />
                      <p className="text-[11px] font-mono-num text-center py-1 text-[#52605A]">
                        Резкость {Math.round(f.sharpness)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {scanError && <p className="text-sm font-medium text-[#C94436]">{scanError}</p>}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={videoRecording || scanning}
                onClick={handleStartRotationVideo}
                className="senior-btn flex-1 min-h-[48px] px-4 rounded-xl bg-[#1C2421] hover:bg-[#2F3B36] text-white font-semibold"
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
                  className="senior-btn flex-1 min-h-[48px] px-4 rounded-xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold flex items-center justify-center gap-2"
                >
                  {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{scanning ? 'Анализируем...' : 'Распознать по кадрам'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mode 4: Manual Form & Visual Pill Builder */}
        {mode === 'manual' && (
          <form onSubmit={handleSubmitManual} className="space-y-4">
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
                <label htmlFor="med-name" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Название препарата *
                </label>
                <input
                  id="med-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: Бисопролол"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
                />
              </div>
              <div>
                <label htmlFor="med-dosage" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Дозировка *
                </label>
                <input
                  id="med-dosage"
                  type="text"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder="Например: 5 мг"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
                />
              </div>
              <div>
                <label htmlFor="med-inn" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Действующее вещество (МНН)
                </label>
                <input
                  id="med-inn"
                  type="text"
                  value={inn}
                  onChange={(e) => setInn(e.target.value)}
                  placeholder="Например: Бисопролол (Bisoprolol)"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
                />
              </div>
              <div>
                <label htmlFor="med-expiry" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Срок годности
                </label>
                <input
                  id="med-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
                />
              </div>
              <div>
                <label htmlFor="med-qty" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Количество в упаковке
                </label>
                <input
                  id="med-qty"
                  type="number"
                  min={1}
                  value={quantityTotal}
                  onChange={(e) => setQuantityTotal(Number(e.target.value))}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] font-mono-num text-[#1C2421]"
                />
              </div>
              <div>
                <label htmlFor="med-unit" className="block text-sm font-medium text-[#1C2421] mb-1">
                  Единица измерения
                </label>
                <input
                  id="med-unit"
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="табл., капс., мл, доз"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="med-indications" className="block text-sm font-medium text-[#1C2421] mb-1">
                От чего помогает (для поиска по симптомам)
              </label>
              <input
                id="med-indications"
                type="text"
                value={indications}
                onChange={(e) => setIndications(e.target.value)}
                placeholder="Например: давление, пульс, от головы"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[#1C2421]"
              />
            </div>

            {formError && (
              <p className="text-sm font-semibold text-[#C94436]">{formError}</p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="senior-btn min-h-[48px] px-5 rounded-2xl border border-[#E6E1D8] bg-[#FAF8F5] text-[#1C2421] font-semibold"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="senior-btn min-h-[48px] px-6 rounded-2xl bg-[#2E7D5B] hover:bg-[#25694B] text-white font-semibold"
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
