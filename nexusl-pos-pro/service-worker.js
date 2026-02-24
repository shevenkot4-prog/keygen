
const CACHE_NAME = 'nexus-erp-static-v4';
const DATA_CACHE_NAME = 'nexus-erp-data-v1';

// Activos críticos que deben estar disponibles inmediatamente
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/index.tsx', // En desarrollo/local, esto es necesario. En build prod sería el bundle.
  
  // CDN External Libs (Copiadas exactamente de index.html)
  'https://cdn.tailwindcss.com',
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
  'https://fonts.googleapis.com/icon?family=Material+Icons|Material+Icons+Round',
  
  // ESM Modules Core
  'https://esm.sh/react@18.3.1',
  'https://esm.sh/react/p/react@18.3.1',
  'https://esm.sh/react-dom@18.3.1',
  'https://esm.sh/react-dom@18.3.1/client',
  'https://esm.sh/jspdf@2.5.1',
  'https://esm.sh/dexie@4.0.8',
  'https://esm.sh/zustand@5.0.1',
  'https://esm.sh/framer-motion@11.13.1',
  'https://esm.sh/jsbarcode@3.11.6',
  'https://esm.sh/html5-qrcode@2.3.8',
  'https://esm.sh/zod@3.23.8',
  'https://esm.sh/@capacitor/app@6.0.0',
  'https://esm.sh/@capacitor/splash-screen@6.0.0',
  'https://esm.sh/@capacitor/status-bar@6.0.0'
];

// Instalación: Pre-caché de activos estáticos
self.addEventListener('install', (event) => {
  console.log('[Service Worker] Install');
  self.skipWaiting(); // Forzar activación inmediata
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Caching all: app shell and content');
      // Usamos addAll pero manejamos errores individuales para que no falle todo si un CDN cambia
      return Promise.all(
        STATIC_ASSETS.map(url => {
            return cache.add(url).catch(err => console.warn('[SW] Failed to cache:', url, err));
        })
      );
    })
  );
});

// Activación: Limpieza de cachés antiguas
self.addEventListener('activate', (event) => {
  console.log('[Service Worker] Activate');
  event.waitUntil(
    caches.keys().then((keyList) => {
      return Promise.all(
        keyList.map((key) => {
          if (key !== CACHE_NAME && key !== DATA_CACHE_NAME) {
            console.log('[Service Worker] Removing old cache', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Estrategia de Fetch
self.addEventListener('fetch', (event) => {
  let url;
  try {
    url = new URL(event.request.url);
  } catch (e) {
    // Ignore invalid URLs (e.g. data:, chrome-extension:, etc)
    return;
  }

  // 1. Estrategia: Cache First (Falling back to Network) para Activos Estáticos Externos (CDNs, Fonts, Images)
  if (
      url.hostname.includes('esm.sh') || 
      url.hostname.includes('googleapis.com') || 
      url.hostname.includes('gstatic.com') ||
      url.hostname.includes('cdn.tailwindcss.com') ||
      url.pathname.match(/\.(png|jpg|jpeg|svg|ico)$/)
  ) {
    event.respondWith(
      caches.match(event.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(event.request).then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic' && response.type !== 'cors') {
            return response;
          }
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return response;
        }).catch(() => {
           return new Response('Network error happening', { status: 408, headers: { 'Content-Type': 'text/plain' } });
        });
      })
    );
    return;
  }

  // 2. Estrategia: Network First (Falling back to Cache) para HTML y Código de la App
  if (event.request.mode === 'navigate' || url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return response;
        })
        .catch(() => {
          return caches.match(event.request).then((cachedResponse) => {
              if (cachedResponse) return cachedResponse;
              if (event.request.mode === 'navigate') {
                  return caches.match('/index.html');
              }
              return null;
          });
        })
    );
    return;
  }
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  const urlToOpen = event.notification.data?.url || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      if (clientList.length > 0) {
        let client = clientList[0];
        if ('navigate' in client) {
            client.focus();
            return client.navigate(urlToOpen);
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});
