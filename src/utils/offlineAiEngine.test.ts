import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../data/seedData';
import { answerOfflineAssistant } from './offlineAiEngine';

describe('offlineAiEngine', () => {
  it('checks medication compatibility offline for active member', () => {
    const db = createSeedDatabase(false);
    const res = answerOfflineAssistant('Проверить совместимость моих лекарств', db, db.family_members[0]);
    assert.match(res.answer, /Амлодипин|Омепразол/);
    assert.equal(typeof res.hasWarning, 'boolean');
  });

  it('detects grapefruit / coffee food interactions offline', () => {
    const db = createSeedDatabase(false);
    const res = answerOfflineAssistant('Можно ли пить грейпфрут с моим курсом?', db, db.family_members[0]);
    assert.equal(res.hasWarning, true);
    assert.match(res.answer, /грейпфрут/i);
  });

  it('searches home pharmacy by Russian symptom offline', () => {
    const db = createSeedDatabase(false);
    const res = answerOfflineAssistant('Что в моей аптечке от головной боли?', db, db.family_members[0]);
    assert.match(res.answer, /Парацетамол|Нурофен|Ибупрофен/i);
  });

  it('gives personalized advice on tea with honey alongside active medications offline', () => {
    const db = createSeedDatabase(false);
    const res = answerOfflineAssistant(
      'Можно ли пить чай с мёдом с моими таблетками?',
      db,
      db.family_members[0],
    );
    assert.match(res.answer, /Чай с мёдом/i);
    assert.match(res.answer, /40–50|кипят|30–40/i);
  });

  it('reviews full schedule including scheduled natural remedies (without polluting pharmacy)', () => {
    const db = createSeedDatabase(false);
    db.medications.unshift({
      id: 'med-tea-honey',
      name: 'Чай с мёдом',
      inn: 'Чай + Мёд (Tea + Honey)',
      dosage: '1 чашка',
      form_type: 'infusion',
      color_primary: '#E9A438',
      has_score_line: false,
      quantity_current: 30,
      quantity_total: 30,
      unit: 'чашка',
      expiry_date: '2027-12-31',
      category: 'natural_remedy',
      in_pharmacy: false,
      indications: 'Народное средство / напиток в расписании',
      simple_guide: {
        purpose: 'Тёплый чай с мёдом',
        with_food: 'После еды',
        avoid: 'Не запивать таблетки',
        see_doctor: 'При аллергии',
      },
      created_at: new Date().toISOString(),
    });
    db.courses.unshift({
      id: 'course-tea-honey',
      member_id: db.family_members[0].id,
      medication_id: 'med-tea-honey',
      dose_amount: 1,
      dose_text: '1 чашка тёплого чая с 1 ч. л. мёда',
      meal_relation: 'after_meal',
      times: ['08:30', '17:00'],
      days_of_week: [1, 2, 3, 4, 5, 6, 7],
      start_date: '2026-01-01',
      is_critical: false,
      is_active: true,
    });

    const res = answerOfflineAssistant(
      'Разобрать мой график с народными средствами',
      db,
      db.family_members[0],
    );
    assert.match(res.answer, /Народные средства и напитки:.*Чай с мёдом/i);
    assert.match(res.answer, /Амлодипин/i);
    assert.equal(res.hasWarning, true);
  });

  it('uses strictly one personal profile with basic data for offline AI personalization', () => {
    const db = createSeedDatabase(false);
    assert.equal(db.family_members.length, 1);

    const profile = db.family_members[0];
    const res = answerOfflineAssistant('Расскажи о моём профиле', db, profile);
    assert.match(res.answer, new RegExp(profile.name, 'i'));
    assert.match(res.answer, /ИМТ/i);
    assert.match(res.answer, /Женский/i);
    assert.match(res.answer, /кофе/i);
  });
});

