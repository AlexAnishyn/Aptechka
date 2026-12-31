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

// Fast free-tier Gemini model (~0.8-1.2s response time instead of 60-150s)
const FAST_AI_MODEL = 'gemini-3.5-flash-lite';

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
          name: { type: 'string', description: 'Торговое название препарата или народного средства' },
          inn: { type: 'string', description: 'МНН на русском и латыни' },
          category: { type: 'string', enum: ['medication', 'natural_remedy'] },
          dosage: { type: 'string', description: 'Дозировка, например 500 мг' },
          dosage_options: {
            type: 'array',
            items: { type: 'string' },
            description: '2-4 распространённые дозировки этого средства',
          },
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
          available_forms: {
            type: 'array',
            items: {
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
            description: 'Все реальные аптечные формы выпуска этого средства (начиная с form_type)',
          },
          suggested_color: { type: 'string', description: 'HEX цвет таблетки или упаковки' },
          quantity_in_pack: { type: 'integer' },
          unit: { type: 'string', description: 'табл., капс., мл, доз, шт., пак., стак.' },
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
          'available_forms',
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

const CLINICAL_EXPERT_BASE =
  'Ты высококвалифицированный врач-эксперт, клинический фармаколог и специалист по доказательной медицине с глубокими знаниями терапии, кардиологии, эндокринологии, гастроэнтерологии, неврологии, фармакокинетики, лекарственных взаимодействий (включая CYP450, НПВС, антикоагулянты, статины, антигипертензивные препараты, фитотерапию, травы и продукты питания), дозировок, форм выпуска и классификации МКБ-10. ' +
  'Ты работаешь как персональный медицинский советник в приложении Aptechka: опираешься на строгую доказательную медицину, но объясняешь всё спокойным, тёплым, кристально понятным русским языком без лишнего канцелярита и БЕЗ ЭМОДЗИ.';

const TTS_VOICE_PRESETS: Record<string, { voice: string; style: string; fallbackVoice?: string }> = {
  kore_warm: {
    voice: 'Kore',
    style: 'Warm, caring, clear Russian female nurse speaking kindly and patiently',
  },
  zephyr_soft: {
    voice: 'Zephyr',
    style: 'Gentle, light, reassuring Russian female assistant with soft natural intonation',
  },
  aoede_velvet: {
    voice: 'Aoede',
    fallbackVoice: 'Kore',
    style: 'Velvety, expressive, warm mezzo-soprano Russian female voice with calm, melodic clarity',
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
    model: FAST_AI_MODEL,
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
      error: 'Сервис распознавания временно недоступен.',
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
      text: 'Распознай лекарственный препарат или народное/травяное средство по фото (или серии кадров с разных сторон коробки/блистера/баночки). Объедини название, действующее вещество (МНН), категорию (medication или natural_remedy), текущую форму (form_type), ВСЕ реальные доступные формы выпуска этого средства (available_forms, 2–4 варианта), дозировку и популярные дозировки (dosage_options), количество в упаковке и срок годности (YYYY-MM-DD, если виден, иначе пустая строка). Ответь строго в JSON по схеме на русском языке. Без эмодзи.',
    });

    const interaction = await ai.interactions.create({
      model: FAST_AI_MODEL,
      input: inputParts,
      system_instruction:
        `${CLINICAL_EXPERT_BASE} Твоя задача — точно распознать лекарство или натуральное/травяное средство на упаковке/блистере, указать корректное МНН (на русском и латыни), реальную форму выпуска, список доступных форм выпуска (available_forms), дозировку и клинически точную, но простую памятку из 4 блоков.`,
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
      error: 'Сервис распознавания рецептов временно недоступен.',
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
      model: FAST_AI_MODEL,
      input: [
        { type: 'image', mime_type: mimeType, data: base64 },
        {
          type: 'text',
          text: 'Распознай бумажный врачебный рецепт. Расшифруй врачебные сокращения (1т х 2р/д, после еды, №30, 7 дн., латиницу и кириллицу). Если почерк или цифра нечёткие, поставь confidence ниже 0.85 и укажи в uncertainty_note, что именно нужно перепроверить пациенту. Укажи safety_warnings при дублировании МНН или взаимодействиях. Ответь строго в JSON по схеме.',
        },
      ],
      system_instruction:
        `${CLINICAL_EXPERT_BASE} Твоя задача — экспертно расшифровать врачебный рецепт (включая латинские сокращения, дозировки и схемы приёма), проверить дублирование МНН и межлекарственные взаимодействия. Никогда не выдумывай невидимые назначения; помечай любые сомнительные цифры и названия низким confidence (<0.85).`,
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
      error: 'Сервис помощника временно недоступен.',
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
      model: FAST_AI_MODEL,
      input: prompt,
      system_instruction:
        `${CLINICAL_EXPERT_BASE}\n` +
        'ГЛАВНЫЕ ПРАВИЛА ПОМОЩНИКА:\n' +
        '1. ТЫ ОТВЕЧАЕШЬ НА АБСОЛЮТНО ЛЮБЫЕ ВОПРОСЫ ПОЛЬЗОВАТЕЛЯ: бытовые, кулинарные, научные, исторические, технические, математические, повседневные советы, объяснения понятий — так же свободно, точно и дружелюбно, как универсальный умный помощник. На немедицинские вопросы отвечай прямо и по делу, БЕЗ навязанных фраз про «обратитесь к врачу».\n' +
        '2. В вопросах медицины, здоровья, лекарств, анализов, симптомов, расписания и домашней аптечки ты остаёшься глубоким врачом-экспертом и клиническим фармакологом: давай точные, научно обоснованные, практичные ответы, но не отменяй самостоятельно базовую терапию врача и не ставь окончательный диагноз без очного осмотра.\n' +
        '3. Всегда внимательно проверяй переданный живой контекст пользователя: текущее время, сколько приёмов уже выпито и сколько осталось на сегодня, активные курсы (включая народные средства и напитки), домашнюю аптечку (остатки и сроки годности), профиль (возраст, пол, вес, особенности здоровья, аллергии) и недавние замеры давления/пульса/температуры.\n' +
        '4. Проверяй межлекарственные взаимодействия, дублирование МНН, влияние еды, напитков и трав на всасывание препаратов и предлагай безопасный интервал приёма.\n' +
        '5. При красных флагах (боль или сдавливание в груди, одышка, отёк лица/горла, давление выше 180/110, внезапная слабость/онемение, потеря сознания) первым предложением чётко рекомендуй срочно вызвать скорую помощь (103 / 112).\n' +
        '6. Отвечай спокойным, ясным, живым русским языком, короткими абзацами, БЕЗ ЭМОДЗИ, БЕЗ markdown-звёздочек (**) и НИКОГДА не упоминай слова «ИИ», «искусственный интеллект», «нейросеть», «алгоритм» или «языковая модель».',
      store: false,
    });

    const answer = interaction.output_text?.trim() || 'Не удалось сформировать ответ. Попробуйте переформулировать вопрос.';
    res.json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка обращения к помощнику';
    res.status(502).json({ error: message });
  }
});

const VOICE_ASSISTANT_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['none', 'take_dose', 'take_period', 'snooze_dose', 'prn_take', 'log_vital', 'navigate'],
    },
    dose_key: { type: 'string' },
    period: { type: 'string', enum: ['morning', 'day', 'evening', 'night'] },
    medication_id: { type: 'string' },
    dose_amount: { type: 'number' },
    vital: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['bp', 'spo2', 'temp'] },
        value_primary: { type: 'number' },
        value_secondary: { type: 'number' },
        pulse: { type: 'number' },
      },
      required: ['type', 'value_primary'],
    },
    nav_target: {
      type: 'string',
      enum: ['today', 'pharmacy', 'recipes', 'card', 'assistant', 'settings', 'alarm', 'quick_add'],
    },
    title: { type: 'string', description: 'Короткий заголовок карточки ответа (2-5 слов, без эмодзи)' },
    answer: { type: 'string', description: 'Понятный полный ответ на русском для экрана (без эмодзи и без markdown-звёздочек)' },
    spoken_answer: { type: 'string', description: 'Краткая естественная фраза на русском для озвучки голосом (1-3 предложения, без списков и символов)' },
    has_warning: { type: 'boolean' },
  },
  required: ['action', 'title', 'answer', 'spoken_answer', 'has_warning'],
};

app.post('/api/ai/voice-assistant', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Голосовой помощник временно недоступен.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim().slice(0, 600) : '';
    const currentTime = typeof req.body?.currentTime === 'string' ? req.body.currentTime.trim() : '';
    const todaySchedule = Array.isArray(req.body?.todaySchedule) ? req.body.todaySchedule.slice(0, 40) : [];
    const pharmacyMeds = Array.isArray(req.body?.pharmacyMeds) ? req.body.pharmacyMeds.slice(0, 60) : [];
    const contextSummary = typeof req.body?.contextSummary === 'string' ? req.body.contextSummary.slice(0, 6000) : '';

    if (!transcript) {
      res.status(400).json({ error: 'Пустая голосовая фраза.' });
      return;
    }

    const prompt = `Текущее локальное время: ${currentTime || 'не указано'}

Сегодняшний график приёма (JSON):
${JSON.stringify(todaySchedule)}

Домашняя аптечка (JSON):
${JSON.stringify(pharmacyMeds)}

Полный контекст пользователя:
${contextSummary}

Голосовая фраза пользователя: «${transcript}»`;

    const interaction = await ai.interactions.create({
      model: FAST_AI_MODEL,
      input: prompt,
      system_instruction:
        `${CLINICAL_EXPERT_BASE}\n` +
        'Ты голосовой помощник приложения Aptechka. Ты одновременно:\n' +
        'А) ВЫПОЛНЯЕШЬ ГОЛОСОВЫЕ КОМАНДЫ В ПРИЛОЖЕНИИ (возвращая точный action и ID из переданного JSON):\n' +
        '- Если пользователь говорит, что принял/выпил/съел/закапал конкретное лекарство из сегодняшнего графика (в том числе по описанию, например «выпил таблетку от давления» -> найди соответствующий непринятый препарат в todaySchedule), верни action="take_dose" и точный dose_key из todaySchedule.\n' +
        '- Если пользователь говорит, что принял все утренние/дневные/вечерние/ночные приёмы, верни action="take_period" и period ("morning"|"day"|"evening"|"night").\n' +
        '- Если пользователь просит отложить/перенести/напомнить позже по конкретному препарату, верни action="snooze_dose" и точный dose_key из todaySchedule.\n' +
        '- Если пользователь говорит, что выпил/принял лекарство из аптечки вне расписания (например «выпил 2 таблетки парацетамола», «пшикнул називин 2 раза»), верни action="prn_take", точный medication_id из pharmacyMeds и dose_amount (число).\n' +
        '- Если пользователь диктует показатели здоровья (давление, пульс, кислород/сатурация, температура), верни action="log_vital" и заполненный объект vital.\n' +
        '- Если пользователь просит открыть раздел (аптечка, курсы, здоровье, помощник, настройки, будильник, добавить лекарство), верни action="navigate" и nav_target.\n' +
        'Б) ТОЧНО ОТВЕЧАЕШЬ НА ВОПРОСЫ О РАСПИСАНИИ И АПТЕЧКЕ (action="none"):\n' +
        '- Если спрашивают «сколько осталось принять / выпить / что ещё на сегодня / ближайший приём», посчитай СТРОГО по todaySchedule записи со status !== "taken", назови точное количество, препараты и время!\n' +
        '- Если спрашивают про остатки/запасы/просроченные в аптечке, проверь pharmacyMeds.\n' +
        'В) ОТВЕЧАЕШЬ НА АБСОЛЮТНО ЛЮБЫЕ ВОПРОСЫ (action="none"):\n' +
        '- Бытовые, кулинарные, научные, исторические, арифметические, житейские — отвечай точно, по делу и дружелюбно БЕЗ навязанных медицинских оговорок.\n' +
        '- Медицинские, про симптомы, совместимость, питание, лекарства — отвечай как первоклассный врач и клинический фармаколог с учётом всего контекста пациента.\n' +
        'ФОРМАТ: Строго JSON по схеме. Без эмодзи, без markdown-звёздочек (**), без слов «ИИ/нейросеть/алгоритм». Поле spoken_answer сделай коротким и естественным для прослушивания вслух.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: VOICE_ASSISTANT_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(raw);
    res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка обработки голосовой команды';
    res.status(502).json({ error: message });
  }
});

const ttsMemoryCache = new Map<string, { audioBase64: string; mimeType: string }>();
const TTS_CACHE_MAX = 120;

app.post('/api/ai/tts', async (req, res) => {
  if (!audioAi) {
    res.status(503).json({ error: 'Голосовой сервис временно недоступен.', code: 'AI_UNAVAILABLE' });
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

    const cacheKey = `${presetKey}|${Math.round(speechRate * 10)}|${text}`;
    const cached = ttsMemoryCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const preset = TTS_VOICE_PRESETS[presetKey] || TTS_VOICE_PRESETS.kore_warm;
    const paceCue =
      speechRate <= 0.9
        ? 'Speak slowly and unhurriedly with clear pauses.'
        : speechRate >= 1.1
          ? 'Speak at a brisk, natural conversational pace.'
          : 'Speak at a comfortable, clear natural pace.';

    const synthesizeWithVoice = async (voiceName: string) =>
      audioAi.interactions.create({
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
              voice: voiceName,
            },
          ],
        },
        store: false,
      });

    let interaction;
    try {
      interaction = await synthesizeWithVoice(preset.voice);
    } catch (firstErr) {
      if (preset.fallbackVoice) {
        interaction = await synthesizeWithVoice(preset.fallbackVoice);
      } else {
        throw firstErr;
      }
    }

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Не удалось синтезировать речь.' });
      return;
    }

    const payload = {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
    if (ttsMemoryCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsMemoryCache.keys().next().value;
      if (oldestKey) ttsMemoryCache.delete(oldestKey);
    }
    ttsMemoryCache.set(cacheKey, payload);
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка синтеза речи';
    res.status(502).json({ error: message });
  }
});

app.post('/api/ai/extract-diagnoses', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Используется локальное распознавание.',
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
        text ? `Текст от пациента (может содержать речевые оговорки, нечёткое произношение или ошибки диктовки) или из врачебного документа:\n${text}\n\n` : ''
      }Экспертно расшифруй и извлеки ВСЕ упомянутые заболевания и диагнозы — даже если пациент продиктовал их с ошибками, искажениями, бытовыми названиями или сокращениями (например: «гипиртания фтарой степени» -> «Артериальная гипертензия II ст.» I10; «астиахандроз» -> «Остеохондроз позвоночника» M42; «сахарны деабет» -> «Сахарный диабет 2 типа» E11; «пилонефрит» -> «Хронический пиелонефрит» N18; «асма» -> «Бронхиальная астма» J45; «халицистит» -> «Хронический холецистит» K81). Нормализуй названия в точные российские клинические диагнозы, подбери код МКБ-10, статус (chronic, active, remission, past), аллергии и врача. Ответь строго в JSON по схеме на русском языке без эмодзи.`,
    });

    const interaction = await ai.interactions.create({
      model: FAST_AI_MODEL,
      input: inputParts,
      system_instruction:
        `${CLINICAL_EXPERT_BASE} Ты мастер клинического кодирования МКБ-10 и расшифровки устной диктовки пациентов. Всегда восстанавливай правильные медицинские термины даже при сильных фонетических искажениях, опечатках или разговорных описаниях, но не выдумывай болезни, которых нет в исходном сообщении.`,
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
    res.status(503).json({ error: 'Распознавание речи временно недоступно.', code: 'AI_UNAVAILABLE' });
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
          text: 'Ты эксперт по медицинской транскрибации на русском языке. Точно расшифруй речь пациента и мягко исправляй оговорки или искажения в медицинских диагнозах (гипертония, артериальная гипертензия, остеохондроз, сахарный диабет, бронхиальная астма, гастрит, пиелонефрит, панкреатит, холецистит, гипотиреоз, аритмия, стенокардия, артроз, подагра, мигрень, варикоз, катаракта, глаукома) и названиях лекарств (Амлодипин, Кардиомагнил, Омепразол, Аторвастатин, Бисопролол, Парацетамол, Ибупрофен, Метформин, Конкор, Лозартан, Эутирокс), а показатели давления записывай цифрами (например: 135/85). Верни только чистый распознанный текст без пояснений.',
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
    name: { type: 'string', description: 'Каноническое название лекарства или натурального средства на русском языке' },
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
    available_forms: {
      type: 'array',
      items: {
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
      description: 'Все реальные доступные формы выпуска этого лекарства или средства (2-5 вариантов, первым идёт form_type)',
    },
    dosage: { type: 'string', description: 'Типовая дозировка, например 5 мг или 500 мг или 5 мл' },
    dosage_options: {
      type: 'array',
      items: { type: 'string' },
      description: 'Список распространённых дозировок (2-4 варианта)',
    },
    unit: { type: 'string', description: 'Единица измерения (табл., капс., кап., мл, доз, пак., стак., ст. л., нанес.)' },
    default_dose_amount: { type: 'number', description: 'Обычное количество на 1 приём (число)' },
    meal_relation: {
      type: 'string',
      enum: ['before_meal', 'with_meal', 'after_meal', 'anytime'],
    },
    suggested_color: { type: 'string', description: 'HEX цвет таблетки или упаковки' },
    quantity_in_pack: { type: 'integer', description: 'Обычное количество в упаковке' },
    indications: { type: 'string', description: 'Кратко от чего применяется' },
    preparation_note: { type: 'string', description: 'Способ приготовления/заваривания для народных средств или пустая строка' },
    matched_by_meaning: { type: 'boolean', description: 'true если пользователь ввёл симптом/описание по смыслу, а не точное название' },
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
    'available_forms',
    'dosage',
    'dosage_options',
    'unit',
    'default_dose_amount',
    'meal_relation',
    'suggested_color',
    'quantity_in_pack',
    'indications',
    'matched_by_meaning',
    'simple_guide',
  ],
};

const medLookupMemoryCache = new Map<string, Record<string, unknown>>();

async function fetchWikipediaMedicationFallback(query: string): Promise<Record<string, unknown> | null> {
  try {
    const searchUrl = `https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=3&format=json&utf8=1`;
    const searchRes = await fetch(searchUrl, {
      headers: { 'User-Agent': 'AptechkaHealthApp/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    const topTitle = searchData.query?.search?.[0]?.title;
    if (!topTitle) return null;

    const summaryUrl = `https://ru.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle)}`;
    const sumRes = await fetch(summaryUrl, {
      headers: { 'User-Agent': 'AptechkaHealthApp/1.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!sumRes.ok) return null;
    const sumData = (await sumRes.json()) as { title?: string; extract?: string; description?: string };
    const extract = (sumData.extract || '').trim();
    if (!extract) return null;

    const firstSentence = extract.split(/(?<=[.!?])\s+/)[0]?.slice(0, 220) || extract.slice(0, 220);
    const lower = `${query} ${extract}`.toLowerCase();
    const isNatural = /трав|растен|чай|настой|отвар|фито|мёд|мед|масло|семена|экстракт/.test(lower);
    const isPowder = /порош|креатин|протеин|саше|коллаген/.test(lower);
    const isCapsule = /капсул|омега|рыбий жир/.test(lower);
    const isDrops = /капл|настойк/.test(lower);
    const isSyrup = /сироп|раствор/.test(lower);
    const isOintment = /мазь|крем|гель/.test(lower);
    const isSpray = /спрей|аэрозол/.test(lower);

    const formType = isNatural
      ? 'infusion'
      : isPowder
        ? 'sachet'
        : isCapsule
          ? 'capsule'
          : isDrops
            ? 'drops'
            : isSyrup
              ? 'syrup'
              : isOintment
                ? 'ointment'
                : isSpray
                  ? 'spray'
                  : 'tablet_round';

    const unit =
      formType === 'sachet'
        ? 'порц.'
        : formType === 'capsule'
          ? 'капс.'
          : formType === 'drops'
            ? 'кап.'
            : formType === 'syrup'
              ? 'мл'
              : formType === 'ointment'
                ? 'нанес.'
                : formType === 'spray'
                  ? 'доз'
                  : formType === 'infusion'
                    ? 'стак.'
                    : 'табл.';

    const dosage =
      formType === 'sachet'
        ? '5 г'
        : formType === 'drops'
          ? '15 капель'
          : formType === 'syrup'
            ? '5 мл'
            : formType === 'ointment'
              ? 'тонкий слой'
              : formType === 'infusion'
                ? '1 чашка'
                : '500 мг';

    return {
      name: sumData.title || query,
      inn: sumData.description || sumData.title || query,
      category: isNatural ? 'natural_remedy' : 'medication',
      form_type: formType,
      available_forms:
        formType === 'sachet'
          ? ['sachet', 'capsule', 'tablet_round']
          : formType === 'capsule'
            ? ['capsule', 'tablet_round', 'tablet_oval']
            : formType === 'infusion'
              ? ['infusion', 'herbs', 'sachet']
              : [formType, 'tablet_oval', 'capsule'],
      dosage,
      dosage_options: [dosage],
      unit,
      default_dose_amount: formType === 'drops' ? 15 : formType === 'syrup' ? 5 : 1,
      meal_relation: 'after_meal',
      suggested_color: isNatural ? '#5A9E7D' : '#FFFFFF',
      quantity_in_pack: formType === 'sachet' ? 30 : 20,
      indications: firstSentence,
      preparation_note: isNatural ? 'Заваривать или принимать по инструкции, запивая тёплой водой.' : '',
      matched_by_meaning: false,
      simple_guide: {
        purpose: firstSentence,
        with_food: 'Принимайте согласно инструкции, запивая достаточным количеством чистой воды.',
        avoid: 'Не превышайте рекомендованную суточную дозу и учитывайте совместимость с другими средствами.',
        see_doctor: 'При необычной реакции или сомнениях по дозировке проконсультируйтесь с врачом.',
      },
    };
  } catch {
    return null;
  }
}

app.post('/api/ai/lookup-medication', async (req, res) => {
  const query = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
  if (!query || query.length < 2) {
    res.status(400).json({ error: 'Введите название препарата (минимум 2 символа).' });
    return;
  }

  const cacheKey = query.toLowerCase();
  const cached = medLookupMemoryCache.get(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const ai = getAiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: FAST_AI_MODEL,
        input: `Пользователь ввёл запрос для добавления в домашнюю аптечку: «${query}». Это может быть: (а) торговое или МНН название лекарства (возможно с опечаткой), (б) спортивная добавка или БАД (креатин, омега-3, коллаген, витамины), (в) народное/травяное средство или напиток (например: чай с мёдом, ромашка, семена льна, шиповник, чеснок), либо (г) описание по смыслу/симптому (например: «от головы», «от кашля», «от изжоги», «успокоительное на ночь», «от насморка»).
1. Если введено описание по смыслу — подбери наиболее стандартное, безопасное и популярное средство, запиши его понятное название в поле name и поставь matched_by_meaning = true. Если введено название лекарства, добавки или народного средства — нормализуй написание (исправь опечатки) в name и поставь matched_by_meaning = false.
2. Определи категорию (medication или natural_remedy), основную форму выпуска (form_type) и ОБЯЗАТЕЛЬНО перечисли все реальные доступные формы выпуска этого средства в available_forms (2–5 вариантов).
3. Укажи действующее вещество (МНН), типовую дозировку, 2–4 популярные дозировки (dosage_options), единицу измерения, обычное количество на 1 приём, отношение к еде, preparation_note (для народных средств) и клинически точную, понятную памятку (simple_guide). Ответь строго в JSON по схеме на русском языке, без эмодзи.`,
        system_instruction:
          `${CLINICAL_EXPERT_BASE} Ты интеллектуальный клинико-фармакологический справочник Aptechka. Ты отлично понимаешь аптечные препараты, БАДы, спортивные добавки и народные средства, исправляешь опечатки, понимаешь запросы по смыслу/симптомам и всегда указываешь все реальные доступные формы выпуска (available_forms) и дозировки.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MEDICATION_LOOKUP_SCHEMA,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      medLookupMemoryCache.set(cacheKey, parsed);
      res.json(parsed);
      return;
    } catch {
      // Fall back to open Russian Wikipedia API when Gemini quota is reached
    }
  }

  const wikiFallback = await fetchWikipediaMedicationFallback(query);
  if (wikiFallback) {
    medLookupMemoryCache.set(cacheKey, wikiFallback);
    res.json(wikiFallback);
    return;
  }

  res.status(503).json({
    error: 'Используется встроенный справочник.',
    code: 'AI_UNAVAILABLE',
  });
});

const HEALTH_PROFILE_INFERENCE_SCHEMA = {
  type: 'object',
  properties: {
    inferred_conditions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Аккуратное клиническое название особенности здоровья на русском языке' },
          icd_code: { type: 'string', description: 'Код МКБ-10 (например I10, E78, K29, E11)' },
          status: { type: 'string', enum: ['chronic', 'active', 'remission', 'past'] },
          notes: { type: 'string', description: 'Короткое бережное пояснение: по какому курсу определено и на что обратить внимание (без упоминания слов ИИ или алгоритм)' },
          inferred_from: { type: 'string', description: 'Название курса или лекарства, по которому сделан вывод' },
          confidence: { type: 'number' },
        },
        required: ['name', 'status', 'notes', 'inferred_from', 'confidence'],
      },
    },
    lifestyle_note_addition: {
      type: 'string',
      description: 'Краткая дополнительная заметка об образе жизни/регулярных народных средствах из расписания (или пустая строка)',
    },
    care_focus_summary: {
      type: 'string',
      description: '1 короткое спокойное предложение о главных направлениях наблюдения здоровья (без упоминания слов ИИ или алгоритм)',
    },
  },
  required: ['inferred_conditions'],
};

app.post('/api/ai/infer-health-profile', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Используется локальный анализ расписания.',
      code: 'AI_UNAVAILABLE',
    });
    return;
  }

  try {
    const coursesSummary = typeof req.body?.coursesSummary === 'string' ? req.body.coursesSummary.trim() : '';
    const diarySummary = typeof req.body?.diarySummary === 'string' ? req.body.diarySummary.trim() : '';
    const existingConditions = typeof req.body?.existingConditions === 'string' ? req.body.existingConditions.trim() : '';
    const profileSummary = typeof req.body?.profileSummary === 'string' ? req.body.profileSummary.trim() : '';

    if (!coursesSummary && !diarySummary) {
      res.json({ inferred_conditions: [], lifestyle_note_addition: '', care_focus_summary: '' });
      return;
    }

    const interaction = await ai.interactions.create({
      model: FAST_AI_MODEL,
      input: `Проанализируй активные курсы приёма и показатели здоровья пользователя, чтобы аккуратно дополнить его медицинскую карту (вкладку «Здоровье»).

Профиль пользователя:
${profileSummary || 'Не заполнен'}

Уже указанные особенности и диагнозы (НЕ ДУБЛИРУЙ их!):
${existingConditions || 'Пока не указаны'}

Активное расписание лекарств и народных средств:
${coursesSummary || 'Нет активных курсов'}

Недавние записи дневника самочувствия:
${diarySummary || 'Нет записей'}

ПРАВИЛА АККУРАТНОГО ЗАПОЛНЕНИЯ:
1. Предлагай ТОЛЬКО клинически очевидные, хорошо обоснованные направления наблюдения, прямо следующие из регулярных курсов (например: статины -> контроль холестерина / дислипидемия E78; ингибиторы протонной помпы -> чувствительный желудок / защита слизистой K29; антигипертензивные -> контроль давления / гипертензия I10; антиагреганты/антикоагулянты -> сердечно-сосудистая профилактика I25; метформин -> контроль сахара крови E11; левотироксин -> поддержка щитовидной железы E03; ингаляторы -> поддержка дыхания J45).
2. НЕ выдумывай тяжёлые диагнозы из случайных витаминов, обезболивающих или чаёв.
3. НЕ дублируй то, что уже есть в списке существующих диагнозов (ни по смыслу, ни по МКБ-10).
4. Формулируй бережно, уважительно, с пометкой в notes, по какому именно препарату сделано предположение и что его стоит подтвердить с врачом. НИКОГДА не используй в ответах слова «ИИ», «искусственный интеллект», «нейросеть» или «алгоритм».
5. Если в расписании есть регулярные народные средства (чай с мёдом, семена льна, травы), кратко отрази их в lifestyle_note_addition (только если этого ещё нет в профиле).
Ответь строго в JSON по схеме на русском языке без эмодзи.`,
      system_instruction:
        `${CLINICAL_EXPERT_BASE} Ты клинический аналитик медицинской карты Aptechka. Твоя задача — деликатно и профессионально структурировать направления здоровья на основе действующих курсов приёма, не допуская дубликатов и гипердиагностики.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: HEALTH_PROFILE_INFERENCE_SCHEMA,
      },
      store: false,
    });

    const raw = interaction.output_text?.trim() || '{"inferred_conditions":[]}';
    res.json(JSON.parse(raw));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка анализа медкарты';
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

function titleMatchesMedicationQuery(title: string, query: string): boolean {
  const normTitle = title.toLowerCase().replace(/ё/g, 'е');
  const tokens = query
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9]+/i)
    .filter((t) => t.length >= 4);
  if (tokens.length === 0) return false;
  return tokens.some((tok) => {
    const stem = tok.length >= 6 ? tok.slice(0, tok.length - 1) : tok;
    return normTitle.includes(stem);
  });
}

async function searchWikimediaMedicationPhoto(queries: string[]): Promise<string | null> {
  for (const q of queries) {
    const clean = q.trim();
    if (clean.length < 3) continue;
    try {
      const searchTerm = `"${clean}" (tablets OR capsules OR box OR bottle OR spray OR drops OR pack OR medicine OR упаковка)`;
      const apiUrl =
        'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6' +
        `&gsrsearch=${encodeURIComponent(searchTerm)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=400&format=json`;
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
        if (!titleMatchesMedicationQuery(title, clean)) continue;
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

const FORM_VISUAL_EN: Record<string, string> = {
  tablet_round: 'vibrant pharmaceutical cardboard medicine box beside a shiny silver foil blister pack with crisp round tablets',
  tablet_oval: 'vibrant pharmaceutical cardboard medicine box beside a shiny metallic blister strip of oval film-coated tablets',
  capsule: 'vibrant pharmacy cardboard carton box with glossy two-tone hard gelatin capsules in a metallic blister pack',
  effervescent: 'vibrant pharmacy cylindrical tube of effervescent tablets with colorful label and crisp lid',
  drops: 'amber glass dropper medicine bottle next to its vibrant colorful pharmacy carton box',
  syrup: 'rich amber glass pharmacy syrup bottle with measuring cup next to its colorful glossy medicine carton box',
  spray: 'sleek white and colored nasal or throat pharmacy spray bottle next to its vibrant cardboard box',
  ointment: 'glossy aluminum pharmacy cream ointment tube beside its crisp colorful medicine carton box',
  inhaler: 'modern colorful medical metered-dose inhaler beside its crisp pharmaceutical box',
  sachet: 'colorful pharmacy hot-drink medicine sachets arranged in front of their vibrant glossy box',
  ampoule: 'clear pharmaceutical glass ampoules in a tray beside their crisp colorful medicine carton box',
  patch: 'modern transdermal medical patches beside their clean colorful pharmacy box',
  herbs: 'vivid botanical apothecary craft pouch with fresh green medicinal herbs and blossoms',
  infusion: 'bright apothecary herbal tea box with dried chamomile flowers and glass cup of golden infusion',
  food_remedy: 'vibrant natural wellness jar with golden honey, fresh lemon slices, and green mint leaves',
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 999999;
}

async function buildMedicationPhotoPrompt(params: {
  name: string;
  inn: string;
  dosage: string;
  formType: string;
}): Promise<string> {
  const formDesc = FORM_VISUAL_EN[params.formType] || FORM_VISUAL_EN.tablet_round;
  const baseStyle =
    'commercial pharmacy catalog studio product photography, rich vivid saturated colors, high color vibrancy, crisp glossy packaging design, bright clean light studio backdrop, sharp focus, realistic soft shadow, photorealistic, ultra detailed, no watermarks, no hands';

  const ai = getAiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: FAST_AI_MODEL,
        input: `Write ONE short English studio product photography prompt (max 32 words) depicting realistic European pharmacy packaging for "${params.name}" (${params.dosage || 'standard dose'}, INN: ${params.inn || 'N/A'}, form: ${params.formType}). Specify authentic recognizable vibrant saturated box colors, packaging shape, and pill/bottle visual. No quotes, no markdown, English only.`,
        store: false,
      });
      const refined = (interaction.output_text || '').replace(/[\r\n"`*]+/g, ' ').trim();
      if (refined.length >= 16 && refined.length <= 260) {
        return `${refined}, ${baseStyle}`;
      }
    } catch {
      // fall through to deterministic prompt
    }
  }

  const cleanLatin =
    params.inn.match(/\(([A-Za-z][A-Za-z\s-]{2,40})\)/)?.[1] ||
    params.name.replace(/[^A-Za-zА-Яа-яЁё0-9\s-]/g, '').trim();
  return `Studio photo of ${formDesc} for medicine ${cleanLatin} ${params.dosage || ''}, ${baseStyle}`.replace(/\s+/g, ' ').trim();
}

/**
 * Primary Open-Source Unlimited AI Image Generator (Zero API Key, No Quota):
 * Pollinations.ai FLUX open-source model.
 */
async function generateImageViaPollinationsFlux(prompt: string, seed: number): Promise<string | null> {
  const urls = [
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?model=flux&width=512&height=512&nologo=true&enhance=true&seed=${seed}`,
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=512&height=512&nologo=true&seed=${seed}`,
  ];

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 16_000);
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'AptechkaApp/2.0 (Open-Source Pharmacy Assistant)',
          Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) continue;
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/') || contentType.includes('svg')) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 3000 || buf.length > 3_500_000) continue;
      const mime = contentType.split(';')[0].trim();
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      // try next Pollinations variant
    }
  }
  return null;
}

/**
 * Secondary Open-Source Distributed Community GPU Generator (Zero API Key):
 * AI Horde (stablehorde.net) using public anonymous key `0000000000`.
 */
async function generateImageViaAiHorde(prompt: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const initTimer = setTimeout(() => controller.abort(), 5000);
    const createRes = await fetch('https://stablehorde.net/api/v2/generate/async', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: '0000000000',
        'Client-Agent': 'Aptechka:2.0:open-source',
      },
      body: JSON.stringify({
        prompt: `${prompt} ### blurry, washed out, pale, dark, watermark, ugly, deformed, text gibberish`,
        params: {
          width: 512,
          height: 512,
          steps: 18,
          cfg_scale: 7,
          n: 1,
        },
        nsfw: false,
        censor_nsfw: true,
        r2: true,
      }),
      signal: controller.signal,
    });
    clearTimeout(initTimer);
    if (!createRes.ok) return null;

    const created = (await createRes.json()) as { id?: string };
    if (!created.id) return null;

    const deadline = Date.now() + 12_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2200));
      const checkRes = await fetch(`https://stablehorde.net/api/v2/generate/check/${created.id}`, {
        headers: { 'Client-Agent': 'Aptechka:2.0:open-source' },
      });
      if (!checkRes.ok) break;
      const checkJson = (await checkRes.json()) as { done?: boolean; faulted?: boolean };
      if (checkJson.faulted) break;
      if (checkJson.done) {
        const statusRes = await fetch(`https://stablehorde.net/api/v2/generate/status/${created.id}`, {
          headers: { 'Client-Agent': 'Aptechka:2.0:open-source' },
        });
        if (!statusRes.ok) break;
        const statusJson = (await statusRes.json()) as {
          generations?: Array<{ img?: string }>;
        };
        const imgUrl = statusJson.generations?.[0]?.img;
        if (imgUrl && imgUrl.startsWith('http')) {
          return await fetchImageAsDataUrl(imgUrl);
        }
        break;
      }
    }
  } catch {
    // AI Horde unavailable or timed out
  }
  return null;
}

app.post('/api/medications/image', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
  const inn = typeof req.body?.inn === 'string' ? req.body.inn.trim().slice(0, 100) : '';
  const dosage = typeof req.body?.dosage === 'string' ? req.body.dosage.trim().slice(0, 40) : '';
  const formType = typeof req.body?.formType === 'string' ? req.body.formType.trim().slice(0, 32) : 'tablet_round';
  const forceRefresh = Boolean(req.body?.forceRefresh);

  if (!name) {
    res.status(400).json({ error: 'Укажите название препарата.' });
    return;
  }

  const cacheKey = `v3__${name.toLowerCase()}__${inn.toLowerCase()}__${dosage.toLowerCase()}__${formType}`;
  const cached = medImageCache[cacheKey];
  if (cached && cached.photoUrl && !forceRefresh) {
    res.json(cached);
    return;
  }

  // 1. Try real internet photo search on Wikimedia Commons (unless user explicitly requested AI refresh)
  if (!forceRefresh) {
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
  }

  // 2. Open-Source Unlimited AI Image Generation (Zero API Key): Pollinations FLUX -> AI Horde
  const prompt = await buildMedicationPhotoPrompt({ name, inn, dosage, formType });
  const seed = hashSeed(`${name}:${dosage}:${forceRefresh ? Date.now() : 'v2'}`);
  let generatedPhotoUrl = await generateImageViaPollinationsFlux(prompt, seed);
  if (!generatedPhotoUrl) {
    generatedPhotoUrl = await generateImageViaAiHorde(prompt);
  }

  if (generatedPhotoUrl) {
    const entry: MedImageCacheEntry = {
      photoUrl: generatedPhotoUrl,
      source: 'ai_generated',
      cachedAt: new Date().toISOString(),
    };
    medImageCache[cacheKey] = entry;
    saveMedImageCache(medImageCache);
    res.json(entry);
    return;
  }

  // 3. Offline / Instant Fallback: Vivid pharmaceutical palette for local 3D SVG package render
  let aiPalette = {
    primaryColor: '#1D4ED8',
    accentColor: '#06B6D4',
    subtitle: inn || dosage || 'Аптечный препарат',
  };
  const ai = getAiClient();
  if (ai) {
    try {
      const interaction = await ai.interactions.create({
        model: FAST_AI_MODEL,
        input: `Подбери яркие, сочные, насыщенные фирменные цвета реальной аптечной упаковки для препарата «${name}» (${dosage}, МНН: ${inn || 'не указано'}). Верни JSON: primaryColor (насыщенный яркий HEX цвет коробки), accentColor (сочный контрастный HEX цвет полосы), subtitle (короткая подпись до 20 символов на русском).`,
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
      // use default vivid palette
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
