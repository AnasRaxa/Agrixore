import { describe, expect, it } from 'vitest';
import { formatBytes } from './format';

describe('formatBytes', () => {
  it('uses KB below one megabyte', () => {
    expect(formatBytes(0, 'en')).toEqual({ amount: '0', unit: 'kb' });
    expect(formatBytes(512 * 1024, 'en')).toEqual({ amount: '512', unit: 'kb' });
  });

  it('uses MB with one decimal', () => {
    expect(formatBytes(6.4 * 1024 ** 2, 'en')).toEqual({ amount: '6.4', unit: 'mb' });
  });

  it('uses GB with one decimal', () => {
    expect(formatBytes(1.5 * 1024 ** 3, 'en')).toEqual({ amount: '1.5', unit: 'gb' });
  });

  it('keeps Western digits in Urdu', () => {
    expect(formatBytes(6.4 * 1024 ** 2, 'ur').amount).toBe('6.4');
  });

  it('never shows a negative size', () => {
    expect(formatBytes(-5, 'en')).toEqual({ amount: '0', unit: 'kb' });
  });
});
