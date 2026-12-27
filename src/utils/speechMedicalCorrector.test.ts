import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  correctMedicalSpeech,
  levenshteinDistance,
  parseVoiceVitals,
  replaceSpokenRussianNumbers,
} from './speechMedicalCorrector';

describe('speechMedicalCorrector', () => {
  it('computes levenshtein distance accurately', () => {
    assert.equal(levenshteinDistance('бисопролол', 'бисопролол'), 0);
    assert.equal(levenshteinDistance('бисопролол', 'бисапролол'), 1);
  });

  it('corrects distorted Russian medication speech via phonetic & fuzzy dictionary', () => {
    assert.equal(correctMedicalSpeech('бисапралол пять миллиграмм'), 'Бисопролол пять миллиграмм');
    assert.equal(correctMedicalSpeech('амладипин утром'), 'Амлодипин утром');
    assert.equal(correctMedicalSpeech('принял амепразол до еды'), 'принял Омепразол до еды');
  });

  it('converts spoken Russian numbers and parses BP, pulse, temp, and SpO2', () => {
    assert.match(replaceSpokenRussianNumbers('сто сорок на девяносто'), /140.*90/);

    const bp = parseVoiceVitals('давление сто сорок на девяносто пульс семьдесят пять');
    assert.equal(bp.type, 'bp');
    assert.equal(bp.value_primary, 140);
    assert.equal(bp.value_secondary, 90);
    assert.equal(bp.pulse, 75);

    const temp = parseVoiceVitals('температура 37.4 вечером');
    assert.equal(temp.type, 'temp');
    assert.equal(temp.value_primary, 37.4);

    const spo2 = parseVoiceVitals('кислород 98 утром');
    assert.equal(spo2.type, 'spo2');
    assert.equal(spo2.value_primary, 98);

    const sat = parseVoiceVitals('сатурация 95');
    assert.equal(sat.type, 'spo2');
    assert.equal(sat.value_primary, 95);
  });
});
