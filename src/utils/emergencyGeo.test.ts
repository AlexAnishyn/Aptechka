import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getEmergencyInfoForCountry, resolveActiveEmergencyInfo } from './emergencyGeo';

describe('emergencyGeo', () => {
  it('maps country codes to the right local emergency numbers', () => {
    assert.equal(getEmergencyInfoForCountry('ru').emergencyNumber, '103');
    assert.equal(getEmergencyInfoForCountry('RU').countryName, 'Россия');
    assert.equal(getEmergencyInfoForCountry('US').emergencyNumber, '911');
    assert.equal(getEmergencyInfoForCountry('GB').emergencyNumber, '999');
    assert.equal(getEmergencyInfoForCountry('DE').emergencyNumber, '112');
    assert.equal(getEmergencyInfoForCountry('IL').emergencyNumber, '101');
    assert.equal(getEmergencyInfoForCountry('KZ').emergencyNumber, '103');
    assert.equal(getEmergencyInfoForCountry('AU').emergencyNumber, '000');
  });

  it('falls back safely to international 112 for unknown or empty country codes', () => {
    const unknown = getEmergencyInfoForCountry('ZZ');
    assert.equal(unknown.emergencyNumber, '112');
    assert.equal(unknown.source, 'fallback');

    const empty = getEmergencyInfoForCountry('');
    assert.equal(empty.emergencyNumber, '112');
  });

  it('prefers IP-detected number when no manual override is set, and respects manual override when set', () => {
    const detected = getEmergencyInfoForCountry('DE', 'ip');
    const autoResolved = resolveActiveEmergencyInfo(detected, '');
    assert.equal(autoResolved.emergencyNumber, '112');
    assert.equal(autoResolved.countryName, 'Германия');
    assert.equal(autoResolved.source, 'ip');

    const manualResolved = resolveActiveEmergencyInfo(detected, '911');
    assert.equal(manualResolved.emergencyNumber, '911');
    assert.equal(manualResolved.source, 'manual');
  });
});
