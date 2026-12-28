import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../data/seedData';
import { buildDailySchedule, toIsoDate } from './scheduleEngine';
import { buildDoseCareTips } from './doseTips';

test('buildDoseCareTips returns at least 1 practical tip for every scheduled medication', () => {
  const db = createSeedDatabase(false);
  const schedule = buildDailySchedule(db.courses, db.medications, db.intake_logs, toIsoDate(new Date()));
  assert.ok(schedule.length >= 3);

  for (const dose of schedule) {
    const tips = buildDoseCareTips(dose, []);
    assert.ok(tips.length >= 1 && tips.length <= 2, `Expected 1-2 tips for ${dose.medication.name}`);
    assert.ok(tips[0].text.length > 10);
  }
});

test('buildDoseCareTips prioritizes matching safety alert for the medication', () => {
  const db = createSeedDatabase(false);
  const schedule = buildDailySchedule(db.courses, db.medications, db.intake_logs, toIsoDate(new Date()));
  const amlodipine = schedule.find((d) => d.medication.id === 'med-amlodipine')!;

  const tips = buildDoseCareTips(amlodipine, [
    {
      id: 'alert-test',
      severity: 'warning',
      category: 'food_alcohol',
      title: 'Амлодипин и грейпфрут',
      description: 'Не сочетайте Амлодипин с грейпфрутовым соком.',
      medications: ['Амлодипин'],
    },
  ]);

  assert.equal(tips[0].kind, 'warning');
  assert.match(tips[0].text, /грейпфрут/i);
});
