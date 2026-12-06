import { describe, expect, it } from 'vitest';
import { formatPakPhone, isUnitForKind, normalizePakPhone, whatsappUrl } from './market';

describe('normalizePakPhone', () => {
  it('accepts the usual ways of writing a mobile number', () => {
    for (const s of ['03001234567', '0300-1234567', '0300 1234567', '923001234567', '+92 300 1234567', '00923001234567', '(0300) 123-4567']) {
      expect(normalizePakPhone(s), s).toBe('+923001234567');
    }
  });
  it('refuses landlines, short or long numbers and other text', () => {
    for (const s of ['0421234567', '0300123456', '030012345678', '+443001234567', 'abc', '', '04235761234']) {
      expect(normalizePakPhone(s), s).toBeNull();
    }
  });
});

describe('phone display and WhatsApp', () => {
  it('formats and links a normalized number', () => {
    expect(formatPakPhone('+923001234567')).toBe('0300 1234567');
    expect(whatsappUrl('+923001234567')).toBe('https://wa.me/923001234567');
  });
});

describe('price units', () => {
  it('keeps sale and rent units apart', () => {
    expect(isUnitForKind('sale', 'bag')).toBe(true);
    expect(isUnitForKind('sale', 'day')).toBe(false);
    expect(isUnitForKind('rent', 'acre')).toBe(true);
    expect(isUnitForKind('rent', 'kg')).toBe(false);
  });
});
