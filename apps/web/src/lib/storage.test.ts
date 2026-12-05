import { describe, expect, it, vi } from 'vitest';
import { readStorageUsage, requestPersistentStorage } from './storage';

describe('requestPersistentStorage', () => {
  it('returns false when the browser has no storage manager', async () => {
    expect(await requestPersistentStorage(undefined)).toBe(false);
    expect(await requestPersistentStorage({})).toBe(false);
  });

  it('does not ask again when storage is already persistent', async () => {
    const persist = vi.fn(async () => true);
    expect(await requestPersistentStorage({ persisted: async () => true, persist })).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('asks and returns the browser answer when not yet persistent', async () => {
    expect(await requestPersistentStorage({ persisted: async () => false, persist: async () => true })).toBe(true);
    expect(await requestPersistentStorage({ persisted: async () => false, persist: async () => false })).toBe(false);
  });

  it('never throws', async () => {
    const persist = async (): Promise<boolean> => { throw new Error('denied'); };
    expect(await requestPersistentStorage({ persist })).toBe(false);
  });
});

describe('readStorageUsage', () => {
  it('returns null when estimate is not supported', async () => {
    expect(await readStorageUsage(undefined)).toBeNull();
    expect(await readStorageUsage({ persisted: async () => true })).toBeNull();
  });

  it('reports usage, quota and persistence', async () => {
    const usage = await readStorageUsage({ estimate: async () => ({ usage: 2048, quota: 1_000_000 }), persisted: async () => true });
    expect(usage).toEqual({ usedBytes: 2048, quotaBytes: 1_000_000, persisted: true });
  });

  it('uses safe defaults when fields are missing', async () => {
    const usage = await readStorageUsage({ estimate: async () => ({}) });
    expect(usage).toEqual({ usedBytes: 0, quotaBytes: null, persisted: null });
  });

  it('keeps the estimate when the persistence check fails', async () => {
    const persisted = async (): Promise<boolean> => { throw new Error('nope'); };
    const usage = await readStorageUsage({ estimate: async () => ({ usage: 10, quota: 20 }), persisted });
    expect(usage).toEqual({ usedBytes: 10, quotaBytes: 20, persisted: null });
  });

  it('returns null when the estimate fails', async () => {
    const estimate = async (): Promise<StorageEstimate> => { throw new Error('nope'); };
    expect(await readStorageUsage({ estimate })).toBeNull();
  });
});
