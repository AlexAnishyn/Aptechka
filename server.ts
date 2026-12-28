import 'dotenv/config';
import express from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '25mb' }));

// Allow Capacitor APK (https://localhost) to talk to hosted server.ts
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Dedicated v1beta client for gemini-3.8-flash-lite-tts & gemini-3.5-transcribe
const audioAi =
  process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

function stripDataUrlPrefix(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], base64: match[2] };
  }
  return { mimeType: 'image/jpeg', base64: dataUrl };
}

const BOX_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Торговое название препарата' },
          inn: { type: 'string', description: 'МНН на русском и латыни' },
          dosage: { type: 'string', description: 'Дозировка, например 500 мг' },
          form_type: {
            type: 'string',
            enum: [
              'tablet_round',
              'tablet_oval',
              'capsule',
              'effervescent',
              'drops',
              'syrup',
              'spray',
              'ointment',
              'inhaler',
              'sachet',
              'ampoule',
              'patch',
            ],
          },
          suggested_color: { type: 'string', description: 'HEX цвет таблетки или упаковки' },
          quantity_in_pack: { type: 'integer' },
          unit: { type: 'string', description: 'табл., капс., мл, доз, шт.' },
          expiry_date: { type: 'string', description: 'YYYY-MM-DD или пустая строка если не видно' },
          indications: { type: 'string', description: 'Кратко от чего (симптомы)' },
          simple_guide: {
            type: 'object',
            properties: {
              purpose: { type: 'string' },
              with_food: { type: 'string' },
              avoid: { type: 'string' },
              see_doctor: { type: 'string' },
            },
            required: ['purpose', 'with_food', 'avoid', 'see_doctor'],
          },
          confidence: { type: 'number' },
        },
        required: [
          'name',
          'inn',
          'dosage',
          'form_type',
          'suggested_color',
          'quantity_in_pack',
          'unit',
          'indications',
          'simple_guide',
          'confidence',
        ],
      },
    },
  },
  required: ['items'],
};

const PRESCRIPTION_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    doctor_info: { type: 'string' },
    date_issued: { type: 'string' },
    overall_notes: { type: 'string' },
    detected_diagnoses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          icd_code: { type: 'string' },
          status: { type: 'string', enum: ['chronic', 'active', 'remission', 'past'] },
          notes: { type: 'string' },
          confidence: { type: 'number' },
        },
        required: ['name', 'status', 'confidence'],
      },
    },
    prescribed_items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          inn: { type: 'string' },
          dosage: { type: 'string' },
          dose_text: { type: 'string' },
          times_per_day: { type: 'integer' },
          suggested_times: { type: 'array', items: { type: 'string' } },
          meal_relation: {
            type: 'string',
            enum: ['before_meal', 'with_meal', 'after_meal', 'anytime'],
          },
          duration_days: { type: 'integer' },
          confidence: { type: 'number' },
          uncertainty_note: { type: 'string' },
        },
        required: [
          'name',
          'inn',
          'dosage',
          'dose_text',
          'times_per_day',
          'suggested_times',
          'meal_relation',
          'duration_days',
          'confidence',
        ],
      },
    },
    safety_warnings: { type: 'array', items: { type: 'string' } },
  },
  required: ['prescribed_items', 'safety_warnings'],
};

const DIAGNOSIS_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    diagnoses: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Название диагноза на понятном русском языке' },
          icd_code: { type: 'string', description: 'Код МКБ-10, если понятен (например I10, K29)' },
          status: { type: 'string', enum: ['chronic', 'active', 'remission', 'past'] },
          notes: { type: 'string', description: 'Краткое уточнение от врача' },
          confidence: { type: 'number' },
        },
        required: ['name', 'status', 'confidence'],
      },
    },
    allergies: { type: 'array', items: { type: 'string' } },
    doctor_info: { type: 'string' },
    date_issued: { type: 'string' },
    summary: { type: 'string' },
  },
  required: ['diagnoses', 'allergies'],
};

const TTS_VOICE_PRESETS: Record<string, { voice: string; style: string }> = {
  kore_warm: {
    voice: 'Kore',
    style: 'Warm, caring, clear Russian female nurse speaking kindly and patiently',
  },
  zephyr_soft: {
    voice: 'Zephyr',
    style: 'Gentle, light, reassuring Russian female assistant with soft natural intonation',
  },
  puck_friendly: {
    voice: 'Puck',
    style: 'Friendly, bright, clear Russian male assistant speaking with encouraging tone',
  },
  charon_calm: {
    voice: 'Charon',
    style: 'Calm, deep, steady Russian male voice speaking unhurriedly and reassuringly',
  },
  fenrir_doctor: {
    voice: 'Fenrir',
    style: 'Articulate, crisp Russian male broadcaster with very clear diction for seniors',
  },
};

app.get('/api/ai/health', (_req, res) => {
  const ai = getAiClient();
  res.json({
    available: Boolean(ai),
    model: 'gemini-helium',
  });
});

app.get('/api/geo/emergency', async (req, res) => {
  // 1. Check standard cloud/CDN IP-country headers first
  const headerCode =
    (req.headers['cf-ipcountry'] as string | undefined) ||
    (req.headers['x-appengine-country'] as string | undefined) ||
    (req.headers['x-vercel-ip-country'] as string | undefined) ||
    (req.headers['x-country-code'] as string | undefined) ||
    '';
  const cleanedHeader = headerCode.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(cleanedHeader) && cleanedHeader !== 'XX' && cleanedHeader !== 'ZZ') {
    res.json({ countryCode: cleanedHeader, source: 'ip' });
    return;
  }

  // 2. Extract client IP from x-forwarded-for or socket and query GeoIP service
  const forwarded = typeof req.headers['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : '';
  const rawIp = forwarded || req.socket.remoteAddress || '';
  const cleanIp = rawIp.replace(/^::ffff:/, '').trim();
  const isPrivateIp =
    !cleanIp ||
    cleanIp === '127.0.0.1' ||
    cleanIp === '::1' ||
    /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(cleanIp);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const geoUrl = isPrivateIp
      ? 'https://ipwho.is/?fields=success,country_code'
      : `https://ipwho.is/${encodeURIComponent(cleanIp)}?fields=success,country_code`;
    const geoRes = await fetch(geoUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (geoRes.ok) {
      const data = (await geoRes.json()) as { success?: boolean; country_code?: string };
      if (data?.success && data.country_code && /^[A-Z]{2}$/i.test(data.country_code)) {
        res.json({ countryCode: data.country_code.toUpperCase(), source: 'ip' });
        return;
      }
    }
  } catch {
    // offline or blocked external lookup
  }

  res.json({ countryCode: 'INTL', source: 'fallback' });
});

app.post('/api/ai/scan-box', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ИИ-сервис не настроен на сервере. Включите Демо-режим для проверки без подключения.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const images: string[] = Array.isArray(req.body?.images) ? req.body.images.slice(0, 5) : [];
    if (images.length === 0) {
      res.status(400).json({ error: 'Не переданы фотографии упаковки.' });
      return;
    }

    const inputParts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = images.map((img) => {
      const { mimeType, base64 } = stripDataUrlPrefix(img);
      return {
        type: 'image',
        mime_type: mimeType,
        data: base64,
      };
    });

    inputParts.push({
      type: 'text',
      text: 'Распознай лекарственный препарат по фото (или серии кадров с разных сторон коробки/блистера). Объедини название, действующее вещество (МНН), дозировку, количество в упаковке и срок годности (если виден на торце/блистере в формате YYYY-MM-DD, если нет — пустая строка). Ответь строго в JSON по схеме на русском языке. Без эмодзи.',
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts,
      system_instruction:
        'Ты точный фармацевтический распознаватель упаковок лекарств для приложения помощи пожилым людям. Всегда отвечай простым, уважительным русским языком, не используй эмодзи, заполняй МНН и понятную инструкцию из 4 блоков.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BOX_SCAN_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{"items":[]}';
    const parsed = JSON.parse(raw);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка распознавания упаковки';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/scan-prescription', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ИИ-сервис не настроен на сервере. Включите Демо-режим для проверки рецепта.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const image: string = typeof req.body?.image === 'string' ? req.body.image : '';
    if (!image) {
      res.status(400).json({ error: 'Не передано фото рецепта.' });
      return;
    }

    const { mimeType, base64 } = stripDataUrlPrefix(image);
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        { type: 'image', mime_type: mimeType, data: base64 },
        {
          type: 'text',
          text: 'Распознай бумажный врачебный рецепт. Расшифруй врачебные сокращения (1т х 2р/д, после еды, №30, 7 дн., латиницу и кириллицу). Если почерк или цифра нечёткие, поставь confidence ниже 0.85 и укажи в uncertainty_note, что именно нужно перепроверить пациенту. Укажи safety_warnings при дублировании МНН или взаимодействиях. Ответь строго в JSON по схеме.',
        },
      ],
      system_instruction:
        'Ты медицинский ассистент распознавания врачебных рецептов. Никогда не выдумывай невидимые назначения. Помечай любые сомнительные цифры и названия низким confidence (<0.85). Пиши простым русским языком без эмодзи.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PRESCRIPTION_SCAN_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{"prescribed_items":[],"safety_warnings":[]}';
    const parsed = JSON.parse(raw);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка распознавания рецепта';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/chat', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ИИ-сервис не настроен на сервере. Переключитесь в Демо-режим.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const question: string = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const contextSummary: string = typeof req.body?.context === 'string' ? req.body.context : '';
    const history: Array<{ role: string; content: string }> = Array.isArray(req.body?.history)
      ? req.body.history.slice(-6)
      : [];

    if (!question) {
      res.status(400).json({ error: 'Пустой вопрос.' });
      return;
    }

    const historyText = history
      .map((m) => `${m.role === 'user' ? 'Пациент' : 'Помощник'}: ${m.content}`)
      .join('\n');

    const prompt = `Контекст пациента (аптечка, активные курсы, профиль):\n${contextSummary}\n\n${
      historyText ? `Недавняя беседа:\n${historyText}\n\n` : ''
    }Вопрос пациента: ${question}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        'Ты заботливый медицинский помощник приложения Aptechka для пожилых людей и их близких. ЖЁСТКИЕ ПРАВИЛА:\n' +
        '1. Никогда не ставь диагнозы и не отменяй самостоятельно назначения лечащего врача.\n' +
        '2. Отвечай простым, уважительным, спокойным русским языком, короткими абзацами, без сложных терминов и БЕЗ ЭМОДЗИ.\n' +
        '3. Опирайся на переданный список домашних лекарств (с МНН), активное расписание (включая народные средства, травы, чай с мёдом, чеснок, семена льна и их точное время приёма), диагнозы из Медкарты и аллергии пациента.\n' +
        '4. Всегда оценивай сочетание народных средств, напитков и еды с текущими лекарствами и диагнозами (сахарный диабет, гастрит, гипертония, аллергии), проверяй временной интервал между ними и давай конкретные практичные советы.\n' +
        '5. При любых опасных симптомах (боль в груди, одышка, отёк лица, давление выше 180/110, онемение) первым предложением рекомендуй срочно вызвать скорую помощь 103 или 112.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const answer = interaction.output_text?.trim() || 'Не удалось сформировать ответ. Попробуйте переформулировать вопрос.';
    res.json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка обращения к помощнику';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/tts', async (req, res) => {
  if (!audioAi) {
    res.status(503).json({ error: 'ИИ-озвучка недоступна на сервере.', code: 'AI_UNAVAILABLE' });
    return;
  }

  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 800) : '';
    const presetKey = typeof req.body?.voicePreset === 'string' ? req.body.voicePreset : 'kore_warm';
    const speechRate = typeof req.body?.speechRate === 'number' ? req.body.speechRate : 1.0;

    if (!text) {
      res.status(400).json({ error: 'Пустой текст для озвучки.' });
      return;
    }

    const preset = TTS_VOICE_PRESETS[presetKey] || TTS_VOICE_PRESETS.kore_warm;
    const paceCue =
      speechRate <= 0.9
        ? 'Speak slowly and unhurriedly with clear pauses.'
        : speechRate >= 1.1
          ? 'Speak at a brisk, natural conversational pace.'
          : 'Speak at a comfortable, clear natural pace.';

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: `${preset.style}. ${paceCue}`,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'ru-RU',
            voice: preset.voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Не удалось синтезировать речь.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка синтеза речи';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/extract-diagnoses', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ИИ-сервис не настроен на сервере. Используется локальное распознавание.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const image = typeof req.body?.image === 'string' ? req.body.image : '';
    if (!text && !image) {
      res.status(400).json({ error: 'Передайте текст заключения или фотографию выписки.' });
      return;
    }

    const inputParts: Array<
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'text'; text: string }
    > = [];

    if (image) {
      const { mimeType, base64 } = stripDataUrlPrefix(image);
      inputParts.push({ type: 'image', mime_type: mimeType, data: base64 });
    }

    inputParts.push({
      type: 'text',
      text: `${
        text ? `Текст от пациента или из врачебного документа:\n${text}\n\n` : ''
      }Извлеки все упомянутые заболевания/диагнозы, коды МКБ-10 (если очевидны), статус (chronic — хроническое, active — текущее/острое, remission — ремиссия, past — перенесённое), аллергии и данные врача. Ответь строго в JSON по схеме на русском языке без эмодзи. Не придумывай болезни, которых нет в источнике.`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputParts,
      system_instruction:
        'Ты точный медицинский регистратор, который аккуратно переносит диагнозы и аллергии из выписок врача, рецептов и голосовой диктовки в электронную медицинскую карточку пациента. Без эмодзи, только проверенные факты из документа.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DIAGNOSIS_EXTRACTION_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{"diagnoses":[],"allergies":[]}';
    res.json(JSON.parse(raw));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка извлечения диагнозов';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/transcribe', async (req, res) => {
  if (!audioAi) {
    res.status(503).json({ error: 'ИИ-распознавание речи недоступно на сервере.', code: 'AI_UNAVAILABLE' });
    return;
  }

  try {
    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
    if (!audioBase64) {
      res.status(400).json({ error: 'Не передана аудиозапись.' });
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: 'Точно расшифруй русскую речь пациента. Исправляй возможные оговорки в названиях российских лекарств (Амлодипин, Кардиомагнил, Омепразол, Аторвастатин, Бисопролол, Парацетамол, Ибупрофен, Метформин) и записывай показатели давления цифрами (например: 135/85). Верни только чистый распознанный текст без пояснений.',
        },
      ],
      store: false,
    });

    res.json({
      text: interaction.output_text?.trim() || '',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка распознавания речи';
    res.status(502).json({ error: message });
  }
});

app.post('/api/care/telegram-alert', async (req, res) => {
  const botToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
  const chatId = typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : '';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';

  if (!botToken || !chatId || !text) {
    res.status(400).json({ error: 'Укажите токен Telegram-бота, Chat ID и текст сообщения.' });
    return;
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const payload = await tgRes.json();
    if (!tgRes.ok || !payload.ok) {
      res.status(400).json({ error: payload.description || 'Telegram отклонил отправку.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось связаться с Telegram API';
    res.status(502).json({ error: message });
  }
});

const MEDICATION_LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Название лекарства или натурального средства' },
    inn: { type: 'string', description: 'Действующее вещество (МНН) на русском и латыни' },
    category: { type: 'string', enum: ['medication', 'natural_remedy'] },
    form_type: {
      type: 'string',
      enum: [
        'tablet_round',
        'tablet_oval',
        'capsule',
        'effervescent',
        'drops',
        'syrup',
        'spray',
        'ointment',
        'inhaler',
        'sachet',
        'ampoule',
        'patch',
        'herbs',
        'infusion',
        'food_remedy',
      ],
    },
    dosage: { type: 'string', description: 'Типовая дозировка, например 5 мг или 500 мг или 5 мл' },
    dosage_options: {
      type: 'array',
      items: { type: 'string' },
      description: 'Список распространённых дозировок (2-4 варианта)',
    },
    unit: { type: 'string', description: 'Единица измерения (табл., капс., кап., мл, доз, пак., стак.)' },
    default_dose_amount: { type: 'number', description: 'Обычное количество на 1 приём (число)' },
    meal_relation: {
      type: 'string',
      enum: ['before_meal', 'with_meal', 'after_meal', 'anytime'],
    },
    suggested_color: { type: 'string', description: 'HEX цвет таблетки или упаковки' },
    quantity_in_pack: { type: 'integer', description: 'Обычное количество в упаковке' },
    indications: { type: 'string', description: 'Кратко от чего применяется' },
    simple_guide: {
      type: 'object',
      properties: {
        purpose: { type: 'string' },
        with_food: { type: 'string' },
        avoid: { type: 'string' },
        see_doctor: { type: 'string' },
      },
      required: ['purpose', 'with_food', 'avoid', 'see_doctor'],
    },
  },
  required: [
    'name',
    'inn',
    'category',
    'form_type',
    'dosage',
    'dosage_options',
    'unit',
    'default_dose_amount',
    'meal_relation',
    'suggested_color',
    'quantity_in_pack',
    'indications',
    'simple_guide',
  ],
};

app.post('/api/ai/lookup-medication', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'ИИ-сервис недоступен, используется встроенный справочник.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const query = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    if (!query || query.length < 2) {
      res.status(400).json({ error: 'Введите название препарата (минимум 2 символа).' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Определи характеристики средства по названию: «${query}». Укажи действующее вещество (МНН), лекарственную форму (form_type), типовую дозировку и 2–4 популярные дозировки, подходящую единицу измерения (табл., капс., кап., мл, доз, пак., стак.), обычное количество на 1 приём, отношение к еде и краткую понятную подсказку (simple_guide). Если это народное средство (чай с мёдом, ромашка, семена льна и т.п.), ставь category = natural_remedy. Ответь строго в JSON по схеме, на русском языке, без эмодзи.`,
      system_instruction:
        'Ты точный фармацевтический справочник приложения Aptechka. Определяй реальные дозировки, формы выпуска и меры приёма по названию лекарства или народного средства. Пиши просто и понятно, без эмодзи.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MEDICATION_LOOKUP_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{}';
    res.json(JSON.parse(raw));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка определения препарата';
    res.status(502).json({ error: message });
  }
});

// Granular Relative Sharing Store (persisted in temp JSON file for cross-tab/device access)
const SHARE_STORE_PATH = path.join(os.tmpdir(), 'aptechka-relative-shares.json');
type StoredShareMap = Record<string, Record<string, unknown>>;

function loadShareStore(): StoredShareMap {
  try {
    if (fs.existsSync(SHARE_STORE_PATH)) {
      const raw = fs.readFileSync(SHARE_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as StoredShareMap;
    }
  } catch {
    // ignore corrupted file
  }
  return {};
}

function saveShareStore(store: StoredShareMap): void {
  try {
    fs.writeFileSync(SHARE_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // ignore disk errors
  }
}

const relativeShareStore: StoredShareMap = loadShareStore();

app.post('/api/share/publish', (req, res) => {
  const snapshot = req.body?.snapshot;
  const code = typeof snapshot?.invite_code === 'string' ? snapshot.invite_code.trim().toUpperCase() : '';
  if (!code || !/^APT-[A-Z0-9-]{4,20}$/.test(code)) {
    res.status(400).json({ error: 'Некорректный код доступа.' });
    return;
  }
  relativeShareStore[code] = {
    ...snapshot,
    invite_code: code,
    updated_at: new Date().toISOString(),
  };
  saveShareStore(relativeShareStore);
  res.json({ ok: true, invite_code: code });
});

app.get('/api/share/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const snapshot = relativeShareStore[code];
  if (!snapshot) {
    res.status(404).json({ error: 'Код доступа не найден или был отозван владельцем.' });
    return;
  }
  res.json({ snapshot });
});

app.post('/api/share/:code/update', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const snapshot = relativeShareStore[code] as Record<string, unknown> | undefined;
  if (!snapshot) {
    res.status(404).json({ error: 'Профиль по этому коду не найден.' });
    return;
  }

  const section = typeof req.body?.section === 'string' ? req.body.section : '';
  const payload = req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {};
  const perms = (snapshot.permissions || {}) as Record<string, string>;

  if (!['schedule', 'pharmacy', 'courses', 'health'].includes(section)) {
    res.status(400).json({ error: 'Неизвестный раздел.' });
    return;
  }
  if (perms[section] !== 'edit') {
    res.status(403).json({ error: 'Владелец открыл этот раздел только для просмотра.' });
    return;
  }

  if (section === 'schedule' && payload.intake_log) {
    const logs = Array.isArray(snapshot.intake_logs) ? [...snapshot.intake_logs] : [];
    logs.push(payload.intake_log);
    snapshot.intake_logs = logs.slice(-80);
  } else if (section === 'pharmacy' && typeof payload.medication_id === 'string' && typeof payload.delta === 'number') {
    const meds = Array.isArray(snapshot.medications) ? snapshot.medications : [];
    snapshot.medications = meds.map((m: Record<string, unknown>) =>
      m.id === payload.medication_id
        ? { ...m, quantity_current: Math.max(0, Number(m.quantity_current || 0) + Number(payload.delta)) }
        : m,
    );
  } else if (section === 'courses' && typeof payload.course_id === 'string' && typeof payload.is_active === 'boolean') {
    const courses = Array.isArray(snapshot.courses) ? snapshot.courses : [];
    snapshot.courses = courses.map((c: Record<string, unknown>) =>
      c.id === payload.course_id ? { ...c, is_active: payload.is_active } : c,
    );
  } else if (section === 'health' && payload.diary_entry) {
    const diary = Array.isArray(snapshot.health_diary) ? [...snapshot.health_diary] : [];
    diary.unshift(payload.diary_entry);
    snapshot.health_diary = diary.slice(0, 40);
  }

  snapshot.updated_at = new Date().toISOString();
  relativeShareStore[code] = snapshot;
  saveShareStore(relativeShareStore);
  res.json({ ok: true, snapshot });
});

// ============================================================================
// Medication Real Internet Photo Search + AI Packaging Design Fallback
// ============================================================================
const MED_IMAGE_CACHE_PATH = path.join(os.tmpdir(), 'aptechka-med-images-cache.json');
type MedImageCacheEntry = {
  photoUrl?: string;
  source: 'internet' | 'ai_generated';
  aiPalette?: { primaryColor: string; accentColor: string; subtitle: string };
  cachedAt: string;
};

function loadMedImageCache(): Record<string, MedImageCacheEntry> {
  try {
    if (fs.existsSync(MED_IMAGE_CACHE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MED_IMAGE_CACHE_PATH, 'utf8'));
      if (parsed && typeof parsed === 'object') return parsed as Record<string, MedImageCacheEntry>;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveMedImageCache(cache: Record<string, MedImageCacheEntry>): void {
  try {
    fs.writeFileSync(MED_IMAGE_CACHE_PATH, JSON.stringify(cache), 'utf8');
  } catch {
    // ignore
  }
}

const medImageCache = loadMedImageCache();

function isGoodMedicationPhotoTitle(title: string): boolean {
  const lower = title.toLowerCase();
  if (!/\.(jpg|jpeg|png|webp)$/i.test(lower)) return false;
  const banned = [
    'structure',
    'formula',
    'skeletal',
    'molecule',
    '3d-balls',
    'ball-and-stick',
    'synthesis',
    'pathway',
    'diagram',
    'chart',
    'graph',
    'logo',
    'flag',
    'icon',
    'map',
    'portrait',
    'building',
    'factory',
    'hospital',
  ];
  return !banned.some((b) => lower.includes(b));
}

async function fetchImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'AptechkaApp/1.0 (https://aptechka.local)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 1500 || buf.length > 2_000_000) return null;
    const mime = contentType.split(';')[0].trim();
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function searchWikimediaMedicationPhoto(queries: string[]): Promise<string | null> {
  for (const q of queries) {
    const clean = q.trim();
    if (clean.length < 3) continue;
    try {
      const searchTerm = `${clean} tablets OR capsules OR box OR bottle OR medicine OR упаковка`;
      const apiUrl =
        'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6' +
        `&gsrsearch=${encodeURIComponent(searchTerm)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=360&format=json`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(apiUrl, {
        headers: { 'User-Agent': 'AptechkaApp/1.0 (https://aptechka.local)' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        query?: {
          pages?: Record<
            string,
            { title?: string; imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }> }
          >;
        };
      };
      const pages = Object.values(json.query?.pages || {});
      for (const p of pages) {
        const title = p.title || '';
        const info = p.imageinfo?.[0];
        if (!info || !isGoodMedicationPhotoTitle(title)) continue;
        const imgUrl = info.thumburl || info.url;
        if (!imgUrl) continue;
        const dataUrl = await fetchImageAsDataUrl(imgUrl);
        if (dataUrl) return dataUrl;
      }
    } catch {
      // try next query
    }
  }
  return null;
}

app.post('/api/medications/image', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
  const inn = typeof req.body?.inn === 'string' ? req.body.inn.trim().slice(0, 100) : '';
  const dosage = typeof req.body?.dosage === 'string' ? req.body.dosage.trim().slice(0, 40) : '';
  if (!name) {
    res.status(400).json({ error: 'Укажите название препарата.' });
    return;
  }

  const cacheKey = `${name.toLowerCase()}__${inn.toLowerCase()}`;
  const cached = medImageCache[cacheKey];
  if (cached) {
    res.json(cached);
    return;
  }

  // 1. Try real internet photo search on Wikimedia Commons (Russian brand + Latin INN)
  const latinMatch = inn.match(/\(([A-Za-z][A-Za-z\s-]{2,40})\)/);
  const queries = [name, latinMatch ? latinMatch[1] : '', inn.split('(')[0].trim()].filter(Boolean);
  const internetDataUrl = await searchWikimediaMedicationPhoto(queries);
  if (internetDataUrl) {
    const entry: MedImageCacheEntry = {
      photoUrl: internetDataUrl,
      source: 'internet',
      cachedAt: new Date().toISOString(),
    };
    medImageCache[cacheKey] = entry;
    saveMedImageCache(medImageCache);
    res.json(entry);
    return;
  }

  // 2. Fallback: ask Gemini (free-tier gemini-helium) for authentic packaging color & subtitle
  let aiPalette = {
    primaryColor: '#1D4ED8',
    accentColor: '#0EA5E9',
    subtitle: inn || dosage || 'Аптечный препарат',
  };
  const ai = getAiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Подбери узнаваемые фирменные цвета реальной аптечной упаковки для препарата «${name}» (${dosage}, МНН: ${inn || 'не указано'}). Верни JSON: primaryColor (основной насыщенный HEX цвет коробки/этикетки), accentColor (дополнительный HEX цвет полосы), subtitle (короткая подпись до 20 символов на русском, например "Таблетки 500 мг" или "Сироп от кашля").`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              primaryColor: { type: 'string' },
              accentColor: { type: 'string' },
              subtitle: { type: 'string' },
            },
            required: ['primaryColor', 'accentColor', 'subtitle'],
          },
        },
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<typeof aiPalette>;
      if (parsed.primaryColor && /^#[0-9A-Fa-f]{6}$/.test(parsed.primaryColor)) {
        aiPalette.primaryColor = parsed.primaryColor;
      }
      if (parsed.accentColor && /^#[0-9A-Fa-f]{6}$/.test(parsed.accentColor)) {
        aiPalette.accentColor = parsed.accentColor;
      }
      if (parsed.subtitle && typeof parsed.subtitle === 'string') {
        aiPalette.subtitle = parsed.subtitle.slice(0, 24);
      }
    } catch {
      // use default palette
    }
  }

  const entry: MedImageCacheEntry = {
    source: 'ai_generated',
    aiPalette,
    cachedAt: new Date().toISOString(),
  };
  medImageCache[cacheKey] = entry;
  saveMedImageCache(medImageCache);
  res.json(entry);
});

// ============================================================================
// Automatic Safe-Folder Filesystem Backups (Dedicated folder, NEVER Downloads)
// ============================================================================
const SAFE_BACKUP_DIR = path.join(os.homedir(), '.aptechka-backups');
const SAFE_BACKUP_FILENAME_RE = /^aptechka-[a-z0-9_-]+\.json$/i;

function ensureSafeBackupDir(): string {
  if (!fs.existsSync(SAFE_BACKUP_DIR)) {
    fs.mkdirSync(SAFE_BACKUP_DIR, { recursive: true, mode: 0o700 });
  }
  return SAFE_BACKUP_DIR;
}

function listSafeBackupFiles() {
  const dir = ensureSafeBackupDir();
  const names = fs.readdirSync(dir).filter((f) => SAFE_BACKUP_FILENAME_RE.test(f));
  return names
    .map((name) => {
      const fullPath = path.join(dir, name);
      const stat = fs.statSync(fullPath);
      return {
        name,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        path: fullPath,
      };
    })
    .sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1));
}

app.post('/api/backup/auto', (req, res) => {
  try {
    const jsonText = typeof req.body?.jsonText === 'string' ? req.body.jsonText : '';
    if (!jsonText || jsonText.length < 20) {
      res.status(400).json({ error: 'Пустой снимок данных для автобэкапа.' });
      return;
    }
    // Validate JSON before saving
    JSON.parse(jsonText);

    const dir = ensureSafeBackupDir();
    const latestFileName = 'aptechka-autobackup-latest.json';
    const latestFilePath = path.join(dir, latestFileName);
    fs.writeFileSync(latestFilePath, jsonText, { encoding: 'utf8', mode: 0o600 });

    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const dailyFileName = `aptechka-backup-${yyyy}-${mm}-${dd}.json`;
    const dailyFilePath = path.join(dir, dailyFileName);
    fs.writeFileSync(dailyFilePath, jsonText, { encoding: 'utf8', mode: 0o600 });

    // Retain the latest 10 daily archives to keep disk tidy
    const allFiles = listSafeBackupFiles();
    const dailyFiles = allFiles.filter((f) => f.name.startsWith('aptechka-backup-'));
    for (const stale of dailyFiles.slice(10)) {
      try {
        fs.unlinkSync(stale.path);
      } catch {
        // ignore
      }
    }

    const updatedFiles = listSafeBackupFiles();
    const latestStat = fs.statSync(latestFilePath);
    res.json({
      ok: true,
      folderPath: dir,
      latestFilePath,
      latestFileName,
      savedAt: latestStat.mtime.toISOString(),
      sizeBytes: latestStat.size,
      files: updatedFiles,
      locationKind: 'safe_server_folder',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка сохранения автобэкапа';
    res.status(500).json({ error: message });
  }
});

app.get('/api/backup/status', (_req, res) => {
  try {
    const dir = ensureSafeBackupDir();
    const files = listSafeBackupFiles();
    const latest = files.find((f) => f.name === 'aptechka-autobackup-latest.json') || files[0];
    res.json({
      ok: true,
      folderPath: dir,
      latestFilePath: latest?.path || path.join(dir, 'aptechka-autobackup-latest.json'),
      latestFileName: latest?.name || 'aptechka-autobackup-latest.json',
      savedAt: latest?.modifiedAt || '',
      sizeBytes: latest?.sizeBytes || 0,
      files,
      locationKind: 'safe_server_folder',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Не удалось прочитать папку автобэкапов';
    res.status(500).json({ error: message });
  }
});

app.get('/api/backup/file/:name', (req, res) => {
  const name = String(req.params.name || '').trim();
  if (!SAFE_BACKUP_FILENAME_RE.test(name)) {
    res.status(400).json({ error: 'Недопустимое имя файла резервной копии.' });
    return;
  }
  const dir = ensureSafeBackupDir();
  const fullPath = path.join(dir, name);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Файл резервной копии не найден.' });
    return;
  }
  res.type('application/json').send(fs.readFileSync(fullPath, 'utf8'));
});

app.post('/api/backup/open-folder', (_req, res) => {
  const dir = ensureSafeBackupDir();
  const files = listSafeBackupFiles();
  let openedExternally = false;

  // Attempt native desktop file manager launch only when a GUI session exists
  const hasGui =
    process.platform === 'darwin' ||
    process.platform === 'win32' ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

  if (hasGui) {
    const cmd =
      process.platform === 'darwin'
        ? 'open'
        : process.platform === 'win32'
          ? 'explorer.exe'
          : 'xdg-open';
    try {
      execFile(cmd, [dir], { timeout: 2000 }, () => {
        // non-blocking desktop open
      });
      openedExternally = true;
    } catch {
      openedExternally = false;
    }
  }

  res.json({
    ok: true,
    openedExternally,
    folderPath: dir,
    files,
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aptetchka server running on http://localhost:${PORT}`);
  });
}

startServer();
