import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {createHash} from 'node:crypto';

let base = '/';

export default defineConfig({
  plugins: [react(), {
    name: 'zest-offline-shell',
    apply: 'build',
    configResolved(config) { base = config.base; },
    generateBundle(_options, bundle) {
      const files = ['', 'manifest.webmanifest', 'zest.svg', 'zest-192.png', 'zest-512.png', ...Object.keys(bundle)].map(file => base + file);
      const version = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 10);
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: `
const cacheName = 'zest-shell-${version}';
const shell = ${JSON.stringify(files)};
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(key => key.startsWith('zest-shell-') && key !== cacheName).map(key => caches.delete(key)))
).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(cacheName).then(cache => cache.match(${JSON.stringify(base)}))));
  } else if (shell.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(event.request).then(hit => hit || fetch(event.request))));
  }
});
`,
      });
    },
  }],
});
