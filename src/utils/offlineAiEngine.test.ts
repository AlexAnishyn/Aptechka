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
});
