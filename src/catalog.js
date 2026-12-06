const endpoint = 'https://api.audius.co/v1';
const appName = 'Zest';

export function formatSeconds(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function https(value) {
  return typeof value === 'string' && value.startsWith('https://') ? value : '';
}

export function trackFrom(raw) {
  if (!raw?.id || !/^[a-z0-9]+$/i.test(raw.id) || !raw.title || !raw.user?.name ||
      !raw.is_streamable || raw.is_available === false || raw.is_unlisted ||
      raw.is_stream_gated || raw.stream_conditions || raw.is_preview ||
      !Number.isFinite(raw.duration) || raw.duration <= 0) return null;
  return {
    id: raw.id, title: raw.title, artist: raw.user.name, artistId: raw.user.id,
    album: raw.album_backlink?.playlist_name || '', albumId: raw.album_backlink?.playlist_id || '',
    duration: raw.duration, genre: raw.genre || '', mood: raw.mood || '',
    image: https(raw.artwork?.['480x480']) || https(raw.artwork?.['150x150']),
    link: raw.permalink?.startsWith('/') ? `https://audius.co${raw.permalink}` : 'https://audius.co',
    src: `${endpoint}/tracks/${raw.id}/stream?app_name=${appName}`,
  };
}

export function tracksFrom(list) {
  return [...new Map((list || []).map(trackFrom).filter(Boolean).map(track => [track.id, track])).values()];
}

export function artistFrom(raw) {
  return {id: raw.id, title: raw.name, subtitle: raw.handle, description: raw.bio,
    image: https(raw.profile_picture?.['480x480']) || https(raw.profile_picture?.['150x150'])};
}

export function albumFrom(raw) {
  return {id: raw.id, title: raw.playlist_name, subtitle: raw.user?.name,
    description: raw.description, image: https(raw.artwork?.['480x480']) || https(raw.artwork?.['150x150'])};
}

export async function catalog(path, params = {}, signal) {
  const query = new URLSearchParams({app_name: appName, ...params});
  if (import.meta.env?.VITE_AUDIUS_API_KEY) query.set('api_key', import.meta.env.VITE_AUDIUS_API_KEY);
  const response = await fetch(`${endpoint}${path}?${query}`, {signal});
  if (!response.ok) throw new Error(response.status === 429 ? 'The catalog is busy. Try again shortly.' : 'The music catalog could not load.');
  return (await response.json()).data;
}

export const languages = ['Hindi', 'Malayalam', 'Kannada', 'Tamil', 'English', 'Telugu', 'Punjabi'];
export const moods = ['Chill', 'Energetic', 'Peaceful', 'Upbeat'];

export function recommend(pool, liked, history, artists, genres, hour) {
  const recent = new Set(history.slice(0, 12).map(event => event.track.id));
  const weight = new Map();
  const add = (key, points) => key && weight.set(key, (weight.get(key) || 0) + points);
  for (const track of [...liked, ...history.slice(0, 60).map(event => event.track)]) {
    add(track.artistId, 3);
    add(track.genre, 2);
    add(track.mood, 1);
  }
  for (const artist of artists) add(artist.id, 8);
  for (const genre of genres) add(genre, 6);
  const score = track => (weight.get(track.artistId) || 0) + (weight.get(track.genre) || 0) +
    (weight.get(track.mood) || 0) + (hour < 8 || hour > 20 ? Number(track.mood === 'Chill') : 0) -
    (recent.has(track.id) ? 20 : 0);
  return [...pool].sort((first, second) => score(second) - score(first));
}

const bach = [
  ['01', 'Prelude No. 1 in C major, BWV 846', 162.92, 'b/b6'],
  ['22', 'Fugue No. 11 in F major, BWV 856', 87.47, 'b/bd'],
  ['38', 'Fugue No. 19 in A major, BWV 864', 116.56, '2/24'],
];

export const openTracks = bach.map(([number, title, duration, folder]) => {
  const file = encodeURIComponent(`Kimiko Ishizaka - Bach - Well-Tempered Clavier, Book 1 - ${number} ${title}.ogg`.replaceAll(' ', '_'));
  return {
    id: `open-bach-${number}`, title, artist: 'Kimiko Ishizaka', artistId: 'ishizaka',
    album: 'The Well-Tempered Clavier, Book 1', albumId: 'openbach',
    duration, genre: 'Classical', mood: 'Peaceful', image: '', license: 'CC0 1.0',
    link: `https://commons.wikimedia.org/wiki/File:${file}`,
    src: `https://upload.wikimedia.org/wikipedia/commons/${folder}/${file}`,
  };
});

export const openArtist = {id: 'ishizaka', title: 'Kimiko Ishizaka', subtitle: 'Piano', description: 'Performer of the Open Well-Tempered Clavier recordings.'};
export const openAlbum = {id: 'openbach', title: openTracks[0].album, subtitle: 'Kimiko Ishizaka', description: 'Selected preludes and fugues by Johann Sebastian Bach. These recordings are available under CC0 1.0.'};

export function sourceFor(track) {
  if (!track) return '';
  const open = openTracks.find(item => item.id === track.id);
  if (open) return open.src;
  if (!/^[a-z0-9]+$/i.test(track.id)) return '';
  const params = new URLSearchParams({app_name: appName});
  if (import.meta.env?.VITE_AUDIUS_API_KEY) params.set('api_key', import.meta.env.VITE_AUDIUS_API_KEY);
  return `${endpoint}/tracks/${track.id}/stream?${params}`;
}
