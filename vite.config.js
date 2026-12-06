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
const mediaPrefix = ${JSON.stringify(base + 'offline-audio/')};
async function offlineAudio(request) {
  const cache = await caches.open('zest-open-recordings-v1');
  const file = await cache.match(request.url);
  if (!file) return new Response(null, {status: 404});
  const audio = await file.blob();
  const headers = {'Content-Type': 'audio/ogg', 'Accept-Ranges': 'bytes'};
  const range = request.headers.get('Range');
  if (!range) return new Response(audio, {headers: {...headers, 'Content-Length': audio.size}});
  const match = /^bytes=(\\d+)-(\\d*)$/.exec(range);
  const start = match ? Number(match[1]) : audio.size;
  const end = match?.[2] ? Math.min(audio.size - 1, Number(match[2])) : audio.size - 1;
  if (start >= audio.size || end < start) {
    return new Response(null, {status: 416, headers: {'Content-Range': 'bytes */' + audio.size}});
  }
  return new Response(audio.slice(start, end + 1), {status: 206, headers: {
    ...headers, 'Content-Length': end - start + 1, 'Content-Range': 'bytes ' + start + '-' + end + '/' + audio.size,
  }});
}
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(key => key.startsWith('zest-shell-') && key !== cacheName).map(key => caches.delete(key)))
).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(mediaPrefix)) {
    event.respondWith(offlineAudio(event.request));
  } else if (event.request.mode === 'navigate') {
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
