/**
 * Pure Russian medical speech post-processing:
 * 1) Fuzzy phonetic / Levenshtein correction for commonly misheard drug names.
 * 2) Spoken Russian number & clinical vitals extraction (BP, pulse, temperature, blood sugar).
 */

const KNOWN_RUSSIAN_MEDS = [
  'Амлодипин',
  'Кардиомагнил',
  'Аторвастатин',
  'Розувастатин',
  'Омепразол',
  'Парацетамол',
  'Ибупрофен',
  'Бисопролол',
  'Конкор',
  'Метформин',
  'Лозартан',
  'Эналаприл',
  'Амоксиклав',
  'Синекод',
  'Нурофен',
  'Називин',
  'Спиронолактон',
  'Левотироксин',
  'Эутирокс',
  'Варфарин',
  'Клопидогрел',
  'Но-шпа',
  'Смекта',
  'Супрастин',
  'Корвалол',
  'Валидол',
  'Магне B6',
  'Аспирин',
  'Панкреатин',
  'Мезим',
  'Цитрамон',
  'Ингавирин',
  'Терафлю',
];

export function phoneticNormalizeRu(word: string): string {
  return word
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[ъь]/g, '')
    .replace(/о/g, 'а')
    .replace(/[еяы]/g, 'и')
    .replace(/ю/g, 'у')
    .replace(/б/g, 'п')
    .replace(/д/g, 'т')
    .replace(/з/g, 'с')
    .replace(/г/g, 'к')
    .replace(/в/g, 'ф')
    .replace(/[жщ]/g, 'ш')
    .replace(/(.)\1+/g, '$1')
    .replace(/[^а-яa-z0-9]/g, '');
}

const KNOWN_RUSSIAN_DIAGNOSIS_TERMS = [
  'гипертония',
  'гипертензия',
  'артериальная',
  'ишемическая',
  'стенокардия',
  'аритмия',
  'тахикардия',
  'фибрилляция',
  'мерцательная',
  'дислипидемия',
  'атеросклероз',
  'холестерин',
  'сахарный',
  'диабет',
  'гастрит',
  'рефлюкс',
  'эзофагит',
  'панкреатит',
  'холецистит',
  'гепатит',
  'колит',
  'гипотиреоз',
  'гипертиреоз',
  'тиреоидит',
  'щитовидная',
  'остеохондроз',
  'дорсопатия',
  'остеоартроз',
  'гонартроз',
  'артроз',
  'артрит',
  'подагра',
  'остеопороз',
  'бронхиальная',
  'астма',
  'бронхит',
  'пневмония',
  'гайморит',
  'синусит',
  'тонзиллит',
  'фарингит',
  'ларингит',
  'трахеит',
  'варикоз',
  'тромбофлебит',
  'пиелонефрит',
  'мочекаменная',
  'желчнокаменная',
  'цистит',
  'простатит',
  'мигрень',
  'невралгия',
  'радикулит',
  'глаукома',
  'катаракта',
  'анемия',
  'аллергия',
  'дерматит',
  'псориаз',
  'экзема',
  'поллиноз',
  'бессонница',
  'депрессия',
  'хронический',
  'хроническая',
  'острый',
  'острая',
  'ремиссия',
  'первой',
  'второй',
  'третьей',
  'степени',
];

const GARBLED_DIAGNOSIS_ALIASES: Record<string, string> = {
  гипиртания: 'гипертония',
  гипертания: 'гипертония',
  гипиртония: 'гипертония',
  гипиртензия: 'гипертензия',
  гипертэнзия: 'гипертензия',
  остиахандроз: 'остеохондроз',
  астиахандроз: 'остеохондроз',
  остиохондроз: 'остеохондроз',
  остиохондрос: 'остеохондроз',
  остеахандроз: 'остеохондроз',
  остихандроз: 'остеохондроз',
  деабет: 'диабет',
  диабэт: 'диабет',
  диабит: 'диабет',
  сахарны: 'сахарный',
  асма: 'астма',
  астмы: 'астма',
  бронхиальна: 'бронхиальная',
  гастрет: 'гастрит',
  гастрид: 'гастрит',
  гастритс: 'гастрит',
  пилонефрит: 'пиелонефрит',
  пиелонефрид: 'пиелонефрит',
  пелонефрит: 'пиелонефрит',
  панкрятит: 'панкреатит',
  панкреатид: 'панкреатит',
  халицистит: 'холецистит',
  холицистит: 'холецистит',
  халецистит: 'холецистит',
  стинокардия: 'стенокардия',
  тахикордия: 'тахикардия',
  аретмия: 'аритмия',
  гипатириоз: 'гипотиреоз',
  гипотириоз: 'гипотиреоз',
  гепотиреоз: 'гипотиреоз',
  атроз: 'артроз',
  артрос: 'артроз',
  артрид: 'артрит',
  подакра: 'подагра',
  мигрэнь: 'мигрень',
  варикос: 'варикоз',
  глаукама: 'глаукома',
  катарагта: 'катаракта',
  анимия: 'анемия',
  бронхид: 'бронхит',
  пнимония: 'пневмония',
  пневмания: 'пневмония',
  гайморид: 'гайморит',
  сенусит: 'синусит',
  цистид: 'цистит',
  невралгея: 'невралгия',
  радикулид: 'радикулит',
  псариаз: 'псориаз',
  алергия: 'аллергия',
  фтарой: 'второй',
  втарой: 'второй',
  первай: 'первой',
  третей: 'третьей',
  стипени: 'степени',
  степини: 'степени',
  хранический: 'хронический',
  храническая: 'хроническая',
  биссонница: 'бессонница',
  бесонница: 'бессонница',
};

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function correctDiagnosisSpeech(rawText: string): string {
  if (!rawText.trim()) return '';
  const tokens = rawText.split(/(\s+)/);

  return tokens
    .map((tok) => {
      const clean = tok.replace(/[.,!?;:()"«»]/g, '');
      if (clean.length < 4) return tok;
      const cleanLower = clean.toLowerCase();
      const punctuation = tok.slice(clean.length);

      if (GARBLED_DIAGNOSIS_ALIASES[cleanLower]) {
        return `${GARBLED_DIAGNOSIS_ALIASES[cleanLower]}${punctuation}`;
      }

      const phonTok = phoneticNormalizeRu(clean);
      if (phonTok.length < 4) return tok;

      let bestMatch: string | null = null;
      let bestScore = Infinity;

      for (const candidate of KNOWN_RUSSIAN_DIAGNOSIS_TERMS) {
        if (candidate === cleanLower) return tok;
        if (Math.abs(candidate.length - cleanLower.length) > 3) continue;

        const candPhon = phoneticNormalizeRu(candidate);
        const distPhon = levenshteinDistance(phonTok, candPhon);
        const distRaw = levenshteinDistance(cleanLower, candidate);

        const maxPhonAllowed =
          candPhon.length >= 10 ? 2 : candPhon.length >= 6 ? 1 : 1;
        const maxRawAllowed =
          candidate.length >= 10 ? 4 : candidate.length >= 7 ? 3 : 2;

        // Require first character similarity or very tight phonetic match to prevent false positives
        const sameStart = phonTok[0] === candPhon[0] || distPhon === 0;
        if (
          sameStart &&
          distPhon <= maxPhonAllowed &&
          distRaw <= maxRawAllowed &&
          distPhon < bestScore
        ) {
          bestScore = distPhon;
          bestMatch = candidate;
        }
      }

      if (!bestMatch) return tok;
      return `${bestMatch}${punctuation}`;
    })
    .join('');
}

export function correctMedicalSpeech(rawText: string, extraVocab: string[] = []): string {
  if (!rawText.trim()) return '';
  const vocab = Array.from(new Set([...KNOWN_RUSSIAN_MEDS, ...extraVocab.filter((v) => v.length >= 4)]));

  const tokens = rawText.split(/(\s+)/);
  return tokens
    .map((tok) => {
      const clean = tok.replace(/[.,!?;:()]/g, '');
      if (clean.length < 5) return tok;
      const cleanLower = clean.toLowerCase();
      const phonTok = phoneticNormalizeRu(clean);

      let bestMatch: string | null = null;
      let bestScore = Infinity;

      for (const candidate of vocab) {
        const candLower = candidate.toLowerCase();
        if (candLower === cleanLower) return tok; // exact match already
        if (Math.abs(candLower.length - cleanLower.length) > 3) continue;

        const distPhon = levenshteinDistance(phonTok, phoneticNormalizeRu(candidate));
        const distRaw = levenshteinDistance(cleanLower, candLower);
        const maxAllowed = candLower.length >= 8 ? 2 : 1;

        if (distPhon <= maxAllowed && distRaw <= maxAllowed + 1 && distPhon < bestScore) {
          bestScore = distPhon;
          bestMatch = candidate;
        }
      }

      if (!bestMatch) return tok;
      const punctuation = tok.slice(clean.length);
      return `${bestMatch}${punctuation}`;
    })
    .join('')
    .replace(/\b(\d+)\s*миллиграмм\w*/gi, '$1 мг')
    .replace(/\b(\d+)\s*таблетк\w*/gi, '$1 табл.');
}

const RU_HUNDREDS: Record<string, number> = {
  сто: 100,
  двести: 200,
};

const RU_TENS: Record<string, number> = {
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
};

const RU_ONES: Record<string, number> = {
  ноль: 0,
  один: 1,
  одна: 1,
  два: 2,
  две: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
};

export function replaceSpokenRussianNumbers(text: string): string {
  const words = text.toLowerCase().split(/\s+/);
  const out: string[] = [];
  let i = 0;

  while (i < words.length) {
    const w = words[i].replace(/[.,]/g, '');
    let total = 0;
    let consumed = 0;

    if (RU_HUNDREDS[w] !== undefined) {
      total += RU_HUNDREDS[w];
      consumed = 1;
      const w2 = words[i + 1]?.replace(/[.,]/g, '');
      if (w2 && RU_TENS[w2] !== undefined) {
        total += RU_TENS[w2];
        consumed = 2;
        const w3 = words[i + 2]?.replace(/[.,]/g, '');
        if (w3 && RU_ONES[w3] !== undefined && RU_ONES[w3] < 10) {
          total += RU_ONES[w3];
          consumed = 3;
        }
      } else if (w2 && RU_ONES[w2] !== undefined) {
        total += RU_ONES[w2];
        consumed = 2;
      }
    } else if (RU_TENS[w] !== undefined) {
      total += RU_TENS[w];
      consumed = 1;
      const w2 = words[i + 1]?.replace(/[.,]/g, '');
      if (w2 && RU_ONES[w2] !== undefined && RU_ONES[w2] < 10) {
        total += RU_ONES[w2];
        consumed = 2;
      }
    }

    if (consumed > 0) {
      out.push(String(total));
      i += consumed;
    } else {
      out.push(words[i]);
      i += 1;
    }
  }

  return out.join(' ');
}

export interface ParsedVoiceVitals {
  type: 'bp' | 'temp' | 'spo2' | 'symptom';
  value_primary?: number;
  value_secondary?: number;
  pulse?: number;
  note: string;
}

export function parseVoiceVitals(rawText: string): ParsedVoiceVitals {
  const normalized = replaceSpokenRussianNumbers(rawText);

  // Blood pressure: e.g. "давление 135 на 85 пульс 72" or "140/90"
  const bpMatch = normalized.match(/\b(\d{2,3})\s*(?:\/|на|-)\s*(\d{2,3})\b/i);
  if (bpMatch) {
    const sys = Number(bpMatch[1]);
    const dia = Number(bpMatch[2]);
    const pulseMatch = normalized.match(/пульс\D{0,8}(\d{2,3})/i);
    return {
      type: 'bp',
      value_primary: sys,
      value_secondary: dia,
      pulse: pulseMatch ? Number(pulseMatch[1]) : undefined,
      note: rawText.trim(),
    };
  }

  // Oxygen saturation (SpO2): e.g. "кислород 98", "сатурация 97%", "spo2 96"
  const spo2Match = normalized.match(/(?:кислород[а-яё]*|сатурац[а-яё]*|spo2|сп[оа]2)\D{0,10}(\d{2,3})/i);
  if (spo2Match) {
    const val = Math.min(100, Math.max(50, Number(spo2Match[1])));
    return {
      type: 'spo2',
      value_primary: val,
      note: rawText.trim(),
    };
  }

  // Temperature: e.g. "температура 37.2" or "36,6"
  const tempMatch = normalized.match(/\b(3[5-9]|4[0-2])[.,](\d)\b/);
  if (tempMatch || /температур/i.test(normalized)) {
    const val = tempMatch ? Number(`${tempMatch[1]}.${tempMatch[2]}`) : undefined;
    return {
      type: 'temp',
      value_primary: val,
      note: rawText.trim(),
    };
  }

  return {
    type: 'symptom',
    note: rawText.trim(),
  };
}
