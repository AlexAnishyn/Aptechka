import 'dotenv/config';
import express from 'express';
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
        'Ты заботливый медицинский помощник приложения «Аптечка» для пожилых людей и их близких. ЖЁСТКИЕ ПРАВИЛА:\n' +
        '1. Никогда не ставь диагнозы и не отменяй самостоятельно назначения лечащего врача.\n' +
        '2. Отвечай простым, уважительным, спокойным русским языком, короткими абзацами, без сложных терминов и БЕЗ ЭМОДЗИ.\n' +
        '3. Опирайся на переданный список домашних лекарств (с МНН), активных курсов и аллергий пациента.\n' +
        '4. Если есть совпадение по МНН или известное взаимодействие с едой/алкоголем/другими препаратами — явно и спокойно предупреди.\n' +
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
