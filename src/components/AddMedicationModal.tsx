import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  BoxScanItem,
  Medication,
  MedicationLookupResult,
  PillFormType,
  RemedyCategory,
} from '../types/models';
import { PillAvatar } from './PillAvatar';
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
import { lookupMedicationByName, scanMedicineBox } from '../services/aiClient';
import { parsePharmaBarcode } from '../utils/barcodeParser';
import {
  measureVideoFrame,
  selectTopSharpFrames,
  type ScoredFrame,
} from '../utils/imageProcessing';
import {
  FORM_MEASURE_PRESETS,
  getDefaultAvailableFormsFor,
  lookupMedicationOffline,
  normalizeAvailableForms,
} from '../utils/medicationLookup';
import { isSpeechRecognitionSupported, startRussianVoiceInput } from '../utils/voiceUtils';

type AddMode = 'manual' | 'barcode' | 'photo' | 'video';

interface AddMedicationModalProps {
  demoMode: boolean;
  apiBaseUrl?: string;
  onClose: () => void;
  onSave: (med: Omit<Medication, 'id' | 'created_at'>) => void;
}

const SMART_EXAMPLES = [
  'Нурофен',
  'Омепразол',
  'Чай с мёдом',
  'от кашля',
  'от головы',
  'для сна',
];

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

  // Smart AI auto-configuration state
  const [lookingUp, setLookingUp] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiSourceLabel, setAiSourceLabel] = useState<string | null>(null);
  const [meaningSuggestion, setMeaningSuggestion] = useState<string | null>(null);
  const [availableForms, setAvailableForms] = useState<PillFormType[]>(['tablet_round', 'tablet_oval', 'capsule']);
  const [dosageOptions, setDosageOptions] = useState<string[]>([]);
  const [showManualEditor, setShowManualEditor] = useState(false);
  const skipNextAutoLookupRef = useRef(false);

  // Form fields (prefilled automatically by AI / barcode / photo / video and freely editable)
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
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [listeningField, setListeningField] = useState<'name' | 'indications' | null>(null);
  const voiceStopRef = useRef<(() => void) | null>(null);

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

  const applyLookupToFields = (res: MedicationLookupResult, preserveInputText = true) => {
    setCategory(res.category);
    if (!preserveInputText || res.matched_by_meaning) {
      if (res.matched_by_meaning && res.name) {
        setMeaningSuggestion(res.name);
      } else {
        setMeaningSuggestion(null);
      }
    } else {
      setMeaningSuggestion(null);
    }
    setInn(res.inn);
    setDosage(res.dosage);
    setDosageOptions(res.dosage_options);
    setFormType(res.form_type);
    setAvailableForms(normalizeAvailableForms(res.form_type, res.available_forms, res.category));
    setColorPrimary(res.suggested_color || '#FFFFFF');
    setHasScoreLine(res.form_type === 'tablet_round' || res.form_type === 'tablet_oval');
    setQuantityTotal(res.quantity_in_pack || FORM_MEASURE_PRESETS[res.form_type]?.defaultPackQty || 20);
    setUnit(res.unit || FORM_MEASURE_PRESETS[res.form_type]?.unit || 'табл.');
    setIndications(res.indications || '');
    setPreparationNote(res.preparation_note || '');
    setGuidePurpose(res.simple_guide.purpose || '');
    setGuideFood(res.simple_guide.with_food || '');
    setGuideAvoid(res.simple_guide.avoid || '');
    setGuideDoctor(res.simple_guide.see_doctor || '');
    setAiConfigured(true);
    setAiSourceLabel(
      res.matched_by_meaning
        ? 'Подобрано по описанию'
        : 'Параметры заполнены',
    );
    setFormError(null);
  };

  // Automatic debounced AI analysis whenever user types a drug name, natural remedy, or symptom/meaning
  useEffect(() => {
    if (mode !== 'manual') return;
    if (skipNextAutoLookupRef.current) {
      skipNextAutoLookupRef.current = false;
      return;
    }
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setAiConfigured(false);
      setMeaningSuggestion(null);
      return;
    }

    // Immediate offline classification so the form reacts in 0ms
    const instant = lookupMedicationOffline(trimmed);
    applyLookupToFields(instant, true);

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLookingUp(true);
      try {
        const res = await lookupMedicationByName(trimmed, apiBaseUrl);
        if (!cancelled) {
          applyLookupToFields(res, true);
        }
      } finally {
        if (!cancelled) setLookingUp(false);
      }
    }, 520);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [name, mode, apiBaseUrl]);

  const handleTriggerAiAnalyze = async (customQuery?: string) => {
    const query = (customQuery ?? name).trim();
    if (query.length < 2) {
      setFormError('Введите название лекарства, народного средства или симптом (от 2 букв).');
      return;
    }
    if (customQuery !== undefined) {
      skipNextAutoLookupRef.current = true;
      setName(customQuery);
    }
    setFormError(null);
    setLookingUp(true);
    try {
      const res = await lookupMedicationByName(query, apiBaseUrl);
      applyLookupToFields(res, true);
    } finally {
      setLookingUp(false);
    }
  };

  const handleSwitchFormChip = (nextForm: PillFormType) => {
    setFormType(nextForm);
    const preset = FORM_MEASURE_PRESETS[nextForm];
    if (preset) {
      setUnit(preset.unit);
      setQuantityTotal(preset.defaultPackQty);
    }
    setHasScoreLine(nextForm === 'tablet_round' || nextForm === 'tablet_oval');
    if (nextForm === 'herbs' || nextForm === 'infusion' || nextForm === 'food_remedy') {
      setCategory('natural_remedy');
    }
  };

  const applyNaturalPreset = (preset: NaturalRemedyPreset) => {
    skipNextAutoLookupRef.current = true;
    setCategory('natural_remedy');
    setName(preset.name);
    setInn(preset.inn);
    setDosage(preset.dosage);
    setDosageOptions([preset.dosage]);
    setFormType(preset.form_type);
    setAvailableForms(getDefaultAvailableFormsFor(preset.form_type, 'natural_remedy'));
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
    setMeaningSuggestion(null);
    setAiConfigured(true);
    setAiSourceLabel('Народное средство');
    setFormError(null);
  };

  const handleVoiceDictate = (field: 'name' | 'indications') => {
    setVoiceError(null);
    if (listeningField) {
      voiceStopRef.current?.();
      voiceStopRef.current = null;
      setListeningField(null);
      return;
    }
    setListeningField(field);
    const stop = startRussianVoiceInput(
      (transcript) => {
        if (field === 'name') {
          setName(transcript);
        } else {
          setIndications(transcript);
        }
      },
      () => {
        voiceStopRef.current = null;
        setListeningField(null);
      },
      {
        apiBaseUrl,
        onError: (msg) => {
          setVoiceError(msg);
          voiceStopRef.current = null;
          setListeningField(null);
        },
      },
    );
    voiceStopRef.current = stop;
    if (!stop) setListeningField(null);
  };

  /**
   * Applies scanned box/video/barcode data AND runs AI enrichment to populate available_forms & dosage_options
   * without overriding scanned expiry date, photo, or barcode.
   */
  const applyScannedItem = async (
    item: BoxScanItem,
    capturedPhoto?: string,
    originLabel = 'Распознано с упаковки',
  ) => {
    skipNextAutoLookupRef.current = true;
    const itemCategory: RemedyCategory = item.category || 'medication';
    const itemForm: PillFormType = item.form_type || 'tablet_round';
    setCategory(itemCategory);
    setName(item.name || '');
    setInn(item.inn || '');
    setDosage(item.dosage || '');
    setDosageOptions(
      Array.isArray(item.dosage_options) && item.dosage_options.length > 0
        ? item.dosage_options
        : item.dosage
          ? [item.dosage]
          : [],
    );
    setFormType(itemForm);
    setAvailableForms(normalizeAvailableForms(itemForm, item.available_forms, itemCategory));
    setColorPrimary(item.suggested_color || '#FFFFFF');
    setHasScoreLine(itemForm === 'tablet_round' || itemForm === 'tablet_oval');
    setQuantityTotal(item.quantity_in_pack || 20);
    setUnit(item.unit || FORM_MEASURE_PRESETS[itemForm]?.unit || 'табл.');
    if (item.expiry_date) setExpiryDate(item.expiry_date);
    setIndications(item.indications || '');
    setGuidePurpose(item.simple_guide?.purpose || '');
    setGuideFood(item.simple_guide?.with_food || '');
    setGuideAvoid(item.simple_guide?.avoid || '');
    setGuideDoctor(item.simple_guide?.see_doctor || '');
    if (capturedPhoto) setPhotoPath(capturedPhoto);
    setMeaningSuggestion(null);
    setAiConfigured(true);
    setAiSourceLabel(originLabel);
    setShowManualEditor(false);
    setMode('manual');

    // Enrich with all available market forms & dosage options if scan didn't include them
    if (item.name && (!item.available_forms || item.available_forms.length < 2)) {
      setLookingUp(true);
      try {
        const enriched = await lookupMedicationByName(item.name, apiBaseUrl);
        setAvailableForms(normalizeAvailableForms(itemForm, enriched.available_forms, enriched.category));
        if (enriched.dosage_options.length > 0) {
          const mergedDosages = Array.from(
            new Set([item.dosage, ...enriched.dosage_options].filter(Boolean)),
          );
          setDosageOptions(mergedDosages);
        }
        if (!item.indications && enriched.indications) setIndications(enriched.indications);
      } finally {
        setLookingUp(false);
      }
    }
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
          ? ` · срок до ${parsed.expiryDate}`
          : '';
      setBarcodeMessage(`Найдено: ${parsed.matchedItem.name} (${parsed.matchedItem.dosage})${dmNote}`);
      setBarcodeInput(parsed.ean13 || code);
      void applyScannedItem(
        parsed.matchedItem,
        undefined,
        `Распознано по штрих-коду${dmNote}`,
      );
      return;
    }
    if (parsed.format === 'datamatrix_gs1' && parsed.expiryDate) {
      setExpiryDate(parsed.expiryDate);
      setBarcodeInput(parsed.ean13 || code);
      setBarcodeMessage(
        `Срок годности ${parsed.expiryDate} подставлен. Введите название препарата.`,
      );
      setMode('manual');
      return;
    }
    setBarcodeMessage(
      'Код не найден. Сфотографируйте упаковку или введите название вручную.',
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
      setCameraError('Камера недоступна. Используйте фото упаковки или введите название.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      barcodeStreamRef.current = stream;
      setCameraScanning(true);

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
            'Сканер камеры недоступен на этом устройстве. Сделайте фото упаковки или введите код вручную.',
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

  const handleRunBoxScan = async (
    imagesToSend: string[],
    isDemoSample = false,
    fromVideo = false,
  ) => {
    setScanning(true);
    setScanError(null);
    try {
      const { items } = await scanMedicineBox(imagesToSend, demoMode || isDemoSample, apiBaseUrl);
      if (items.length === 0) {
        setScanError('Не удалось распознать препарат. Попробуйте сделать снимок чётче при хорошем свете.');
      } else {
        const compressedPreview = await compressPhotoDataUrl(imagesToSend[0], 720, 0.7);
        await applyScannedItem(
          items[0],
          compressedPreview,
          fromVideo
            ? 'Распознано по видео'
            : 'Распознано по фото',
        );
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
    const finalName = (meaningSuggestion || name).trim();
    if (!finalName) {
      setFormError(
        isNatural
          ? 'Укажите название народного средства (например, Чай с мёдом или Ромашка).'
          : 'Введите название препарата или опишите по смыслу (например, от головы).',
      );
      return;
    }
    const preset = FORM_MEASURE_PRESETS[formType] || FORM_MEASURE_PRESETS.tablet_round;
    const resolvedUnit = unit.trim() || preset.unit;
    const resolvedDosage = dosage.trim() || (isNatural ? `1 ${resolvedUnit}` : '1 шт.');
    setFormError(null);
    onSave({
      name: finalName,
      inn: inn.trim() || finalName,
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
      indications:
        indications.trim() || (isNatural ? 'Народное / натуральное средство' : 'По назначению врача'),
      simple_guide: {
        purpose:
          guidePurpose.trim() ||
          (isNatural
            ? `Народное средство «${finalName}» (${resolvedDosage}).`
            : `Препарат ${finalName} (${resolvedDosage}). Уточните показания в инструкции.`),
        with_food:
          guideFood.trim() ||
          preparationNote.trim() ||
          'Запивайте достаточным количеством чистой воды.',
        avoid:
          guideAvoid.trim() ||
          (isNatural
            ? 'Учитывайте совместимость с постоянными лекарствами и возможную аллергию.'
            : 'Не совмещайте с алкоголем и не превышайте назначенную врачом дозу.'),
        see_doctor:
          guideDoctor.trim() || 'При появлении сыпи, головокружения или ухудшении самочувствия.',
      },
    });
  };

  const modes: Array<{ id: AddMode; label: string; icon: React.ReactNode }> = [
    { id: 'manual', label: 'По названию', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'photo', label: 'Фото коробки', icon: <Camera className="w-4 h-4" /> },
    { id: 'barcode', label: 'Штрих-код', icon: <QrCode className="w-4 h-4" /> },
    { id: 'video', label: 'Видео 4 сек', icon: <Video className="w-4 h-4" /> },
  ];

  const effectiveDisplayName = meaningSuggestion || name.trim();

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-med-title"
    >
      <div className="w-full max-w-2xl min-w-0 max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-soft)] p-4 sm:p-6 shadow-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="add-med-title" className="font-display text-xl font-bold text-[var(--text-primary)]">
              Добавить в аптечку
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Введите название, сфотографируйте упаковку или отсканируйте код
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно добавления"
            className="w-11 h-11 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--text-primary)] shrink-0"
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
                className={`min-h-[46px] px-3 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] btn-glow'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                }`}
                data-tone={active ? 'emerald' : undefined}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode: Barcode & GS1 DataMatrix */}
        {mode === 'barcode' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Сканер штрих-кода и «Честный ЗНАК» (DataMatrix)
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Наведите камеру на код «Честный ЗНАК» или штрих-код упаковки.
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

        {/* Mode: Box Photo */}
        {mode === 'photo' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Фото коробки, баночки или травяного сбора
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Сделайте 1–2 снимка упаковки (лицевая сторона и срок годности).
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
                  void handleRunBoxScan([DEMO_MED_BOX_IMAGE], true, false);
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
                onClick={() => void handleRunBoxScan(photos, false, false)}
                className="senior-btn w-full min-h-[48px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold flex items-center justify-center gap-2"
              >
                {scanning ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                <span>{scanning ? 'Распознавание...' : 'Распознать упаковку'}</span>
              </button>
            )}
          </div>
        )}

        {/* Mode: 4-5 sec Rotational Video */}
        {mode === 'video' && (
          <div className="space-y-4 rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-5">
            <div>
              <h3 className="font-display font-bold text-[var(--text-primary)]">
                Круговое видео коробки (4–5 секунд)
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Нажмите «Старт» и медленно покрутите упаковку — определятся название, форма и срок годности.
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
                    void handleRunBoxScan(
                      selectedFrames.map((f) => f.data),
                      selectedFrames[0].data === DEMO_MED_BOX_IMAGE,
                      true,
                    )
                  }
                  className="senior-btn flex-1 min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold flex items-center justify-center gap-2"
                >
                  {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{scanning ? 'Распознавание...' : 'Распознать по кадрам'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mode: Autonomous Smart AI Entry (Medication + Natural Remedy + Meaning/Symptom) */}
        {mode === 'manual' && (
          <form onSubmit={handleSubmitManual} className="space-y-4">
            {/* Primary Smart Input */}
            <div className="rounded-2xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] p-4 space-y-3">
              <label htmlFor="med-name" className="block text-sm font-bold text-[var(--text-primary)]">
                Введите название лекарства, народного средства или по смыслу
              </label>
              <div className="flex gap-2">
                <input
                  id="med-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="Например: Нурофен, Чай с мёдом, от кашля, от головы..."
                  autoFocus
                  className="flex-1 min-w-0 min-h-[48px] px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] text-sm sm:text-base font-semibold text-[var(--text-primary)]"
                />
                {speechOk && (
                  <button
                    type="button"
                    onClick={() => handleVoiceDictate('name')}
                    aria-label="Надиктовать название препарата"
                    title="Надиктовать голосом"
                    className={`w-12 min-h-[48px] rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                      listeningField === 'name'
                        ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {listeningField === 'name' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                )}
              </div>

              {voiceError && (
                <p role="alert" className="text-xs font-semibold text-[var(--danger-text)]">
                  {voiceError}
                </p>
              )}

              {/* Quick example chips when empty */}
              {!name.trim() && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-[var(--text-secondary)] mr-1">Примеры:</span>
                  {SMART_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => void handleTriggerAiAnalyze(ex)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--bg-surface)] border border-[var(--border-soft)] hover:border-[var(--accent)] text-[var(--text-primary)] transition-colors"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              )}

              {/* Natural remedy quick presets toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="inline-flex rounded-xl bg-[var(--bg-surface)] border border-[var(--border-soft)] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('medication');
                      if (formType === 'herbs' || formType === 'infusion' || formType === 'food_remedy') {
                        handleSwitchFormChip('tablet_round');
                        setAvailableForms(getDefaultAvailableFormsFor('tablet_round', 'medication'));
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      category === 'medication'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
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
                        setFormType('infusion');
                        setColorPrimary('#5A9E7D');
                        setHasScoreLine(false);
                        setUnit('стак.');
                        setAvailableForms(getDefaultAvailableFormsFor('infusion', 'natural_remedy'));
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1 ${
                      category === 'natural_remedy'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Leaf className="w-3.5 h-3.5" />
                    <span>Народное средство</span>
                  </button>
                </div>

                {barcodeMessage && (
                  <span className="text-xs font-semibold text-[var(--accent-text)]">{barcodeMessage}</span>
                )}
              </div>

              {category === 'natural_remedy' && !aiConfigured && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {NATURAL_REMEDY_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyNaturalPreset(preset)}
                      className={`min-h-[32px] px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                        name === preset.name
                          ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* AI Autonomous Configured Summary Card + 1-Tap Available Forms & Dosages */}
            {(aiConfigured || lookingUp) && (
              <div className="rounded-2xl bg-[var(--bg-surface)] border-2 border-[var(--accent-border)] p-4 space-y-4">
                <div className="flex items-start gap-3.5">
                  <PillAvatar
                    formType={formType}
                    colorPrimary={colorPrimary}
                    colorSecondary={formType === 'capsule' ? colorSecondary : undefined}
                    hasScoreLine={hasScoreLine}
                    photoPath={photoPath}
                    size={58}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                        {category === 'natural_remedy' ? 'Народное средство' : 'Аптечный препарат'}
                      </span>
                      {lookingUp ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-text)]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Уточнение...</span>
                        </span>
                      ) : aiSourceLabel ? (
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent-text)]">
                          {aiSourceLabel}
                        </span>
                      ) : null}
                    </div>

                    <p className="font-display font-bold text-base sm:text-lg text-[var(--text-primary)] leading-snug">
                      {effectiveDisplayName || 'Новое средство'}
                      {dosage ? ` · ${dosage}` : ''}
                    </p>
                    {inn && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {category === 'natural_remedy' ? 'Состав: ' : 'МНН: '}
                        {inn}
                      </p>
                    )}
                    {indications && (
                      <p className="text-xs text-[var(--text-primary)]">
                        От чего: {indications}
                      </p>
                    )}
                  </div>
                </div>

                {/* Meaning-match clarity banner */}
                {meaningSuggestion && meaningSuggestion.toLowerCase() !== name.trim().toLowerCase() && (
                  <div className="rounded-xl px-3 py-2 bg-[var(--accent-soft)] border border-[var(--accent-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--accent-text)]">
                      По запросу «{name.trim()}» подобрано: <strong>{meaningSuggestion}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        skipNextAutoLookupRef.current = true;
                        setName(meaningSuggestion);
                        setMeaningSuggestion(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-btn-text)] font-semibold"
                    >
                      Подставить в поле
                    </button>
                  </div>
                )}

                {/* 1-Tap Available Forms Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Доступные формы выпуска (нажмите, чтобы выбрать):
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      Ед.: {unit} · в уп. {quantityTotal}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Доступные формы выпуска">
                    {availableForms.map((f) => {
                      const active = formType === f;
                      const preset = FORM_MEASURE_PRESETS[f];
                      if (!preset) return null;
                      return (
                        <button
                          key={f}
                          type="button"
                          data-available-form={f}
                          aria-pressed={active}
                          onClick={() => handleSwitchFormChip(f)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)] shadow-xs'
                              : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                          <span>{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 1-Tap Dosage Selector + Inline Editable Dosage */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="med-dosage-quick" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {category === 'natural_remedy' ? 'Порция на приём' : 'Дозировка (можно поправить)'}
                    </label>
                    <input
                      id="med-dosage-quick"
                      type="text"
                      value={dosage}
                      onChange={(e) => setDosage(e.target.value)}
                      placeholder="Например: 400 мг, 5 мл"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-semibold text-[var(--text-primary)]"
                    />
                    {dosageOptions.length > 1 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {dosageOptions.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setDosage(opt)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                              dosage === opt
                                ? 'bg-[var(--accent)] text-[var(--accent-btn-text)] border-[var(--accent)]'
                                : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)] hover:border-[var(--accent)]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label htmlFor="med-expiry-quick" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {category === 'natural_remedy' ? 'Хранить до' : 'Срок годности'}
                    </label>
                    <input
                      id="med-expiry-quick"
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-sm font-medium text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                {/* Brief care tip preview */}
                {guideFood && (
                  <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-surface-muted)] rounded-xl px-3 py-2">
                    <strong className="text-[var(--text-primary)]">Как принимать:</strong> {guideFood}
                  </p>
                )}
              </div>
            )}

            {/* Collapsible Manual Fine-Tuning Editor */}
            <div className="rounded-2xl border border-[var(--border-soft)] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowManualEditor((prev) => !prev)}
                aria-expanded={showManualEditor}
                className="w-full min-h-[46px] px-4 py-2.5 bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-between gap-2 text-sm font-semibold text-[var(--text-primary)] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--accent-text)]" />
                  <span>Изменить параметры вручную (форма, цвет, количество, инструкция)</span>
                </span>
                {showManualEditor ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showManualEditor && (
                <div className="p-4 space-y-4 bg-[var(--bg-surface)]">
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
                      const preset = FORM_MEASURE_PRESETS[next.form_type];
                      if (preset) setUnit(preset.unit);
                    }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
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
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] font-mono-num text-[var(--text-primary)]"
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
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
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
                          placeholder="Например: давление, пульс, от головы"
                          className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                        />
                        {speechOk && (
                          <button
                            type="button"
                            onClick={() => handleVoiceDictate('indications')}
                            aria-label="Надиктовать симптомы"
                            className={`w-11 min-h-[44px] rounded-xl border flex items-center justify-center shrink-0 ${
                              listeningField === 'indications'
                                ? 'bg-[var(--danger)] text-white border-[var(--danger)]'
                                : 'bg-[var(--bg-surface-muted)] text-[var(--text-primary)] border-[var(--border-soft)]'
                            }`}
                          >
                            {listeningField === 'indications' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                          </button>
                        )}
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
                        className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-[var(--text-primary)]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="med-guide-food" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        Как принимать / с едой
                      </label>
                      <input
                        id="med-guide-food"
                        type="text"
                        value={guideFood}
                        onChange={(e) => setGuideFood(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="med-guide-avoid" className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        С чем нельзя сочетать
                      </label>
                      <input
                        id="med-guide-avoid"
                        type="text"
                        value={guideAvoid}
                        onChange={(e) => setGuideAvoid(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-soft)] text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-sm font-semibold text-[var(--danger-text)]">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-2 border-t border-[var(--border-soft)]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-5 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)] font-semibold"
              >
                Отмена
              </button>
              <button
                type="submit"
                data-tone="emerald"
                className="btn-glow senior-btn min-h-[48px] px-6 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-btn-text)] font-semibold inline-flex items-center gap-2"
              >
                <Check className="w-5 h-5" />
                <span>Сохранить в аптечку</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
