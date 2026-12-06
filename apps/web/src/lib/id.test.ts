import { describe, expect, it } from 'vitest';
import { newId, type RandomSource } from './id';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
  it('uses crypto.randomUUID when the page is a secure context', () => {
    expect(newId({ randomUUID: () => 'from-native', getRandomValues: (a) => a })).toBe('from-native');
  });

  it('builds a valid v4 UUID without randomUUID (plain http page)', () => {
    const insecure: RandomSource = { getRandomValues: (a) => crypto.getRandomValues(a) };
    const ids = new Set(Array.from({ length: 50 }, () => newId(insecure)));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(UUID_V4);
  });
});
