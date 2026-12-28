import type { MealRelation, PillFormType, SimpleGuide } from '../types/models';

export interface NaturalRemedyPreset {
  id: string;
  name: string;
  inn: string;
  dosage: string;
  dose_text: string;
  form_type: PillFormType;
  color_primary: string;
  unit: string;
  quantity_total: number;
  meal_relation: MealRelation;
  suggested_times: string[];
  indications: string;
  preparation_note: string;
  simple_guide: SimpleGuide;
}

export const NATURAL_REMEDY_PRESETS: NaturalRemedyPreset[] = [
  {
    id: 'tea_with_honey',
    name: 'Чай с мёдом',
    inn: 'Чай + Мёд (Tea + Honey)',
    dosage: '1 чашка',
    dose_text: '1 чашка тёплого чая с 1 ч. л. мёда',
    form_type: 'infusion',
    color_primary: '#E9A438',
    unit: 'чашка',
    quantity_total: 30,
    meal_relation: 'after_meal',
    suggested_times: ['09:30', '17:00'],
    indications: 'Горло, согревание, лёгкая поддержка при простуде, уютный ритуал',
    preparation_note: 'Добавляйте мёд в тёплый чай (40–50 °C), не в кипяток. Таблетки запивайте водой за 30–40 мин до чая.',
    simple_guide: {
      purpose: 'Тёплый напиток с мёдом для смягчения горла, согревания и общего комфорта.',
      with_food: 'После еды, отделяя от приёма таблеток минимум на 30–40 минут.',
      avoid: 'Осторожно при сахарном диабете, аллергии на мёд/пыльцу; танины чая мешают усвоению железа.',
      see_doctor: 'При сыпи, зуде в горле или повышении уровня сахара крови.',
    },
  },
  {
    id: 'flaxseed',
    name: 'Семена льна',
    inn: 'Семена льна (Flaxseed)',
    dosage: '1 ст. л.',
    dose_text: '1 ст. ложка (заварить)',
    form_type: 'herbs',
    color_primary: '#B68B6B',
    unit: 'ст. л.',
    quantity_total: 30,
    meal_relation: 'before_meal',
    suggested_times: ['08:00'],
    indications: 'Желудок, гастрит, мягкое пищеварение, клетчатка, холестерин',
    preparation_note: '1 ст. л. залить 200 мл тёплой воды или кипятка, настоять 20–30 мин. Запивать водой.',
    simple_guide: {
      purpose: 'Натуральное обволакивающее средство для желудка и источник клетчатки и омега-3.',
      with_food: 'За 30 минут до еды, обязательно запивая достаточным количеством чистой воды.',
      avoid: 'Делайте перерыв 1,5–2 часа с любыми таблетками — слизь льна снижает всасывание лекарств.',
      see_doctor: 'При болях в животе, обострении желчнокаменной болезни или кишечной непроходимости.',
    },
  },
  {
    id: 'garlic',
    name: 'Чеснок',
    inn: 'Чеснок (Garlic)',
    dosage: '1 зубчик',
    dose_text: '1 зубчик',
    form_type: 'food_remedy',
    color_primary: '#F5EFE2',
    unit: 'зубчик',
    quantity_total: 20,
    meal_relation: 'with_meal',
    suggested_times: ['19:00'],
    indications: 'Иммунитет, профилактика простуды, поддержка сосудов',
    preparation_note: 'Принимать во время еды (можно измельчить и дать постоять 5–10 минут).',
    simple_guide: {
      purpose: 'Народное средство для поддержки иммунитета, сосудов и профилактики сезонных простуд.',
      with_food: 'Строго во время еды, чтобы не раздражать слизистую желудка.',
      avoid: 'Осторожно при гастрите/язве и при приёме разжижающих кровь лекарств (Кардиомагнил, аспирин, варфарин).',
      see_doctor: 'При изжоге, боли в желудке или появлении беспричинных синяков.',
    },
  },
  {
    id: 'chamomile',
    name: 'Отвар ромашки',
    inn: 'Ромашка аптечная (Chamomile)',
    dosage: '1 стакан',
    dose_text: '1 стакан тёплого отвара',
    form_type: 'infusion',
    color_primary: '#F5D76E',
    unit: 'стакан',
    quantity_total: 20,
    meal_relation: 'after_meal',
    suggested_times: ['20:30'],
    indications: 'Спокойный сон, лёгкий спазм, желудок, горло, расслабление',
    preparation_note: '1 пакетик или 1 ч. л. цветков залить 200 мл кипятка, настоять 15 минут.',
    simple_guide: {
      purpose: 'Мягкий травяной отвар для успокоения желудка, снятия напряжения и комфортного сна.',
      with_food: 'В тёплом виде после еды или за час до сна.',
      avoid: 'Осторожно при аллергии на растения семейства астровых (амброзия, полынь).',
      see_doctor: 'При появлении кожной сыпи или аллергической реакции.',
    },
  },
  {
    id: 'rosehip',
    name: 'Отвар шиповника',
    inn: 'Плоды шиповника (Rosehip)',
    dosage: '½ стакана',
    dose_text: '½ стакана настоя',
    form_type: 'infusion',
    color_primary: '#DE6B5D',
    unit: 'стакан',
    quantity_total: 20,
    meal_relation: 'after_meal',
    suggested_times: ['10:00', '16:00'],
    indications: 'Витамин C, иммунитет, восстановление после простуды, бодрость',
    preparation_note: 'Заваривать в термосе горячей водой (80–90 °C) на ночь; после питья прополоскать рот водой.',
    simple_guide: {
      purpose: 'Натуральный источник витамина C для поддержки иммунитета и тонуса.',
      with_food: 'После еды. Кислоты могут влиять на эмаль — лучше прополоскать рот водой.',
      avoid: 'Не злоупотребляйте при повышенной кислотности желудка или склонности к камням в почках.',
      see_doctor: 'При болях в желудке или обострении мочекаменной болезни.',
    },
  },
  {
    id: 'ginger_honey',
    name: 'Имбирь с мёдом',
    inn: 'Имбирь + Мёд (Ginger)',
    dosage: '1 ч. л.',
    dose_text: '1 ч. ложка с тёплой водой',
    form_type: 'food_remedy',
    color_primary: '#F0A85B',
    unit: 'ч. л.',
    quantity_total: 30,
    meal_relation: 'after_meal',
    suggested_times: ['09:00'],
    indications: 'Простуда, горло, согревание, иммунитет, бодрость',
    preparation_note: 'Размешать в тёплом (не кипящем) чае или воде.',
    simple_guide: {
      purpose: 'Согревающее натуральное средство для поддержки горла, иммунитета и пищеварения.',
      with_food: 'После еды с тёплой водой или чаем.',
      avoid: 'Осторожно при диабете (мёд), гастрите и приёме аспирина/антикоагулянтов.',
      see_doctor: 'При аллергии на мёд, изжоге или высокой температуре дольше 3 дней.',
    },
  },
  {
    id: 'motherwort',
    name: 'Пустырник (настой / капли)',
    inn: 'Пустырник (Motherwort)',
    dosage: '25 капель',
    dose_text: '25 капель в воде',
    form_type: 'infusion',
    color_primary: '#5A9E7D',
    unit: 'приём',
    quantity_total: 30,
    meal_relation: 'after_meal',
    suggested_times: ['21:00'],
    indications: 'Успокоение, стресс, тревожность, лёгкое засыпание',
    preparation_note: 'Развести в ¼ стакана воды вечером.',
    simple_guide: {
      purpose: 'Мягкое растительное успокоительное средство для снятия нервного напряжения.',
      with_food: 'Вечером, разводя в воде.',
      avoid: 'Может усиливать действие лекарств от давления и вызывать сонливость.',
      see_doctor: 'При сильном снижении давления, редком пульсе или выраженной сонливости.',
    },
  },
  {
    id: 'seabuckthorn_oil',
    name: 'Облепиховое масло',
    inn: 'Масло облепихи (Sea Buckthorn Oil)',
    dosage: '1 ч. л.',
    dose_text: '1 ч. ложка',
    form_type: 'food_remedy',
    color_primary: '#F0A85B',
    unit: 'ч. л.',
    quantity_total: 30,
    meal_relation: 'before_meal',
    suggested_times: ['08:00', '19:00'],
    indications: 'Желудок, заживление слизистой, витамины A и E',
    preparation_note: 'Принимать за 20–30 минут до еды.',
    simple_guide: {
      purpose: 'Натуральное масло для мягкой поддержки слизистой желудка и горла.',
      with_food: 'За 20–30 минут до еды.',
      avoid: 'Противопоказано при остром панкреатите, холецистите и диарее.',
      see_doctor: 'При горечи во рту, тошноте или болях в правом подреберье.',
    },
  },
  {
    id: 'st_johns_wort',
    name: 'Зверобой (травяной чай)',
    inn: 'Зверобой продырявленный (St. Johns Wort)',
    dosage: '½ стакана',
    dose_text: '½ стакана настоя',
    form_type: 'herbs',
    color_primary: '#F5D76E',
    unit: 'стакан',
    quantity_total: 20,
    meal_relation: 'after_meal',
    suggested_times: ['14:00'],
    indications: 'Настроение, пищеварение, травяной сбор',
    preparation_note: 'Важно: зверобой снижает действие многих рецептурных лекарств!',
    simple_guide: {
      purpose: 'Традиционный травяной настой для настроения и пищеварения.',
      with_food: 'После еды, избегайте яркого солнца (повышает чувствительность кожи).',
      avoid: 'Критично: ослабляет статины (Аторвастатин), лекарства от давления (Амлодипин) и антикоагулянты!',
      see_doctor: 'Обязательно согласуйте с врачом, если принимаете постоянные рецептурные препараты.',
    },
  },
];

export const NATURAL_UNIT_SUGGESTIONS = ['ст. л.', 'ч. л.', 'зубчик', 'стакан', 'г', 'мл', 'капли', 'шт.'];
export const MED_UNIT_SUGGESTIONS = ['табл.', 'капс.', 'мл', 'капли', 'доз', 'пак.', 'шт.'];
