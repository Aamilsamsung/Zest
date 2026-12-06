import {openTracks} from './catalog';

const cacheName = 'zest-open-recordings-v1';

export function offlinePath(id) {
  return new URL(`${import.meta.env.BASE_URL}offline-audio/${id}.ogg`, location.origin).href;
}

export async function savedRecordings() {
  if (!('caches' in window)) return [];
  const cache = await caches.open(cacheName);
  const files = new Set((await cache.keys()).map(request => request.url));
  return openTracks.filter(track => files.has(offlinePath(track.id)));
}

export async function changeDownload(id, save) {
  const track = openTracks.find(item => item.id === id);
  if (!track || !('caches' in window)) throw new Error('Offline storage is unavailable.');
  const cache = await caches.open(cacheName);
  const path = offlinePath(id);
  if (!save) return cache.delete(path);
  const response = await fetch(track.src, {signal: AbortSignal.timeout(30000)});
  if (response.status !== 200 || !(response.headers.get('content-type') || '').includes('ogg')) {
    throw new Error('The full recording could not be downloaded.');
  }
  const audio = await response.blob();
  if (!audio.size || audio.size > 15000000) throw new Error('The recording could not be stored.');
  await cache.put(path, new Response(audio, {headers: {'Content-Type': 'audio/ogg'}}));
}
