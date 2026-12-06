import { describe, expect, it } from 'vitest';
import { matchesFarmer, priceLabel, sellerLabel } from './market';

describe('marketplace labels', () => {
  it('writes the price with its unit', () => {
    expect(priceLabel({ price: 5000, priceUnit: 'day', negotiable: true })).toBe('Rs 5,000 per day · negotiable');
    expect(priceLabel({ price: 1200, priceUnit: 'bag', negotiable: false })).toBe('Rs 1,200 per bag');
  });
  it('shows the seller with a readable phone number', () => {
    expect(sellerLabel({ sellerName: 'Test', sellerPhone: '+923001234567' })).toBe('Test · 0300 1234567');
    expect(sellerLabel({ sellerName: '(deleted account)', sellerPhone: '' })).toBe('(deleted account)');
  });
  it('finds farmers by name or by phone typed in any form', () => {
    const f = { name: 'Test Farmer', phone: '+923001234567' };
    expect(matchesFarmer(f, '')).toBe(true);
    expect(matchesFarmer(f, 'test')).toBe(true);
    expect(matchesFarmer(f, '0300 123')).toBe(true);
    expect(matchesFarmer(f, '+92300')).toBe(true);
    expect(matchesFarmer(f, '0311')).toBe(false);
    expect(matchesFarmer(f, 'other')).toBe(false);
  });
});
