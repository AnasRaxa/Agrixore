import { beforeAll, describe, expect, it } from 'vitest';
import { initI18n } from '../i18n';
import { distanceKm, gpsPlace, gpsProblem, nearestPlace } from './locations';

describe('locations', () => {
  beforeAll(async () => { await initI18n('en'); });

  it('measures distance between two places', () => {
    // Lahore to Multan is roughly 310 km in a straight line.
    expect(distanceKm(31.55, 74.34, 30.2, 71.47)).toBeGreaterThan(290);
    expect(distanceKm(31.55, 74.34, 30.2, 71.47)).toBeLessThan(330);
  });

  it('finds the nearest listed district', () => {
    expect(nearestPlace(30.25, 71.5)?.place.id).toBe('multan');
  });

  it('names a GPS place after the nearby district and rounds the coordinates', () => {
    const p = gpsPlace(30.2567, 71.5123);
    expect(p.lat).toBe(30.26);
    expect(p.lon).toBe(71.51);
    expect(p.source).toBe('gps');
    expect(p.name.en).toContain('Multan');
    expect(p.name.ur).toContain('ملتان');
  });

  it('falls back to coordinates far from every listed district', () => {
    const p = gpsPlace(36.0, 62.0);
    expect(p.name.en).toContain('36.00');
    expect(p.name.en).not.toContain('near');
  });

  it('explains why GPS failed', () => {
    expect(gpsProblem(1, false)).toBe('insecure');
    expect(gpsProblem(1, true)).toBe('denied');
    expect(gpsProblem(2, true)).toBe('unavailable');
    expect(gpsProblem(3, true)).toBe('timeout');
    expect(gpsProblem(null, true)).toBe('unsupported');
  });
});
