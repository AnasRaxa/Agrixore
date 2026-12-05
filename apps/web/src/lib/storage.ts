/**
 * Persistent storage and storage usage (PRODUCT.md F-PLAT-01, F-PLAT-03).
 * Without persistence the browser may evict IndexedDB (scan history) when the device is low on space;
 * iOS is the most aggressive about this.
 */

export type StorageManagerLike = Partial<Pick<StorageManager, 'persist' | 'persisted' | 'estimate'>>;

export interface StorageUsage {
  usedBytes: number;
  /** null when the browser does not report a quota. */
  quotaBytes: number | null;
  /** null when the browser cannot tell whether storage is persistent. */
  persisted: boolean | null;
}

function defaultManager(): StorageManagerLike | undefined {
  return typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : undefined;
}

/** Asks the browser to keep our data. Never throws; resolves true only if storage is persistent. */
export async function requestPersistentStorage(manager: StorageManagerLike | undefined = defaultManager()): Promise<boolean> {
  if (!manager?.persist) return false;
  try {
    if (manager.persisted && (await manager.persisted())) return true;
    return await manager.persist();
  } catch {
    return false;
  }
}

/** Reads space used and persistence state, or null if the browser offers no estimate. Never throws. */
export async function readStorageUsage(manager: StorageManagerLike | undefined = defaultManager()): Promise<StorageUsage | null> {
  if (!manager?.estimate) return null;
  try {
    const [estimate, persisted] = await Promise.all([
      manager.estimate(),
      manager.persisted ? manager.persisted().catch(() => null) : Promise.resolve(null),
    ]);
    return {
      usedBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? null,
      persisted,
    };
  } catch {
    return null;
  }
}

/** True when running as an installed app (home-screen PWA), including iOS Safari. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * Called once at startup. Requests persistence only for the installed app, so a first-time visitor in a
 * browser tab is never asked. The `appinstalled` handler in `install.ts` covers the moment of install.
 */
export function initPersistentStorage(): void {
  if (isStandalone()) void requestPersistentStorage();
}
