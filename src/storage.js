import {createClient} from '@supabase/supabase-js';

const {VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY} = import.meta.env;
export const backend = VITE_SUPABASE_URL && VITE_SUPABASE_PUBLISHABLE_KEY
  ? createClient(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, {auth: {flowType: 'pkce'}})
  : null;

export const emptyLibrary = {
  liked: [], playlists: [], history: [], artists: [], albums: [], genres: [], recordHistory: true, name: '', follows: [],
};

export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The in-memory session remains usable if browser storage is unavailable.
  }
}
