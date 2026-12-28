/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope;

// Precache app shell, fonts, ONNX runtime, model and bundled content.
// API data is deliberately NOT cached here: it lives in IndexedDB with explicit "last updated" times.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
// The admin dashboard (/admin/) and the API (/api/) are served by the same site: never answer them with the farmer app.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/admin(\/|$)/, /^\/api(\/|$)/] }));

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});

clientsClaim();
