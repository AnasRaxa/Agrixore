/**
 * Where the Agrixore API lives, or null when the app has no server (development without VITE_API_BASE_URL).
 * - VITE_API_BASE_URL when it is set (for example http://localhost:4000 in development).
 * - Otherwise, in a production build, the same site: the API is served at /api on the app's own address.
 */
export function apiBase(): string | null {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (configured !== undefined && configured !== '') return configured.replace(/\/+$/, '');
  return import.meta.env.PROD ? '' : null;
}

/** True when the app has a server to talk to. */
export const hasApi = (): boolean => apiBase() !== null;
