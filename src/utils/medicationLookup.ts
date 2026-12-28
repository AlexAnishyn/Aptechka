import type {
  MealRelation,
  MedicationLookupResult,
  PillFormType,
  RemedyCategory,
} from '../types/models';

export interface FormMeasurePreset {
  form_type: PillFormType;
  label: string;
  unit: string;
  doseUnitLabel: (amount: number) => string;
  step: number;
  min: number;
  defaultAmount: number;
  defaultPackQty: number;
}

export const FORM_MEASURE_PRESETS: Record<PillFormType, FormMeasurePreset> = {
  tablet_round: {
    form_type: 'tablet_round',
    label: 'Таблетки (круглые)',
    unit: 'табл.',
    doseUnitLabel: (n) => (n === 1 ? 'таблетка' : n > 1 && n < 5 ? 'таблетки' : 'таблеток'),
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 30,
  },
  tablet_oval: {
    form_type: 'tablet_oval',
    label: 'Таблетки (овальные)',
    unit: 'табл.',
    doseUnitLabel: (n) => (n === 1 ? 'таблетка' : n > 1 && n < 5 ? 'таблетки' : 'таблеток'),
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 30,
  },
  capsule: {
    form_type: 'capsule',
    label: 'Капсулы',
    unit: 'капс.',
    doseUnitLabel: (n) => (n === 1 ? 'капсула' : n > 1 && n < 5 ? 'капсулы' : 'капсул'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 28,
  },
  effervescent: {
    form_type: 'effervescent',
    label: 'Шипучие таблетки',
    unit: 'табл.',
    doseUnitLabel: (n) => (n === 1 ? 'шипучая таблетка' : 'шипучие таблетки'),
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 20,
  },
  drops: {
    form_type: 'drops',
    label: 'Капли',
    unit: 'кап.',
    doseUnitLabel: (n) => (n === 1 ? 'капля' : n > 1 && n < 5 ? 'капли' : 'капель'),
    step: 1,
    min: 1,
    defaultAmount: 15,
    defaultPackQty: 50,
  },
  syrup: {
    form_type: 'syrup',
    label: 'Сироп / раствор',
    unit: 'мл',
    doseUnitLabel: () => 'мл',
    step: 2.5,
    min: 2.5,
    defaultAmount: 5,
    defaultPackQty: 100,
  },
  spray: {
    form_type: 'spray',
    label: 'Спрей',
    unit: 'доз',
    doseUnitLabel: (n) => (n === 1 ? 'впрыскивание' : n > 1 && n < 5 ? 'впрыскивания' : 'впрыскиваний'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 60,
  },
  ointment: {
    form_type: 'ointment',
    label: 'Мазь / крем / гель',
    unit: 'нанес.',
    doseUnitLabel: () => 'нанесение (тонким слоем)',
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 30,
  },
  inhaler: {
    form_type: 'inhaler',
    label: 'Ингалятор',
    unit: 'доз',
    doseUnitLabel: (n) => (n === 1 ? 'вдох' : n > 1 && n < 5 ? 'вдоха' : 'вдохов'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 120,
  },
  sachet: {
    form_type: 'sachet',
    label: 'Порошок (саше)',
    unit: 'пак.',
    doseUnitLabel: (n) => (n === 1 ? 'пакетик' : n > 1 && n < 5 ? 'пакетика' : 'пакетиков'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 10,
  },
  ampoule: {
    form_type: 'ampoule',
    label: 'Ампулы / уколы',
    unit: 'амп.',
    doseUnitLabel: (n) => (n === 1 ? 'ампула' : n > 1 && n < 5 ? 'ампулы' : 'ампул'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 10,
  },
  patch: {
    form_type: 'patch',
    label: 'Пластырь',
    unit: 'шт.',
    doseUnitLabel: (n) => (n === 1 ? 'пластырь' : 'пластыря'),
    step: 1,
    min: 1,
    defaultAmount: 1,
    defaultPackQty: 10,
  },
  herbs: {
    form_type: 'herbs',
    label: 'Травы / семена',
    unit: 'ст. л.',
    doseUnitLabel: () => 'ст. л.',
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 20,
  },
  infusion: {
    form_type: 'infusion',
    label: 'Чай / отвар / настой',
    unit: 'стак.',
    doseUnitLabel: (n) => (n === 1 ? 'чашка (200 мл)' : 'чашки'),
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 30,
  },
  food_remedy: {
    form_type: 'food_remedy',
    label: 'Натуральное средство',
    unit: 'порц.',
    doseUnitLabel: (n) => (n === 1 ? 'порция' : 'порции'),
    step: 0.5,
    min: 0.5,
    defaultAmount: 1,
    defaultPackQty: 20,
  },
};

export function formatDoseTextForForm(
  amount: number,
  formType: PillFormType,
  dosage?: string,
  customUnit?: string,
): string {
  const cleanAmt = Number.isFinite(amount) && amount > 0 ? amount : 1;
  const amtText = Number.isInteger(cleanAmt) ? String(cleanAmt) : String(cleanAmt).replace('.', ',');
  const preset = FORM_MEASURE_PRESETS[formType] || FORM_MEASURE_PRESETS.tablet_round;
  const unitWord = customUnit?.trim() || preset.doseUnitLabel(cleanAmt);
  const cleanDosage = (dosage || '').trim();
  if (
    cleanDosage &&
    !unitWord.toLowerCase().includes(cleanDosage.toLowerCase()) &&
    formType !== 'drops' &&
    formType !== 'syrup'
  ) {
    return `${amtText} ${unitWord} (${cleanDosage})`;
  }
  return `${amtText} ${unitWord}`;
}

interface LocalMedEntry {
  match: RegExp;
  name: string;
  inn: string;
  category: RemedyCategory;
  form_type: PillFormType;
  dosage: string;
  dosage_options: string[];
  unit: string;
  default_dose_amount: number;
  meal_relation: MealRelation;
  suggested_color: string;
  quantity_in_pack: number;
  indications: string;
  simple_guide: MedicationLookupResult['simple_guide'];
}

const LOCAL_PHARMACOPOEIA: LocalMedEntry[] = [
  {
    match: /амлодипин|норваск|amlodipin/i,
    name: 'Амлодипин',
    inn: 'Амлодипин (Amlodipine)',
    category: 'medication',
    form_type: 'tablet_round',
    dosage: '5 мг',
    dosage_options: ['5 мг', '10 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'after_meal',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 30,
    indications: 'Повышенное артериальное давление, гипертония',
    simple_guide: {
      purpose: 'Плавно снижает давление и поддерживает его стабильным в течение суток.',
      with_food: 'Принимайте в одно и то же время, запивая стаканом воды.',
      avoid: 'Не сочетайте с грейпфрутом и грейпфрутовым соком.',
      see_doctor: 'При заметных отёках лодыжек или давлении ниже 100/60.',
    },
  },
  {
    match: /кардиомагнил|тромбо\s*асс|аспирин\s*кардио/i,
    name: 'Кардиомагнил',
    inn: 'Ацетилсалициловая кислота + Магний (Aspirin)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '75 мг',
    dosage_options: ['75 мг', '150 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'after_meal',
    suggested_color: '#F5EFE2',
    quantity_in_pack: 30,
    indications: 'Профилактика тромбозов, защита сердца и сосудов',
    simple_guide: {
      purpose: 'Разжижает кровь и снижает риск тромбов.',
      with_food: 'Принимайте строго после еды, запивая водой, чтобы беречь желудок.',
      avoid: 'Осторожно в сочетании с ибупрофеном и другими НПВС.',
      see_doctor: 'При болях в желудке, изжоге или беспричинных синяках.',
    },
  },
  {
    match: /бисопролол|конкор|коронал|bisoprolol/i,
    name: 'Конкор (Бисопролол)',
    inn: 'Бисопролол (Bisoprolol)',
    category: 'medication',
    form_type: 'tablet_round',
    dosage: '5 мг',
    dosage_options: ['2,5 мг', '5 мг', '10 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'before_meal',
    suggested_color: '#F5D76E',
    quantity_in_pack: 30,
    indications: 'Учащённый пульс, гипертония, защита сердца',
    simple_guide: {
      purpose: 'Нормализует пульс и снижает нагрузку на сердце.',
      with_food: 'Принимайте утром до или во время завтрака, не разжёвывая.',
      avoid: 'Не отменяйте препарат резко — только постепенно по схеме врача.',
      see_doctor: 'Если пульс опускается ниже 55 ударов в минуту.',
    },
  },
  {
    match: /лозартан|лориста|козаар|losartan/i,
    name: 'Лозартан',
    inn: 'Лозартан (Losartan)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '50 мг',
    dosage_options: ['25 мг', '50 мг', '100 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'anytime',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 30,
    indications: 'Повышенное артериальное давление',
    simple_guide: {
      purpose: 'Мягко снижает артериальное давление и защищает почки и сосуды.',
      with_food: 'Принимайте в одно и то же время, независимо от приёма пищи.',
      avoid: 'Осторожно с добавками калия и солезаменителями.',
      see_doctor: 'При стойком головокружении или резком снижении давления.',
    },
  },
  {
    match: /эналаприл|ренитек|берлиприл|enalapril/i,
    name: 'Эналаприл',
    inn: 'Эналаприл (Enalapril)',
    category: 'medication',
    form_type: 'tablet_round',
    dosage: '10 мг',
    dosage_options: ['5 мг', '10 мг', '20 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'anytime',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 20,
    indications: 'Артериальная гипертензия',
    simple_guide: {
      purpose: 'Расширяет сосуды и плавно снижает давление.',
      with_food: 'Запивайте водой независимо от еды.',
      avoid: 'Избегайте бесконтрольного приёма калия и алкоголя.',
      see_doctor: 'При появлении навязчивого сухого кашля.',
    },
  },
  {
    match: /омепразол|омез|нольпаза|пантопразол|omeprazole/i,
    name: 'Омепразол',
    inn: 'Омепразол (Omeprazole)',
    category: 'medication',
    form_type: 'capsule',
    dosage: '20 мг',
    dosage_options: ['20 мг', '40 мг'],
    unit: 'капс.',
    default_dose_amount: 1,
    meal_relation: 'before_meal',
    suggested_color: '#F0A85B',
    quantity_in_pack: 28,
    indications: 'Изжога, защита слизистой желудка, гастрит',
    simple_guide: {
      purpose: 'Снижает кислотность желудка и защищает слизистую.',
      with_food: 'Принимайте за 30 минут до завтрака, глотайте капсулу целиком.',
      avoid: 'Не разжёвывайте и не вскрывайте капсулу.',
      see_doctor: 'Если изжога сохраняется дольше 2 недель.',
    },
  },
  {
    match: /аторвастатин|липримар|розувастатин|крестор/i,
    name: 'Аторвастатин',
    inn: 'Аторвастатин (Atorvastatin)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '20 мг',
    dosage_options: ['10 мг', '20 мг', '40 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'anytime',
    suggested_color: '#F5D76E',
    quantity_in_pack: 30,
    indications: 'Повышенный холестерин, защита сосудов',
    simple_guide: {
      purpose: 'Снижает уровень «плохого» холестерина и защищает сосуды.',
      with_food: 'Обычно принимают вечером, независимо от еды.',
      avoid: 'Не сочетайте с грейпфрутовым соком и алкоголем.',
      see_doctor: 'При необъяснимых мышечных болях или слабости.',
    },
  },
  {
    match: /парацетамол|панадол|эффералган|paracetamol/i,
    name: 'Парацетамол',
    inn: 'Парацетамол (Paracetamol)',
    category: 'medication',
    form_type: 'tablet_round',
    dosage: '500 мг',
    dosage_options: ['200 мг', '500 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'after_meal',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 20,
    indications: 'Высокая температура, головная и умеренная боль',
    simple_guide: {
      purpose: 'Снижает температуру и облегчает боль.',
      with_food: 'После еды, запивая стаканом воды. Перерыв не менее 4 часов.',
      avoid: 'Не совмещайте с алкоголем и порошками от простуды с парацетамолом.',
      see_doctor: 'Если температура выше 38,5 °C держится дольше 3 дней.',
    },
  },
  {
    match: /ибупрофен|нурофен|миг\s*400|ibuprofen/i,
    name: 'Ибупрофен',
    inn: 'Ибупрофен (Ibuprofen)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '400 мг',
    dosage_options: ['200 мг', '400 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'after_meal',
    suggested_color: '#F2B8C6',
    quantity_in_pack: 20,
    indications: 'Боль, воспаление, жар',
    simple_guide: {
      purpose: 'Снимает боль, воспаление и повышенную температуру.',
      with_food: 'Принимайте строго после еды, запивая полным стаканом воды.',
      avoid: 'Не принимайте натощак и осторожно при приёме аспирина или гастрите.',
      see_doctor: 'Если боль или жар не проходят дольше 3 дней.',
    },
  },
  {
    match: /магне\s*b6|магне\s*в6|магний|magne/i,
    name: 'Магне B6',
    inn: 'Магния лактат + Витамин B6 (Magnesium + Pyridoxine)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '470 мг + 5 мг',
    dosage_options: ['470 мг + 5 мг', '100 мг (форте)'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'with_meal',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 60,
    indications: 'Усталость, ночные судороги, поддержка нервной системы',
    simple_guide: {
      purpose: 'Восполняет дефицит магния и поддерживает нервы и мышцы.',
      with_food: 'Во время еды, запивая стаканом чистой воды.',
      avoid: 'Делайте перерыв 2 часа с препаратами кальция и железа.',
      see_doctor: 'При выраженных заболеваниях почек.',
    },
  },
  {
    match: /метформин|глюкофаж|сиофор|metformin/i,
    name: 'Метформин',
    inn: 'Метформин (Metformin)',
    category: 'medication',
    form_type: 'tablet_oval',
    dosage: '500 мг',
    dosage_options: ['500 мг', '850 мг', '1000 мг'],
    unit: 'табл.',
    default_dose_amount: 1,
    meal_relation: 'with_meal',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 60,
    indications: 'Контроль уровня сахара в крови',
    simple_guide: {
      purpose: 'Помогает поддерживать стабильный уровень глюкозы в крови.',
      with_food: 'Во время или сразу после еды — так желудок переносит его легче.',
      avoid: 'Не употребляйте алкоголь во время приёма метформина.',
      see_doctor: 'При стойкой тошноте, слабости или перед контрастным КТ.',
    },
  },
  {
    match: /витамин\s*d|витамин\s*д|аквадетрим|вигантол|детримакс/i,
    name: 'Витамин D3',
    inn: 'Колекальциферол (Cholecalciferol)',
    category: 'medication',
    form_type: 'drops',
    dosage: '2000 МЕ',
    dosage_options: ['1000 МЕ', '2000 МЕ', '5000 МЕ'],
    unit: 'кап.',
    default_dose_amount: 4,
    meal_relation: 'with_meal',
    suggested_color: '#F5D76E',
    quantity_in_pack: 100,
    indications: 'Поддержка иммунитета, костей и обмена кальция',
    simple_guide: {
      purpose: 'Поддерживает уровень витамина D, крепкие кости и иммунитет.',
      with_food: 'Лучше усваивается утром во время завтрака с полезными жирами.',
      avoid: 'Не принимайте поздно вечером — у части людей может бодрить.',
      see_doctor: 'Перед приёмом доз выше 4000 МЕ проверьте анализ крови.',
    },
  },
  {
    match: /смекта|полисорб|энтеросгель|уголь/i,
    name: 'Смекта',
    inn: 'Диосмектит (Diosmectite)',
    category: 'medication',
    form_type: 'sachet',
    dosage: '3 г',
    dosage_options: ['3 г'],
    unit: 'пак.',
    default_dose_amount: 1,
    meal_relation: 'before_meal',
    suggested_color: '#F5EFE2',
    quantity_in_pack: 12,
    indications: 'Расстройство желудка, вздутие, очищение ЖКТ',
    simple_guide: {
      purpose: 'Связывает токсины и защищает слизистую кишечника.',
      with_food: 'Разведите пакетик в половине стакана воды и выпейте сразу.',
      avoid: 'Выдерживайте интервал 1,5–2 часа от любых других лекарств.',
      see_doctor: 'Если симптомы не проходят дольше 2 дней.',
    },
  },
  {
    match: /доктор\s*мом|амбробене|лазолван|геделикс|сироп|микстур/i,
    name: 'Сироп от кашля',
    inn: 'Растительный / муколитический сироп',
    category: 'medication',
    form_type: 'syrup',
    dosage: '5 мл',
    dosage_options: ['5 мл', '10 мл'],
    unit: 'мл',
    default_dose_amount: 5,
    meal_relation: 'after_meal',
    suggested_color: '#5A9E7D',
    quantity_in_pack: 100,
    indications: 'Кашель, облегчение отхождения мокроты',
    simple_guide: {
      purpose: 'Смягчает кашель и помогает очистить дыхательные пути.',
      with_food: 'Отмерьте мерной ложкой после еды и пейте больше тёплой воды.',
      avoid: 'Не принимайте отхаркивающие сиропы прямо перед сном (после 18:00).',
      see_doctor: 'Если кашель длится больше недели или появилась одышка.',
    },
  },
  {
    match: /називин|снуп|тизин|отривин|аквалор|аквамарис|спрей/i,
    name: 'Назальный спрей',
    inn: 'Средство для носа',
    category: 'medication',
    form_type: 'spray',
    dosage: '0,05%',
    dosage_options: ['0,05%', '0,1%'],
    unit: 'доз',
    default_dose_amount: 1,
    meal_relation: 'anytime',
    suggested_color: '#7EB6E8',
    quantity_in_pack: 60,
    indications: 'Заложенность носа, насморк',
    simple_guide: {
      purpose: 'Облегчает носовое дыхание и уменьшает отёк слизистой.',
      with_food: 'Не зависит от еды. Перед впрыскиванием очистите нос.',
      avoid: 'Сосудосуживающие спреи не используйте дольше 5 дней подряд.',
      see_doctor: 'Если заложенность не проходит более 5 дней.',
    },
  },
  {
    match: /корвалол|валокордин|пустырник|валериан|синекод|капли/i,
    name: 'Капли внутрь',
    inn: 'Капли для приёма внутрь',
    category: 'medication',
    form_type: 'drops',
    dosage: '15–20 капель',
    dosage_options: ['10 капель', '15 капель', '20 капель'],
    unit: 'кап.',
    default_dose_amount: 15,
    meal_relation: 'before_meal',
    suggested_color: '#7AC9A7',
    quantity_in_pack: 50,
    indications: 'Успокоительное / симптоматическое средство',
    simple_guide: {
      purpose: 'Мягко поддерживает самочувствие в выбранной дозе.',
      with_food: 'Разведите нужное число капель в небольшом количестве воды.',
      avoid: 'Не превышайте разовую дозу и учитывайте возможную сонливость.',
      see_doctor: 'При частых эпизодах сердцебиения или тревоги.',
    },
  },
  {
    match: /мазь|крем|гель|вольтарен|диклофенак|бепантен|левомеколь/i,
    name: 'Наружный гель / мазь',
    inn: 'Средство для наружного применения',
    category: 'medication',
    form_type: 'ointment',
    dosage: 'тонкий слой',
    dosage_options: ['тонкий слой', '1–2 г'],
    unit: 'нанес.',
    default_dose_amount: 1,
    meal_relation: 'anytime',
    suggested_color: '#FFFFFF',
    quantity_in_pack: 30,
    indications: 'Местное применение на кожу или область суставов',
    simple_guide: {
      purpose: 'Действует локально в области нанесения.',
      with_food: 'Наносите тонким слоем на чистую сухую кожу, затем вымойте руки.',
      avoid: 'Не наносите на открытые раны и избегайте попадания в глаза.',
      see_doctor: 'При покраснении, зуде или усилении боли.',
    },
  },
  {
    match: /чай|отвар|настой|ромашка|шиповник|имбир|мёд|мед/i,
    name: 'Травяной чай / настой',
    inn: 'Натуральный тёплый напиток',
    category: 'natural_remedy',
    form_type: 'infusion',
    dosage: '1 чашка (200 мл)',
    dosage_options: ['1 чашка (200 мл)', '0,5 стакана (100 мл)'],
    unit: 'стак.',
    default_dose_amount: 1,
    meal_relation: 'after_meal',
    suggested_color: '#F0A85B',
    quantity_in_pack: 30,
    indications: 'Мягкая природная поддержка самочувствия',
    simple_guide: {
      purpose: 'Согревает и мягко поддерживает организм.',
      with_food: 'Пейте тёплым, не обжигающим; мёд добавляйте в воду ниже 50 °C.',
      avoid: 'Не запивайте лекарства травяными чаями — выдержите паузу 40–60 минут.',
      see_doctor: 'При аллергии на пыльцу, травы или продукты пчеловодства.',
    },
  },
  {
    match: /семен[аы]?\s*льна|лён|лен|чеснок|куркум|облепих/i,
    name: 'Натуральное средство',
    inn: 'Народное средство (растительный компонент)',
    category: 'natural_remedy',
    form_type: 'herbs',
    dosage: '1 ст. ложка',
    dosage_options: ['1 ч. ложка', '1 ст. ложка'],
    unit: 'ст. л.',
    default_dose_amount: 1,
    meal_relation: 'before_meal',
    suggested_color: '#B68B6B',
    quantity_in_pack: 20,
    indications: 'Народная поддержка пищеварения и общего тонуса',
    simple_guide: {
      purpose: 'Дополняет рацион и мягко поддерживает пищеварение.',
      with_food: 'Запивайте достаточным количеством чистой воды.',
      avoid: 'Семена льна разводите по времени с таблетками на 1,5–2 часа.',
      see_doctor: 'При обострении болезней ЖКТ или приёме кроворазжижающих средств.',
    },
  },
];

function extractExplicitDosage(name: string): string | null {
  const m = name.match(/(\d+(?:[.,]\d+)?\s*(?:мг|мкг|г|мл|ме|ед|%))/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}

function inferFormFromKeywords(lower: string): { form: PillFormType; category: RemedyCategory } {
  if (/капс|омепраз|омез|нурофен\s*эксп|линекс|энтерол|урсосан|креон/i.test(lower)) {
    return { form: 'capsule', category: 'medication' };
  }
  if (/шипуч|ацц\s*лонг|супрадин\s*шип/i.test(lower)) {
    return { form: 'effervescent', category: 'medication' };
  }
  if (/капл|корвалол|валокордин|вигантол|аквадетрим|тауфон|синекод/i.test(lower)) {
    return { form: 'drops', category: 'medication' };
  }
  if (/сироп|микстур|суспенз|раствор/i.test(lower)) {
    return { form: 'syrup', category: 'medication' };
  }
  if (/спрей|аэрозол|називин|снуп|тизин|гексорал|тантум/i.test(lower)) {
    return { form: 'spray', category: 'medication' };
  }
  if (/маз|крем|гел|бальзам|линимент/i.test(lower)) {
    return { form: 'ointment', category: 'medication' };
  }
  if (/ингалят|беродуал|сальбутамол|симбикорт|пульмикорт/i.test(lower)) {
    return { form: 'inhaler', category: 'medication' };
  }
  if (/порош|саше|пакет|терафлю|фервекс|смект|нимесил|регидрон/i.test(lower)) {
    return { form: 'sachet', category: 'medication' };
  }
  if (/ампул|укол|инъекц/i.test(lower)) {
    return { form: 'ampoule', category: 'medication' };
  }
  if (/пластыр/i.test(lower)) {
    return { form: 'patch', category: 'medication' };
  }
  if (/чай|отвар|настой|компот|морс|кисел/i.test(lower)) {
    return { form: 'infusion', category: 'natural_remedy' };
  }
  if (/семен|трав|сбор|корен|листья|чеснок|имбир|мёд|мед/i.test(lower)) {
    return { form: 'herbs', category: 'natural_remedy' };
  }
  return { form: 'tablet_round', category: 'medication' };
}

/**
 * Deterministic instant medication classifier (works 100% offline and as a fast fallback for AI lookup).
 */
export function lookupMedicationOffline(rawName: string): MedicationLookupResult {
  const cleaned = rawName.trim();
  const explicitDosage = extractExplicitDosage(cleaned);

  for (const entry of LOCAL_PHARMACOPOEIA) {
    if (entry.match.test(cleaned)) {
      const dosage = explicitDosage || entry.dosage;
      const options = explicitDosage && !entry.dosage_options.includes(explicitDosage)
        ? [explicitDosage, ...entry.dosage_options]
        : [...entry.dosage_options];
      const displayName = cleaned.length >= 2 ? cleaned : entry.name;
      return {
        name: displayName,
        inn: entry.inn,
        category: entry.category,
        form_type: entry.form_type,
        dosage,
        dosage_options: options,
        unit: entry.unit,
        default_dose_amount: entry.default_dose_amount,
        dose_text: formatDoseTextForForm(entry.default_dose_amount, entry.form_type, dosage),
        meal_relation: entry.meal_relation,
        suggested_color: entry.suggested_color,
        quantity_in_pack: entry.quantity_in_pack,
        indications: entry.indications,
        simple_guide: { ...entry.simple_guide },
        source: 'local',
      };
    }
  }

  const { form, category } = inferFormFromKeywords(cleaned.toLowerCase());
  const preset = FORM_MEASURE_PRESETS[form];
  const defaultDosage =
    explicitDosage ||
    (form === 'drops'
      ? '15 капель'
      : form === 'syrup'
        ? '5 мл'
        : form === 'spray' || form === 'inhaler'
          ? '1 доза'
          : form === 'ointment'
            ? 'тонкий слой'
            : form === 'infusion'
              ? '1 чашка'
              : form === 'herbs'
                ? '1 ст. ложка'
                : '1 шт.');

  return {
    name: cleaned || 'Средство',
    inn: category === 'natural_remedy' ? 'Натуральное средство' : cleaned || 'Уточнить действующее вещество',
    category,
    form_type: form,
    dosage: defaultDosage,
    dosage_options: [defaultDosage],
    unit: preset.unit,
    default_dose_amount: preset.defaultAmount,
    dose_text: formatDoseTextForForm(preset.defaultAmount, form, defaultDosage),
    meal_relation: form === 'ointment' || form === 'spray' || form === 'inhaler' ? 'anytime' : 'after_meal',
    suggested_color: category === 'natural_remedy' ? '#5A9E7D' : '#FFFFFF',
    quantity_in_pack: preset.defaultPackQty,
    indications: 'Указано пользователем',
    simple_guide: {
      purpose: 'Добавлено в личный график приёма. При необходимости уточните особенности у врача.',
      with_food:
        form === 'ointment'
          ? 'Наносите на чистую кожу тонким слоем.'
          : form === 'spray' || form === 'inhaler'
            ? 'Используйте по инструкции, не зависит от приёма пищи.'
            : 'Запивайте достаточным количеством чистой воды, соблюдая назначенный режим.',
      avoid: 'Не превышайте рекомендованную разовую и суточную дозу.',
      see_doctor: 'При необычной реакции или ухудшении самочувствия обратитесь к врачу.',
    },
    source: 'local',
  };
}
