import {useEffect, useRef, useState} from 'react';
import {backend, emptyLibrary, read, write} from './storage';

export function useLibrary() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(() => ({...emptyLibrary, ...read('zest.guest.v2', {})}));
  const dataRef = useRef(data);
  const account = useRef(null);
  const writes = useRef(Promise.resolve());
  const guestKey = 'zest.guest.v2';

  function store(next) {
    dataRef.current = next;
    setData(next);
  }

  useEffect(() => {
    if (!backend) return;
    const {data: subscription} = backend.auth.onAuthStateChange((_event, session) => {
      const next = session?.user || null;
      if (account.current !== next?.id) {
        account.current = next?.id;
        store(next ? emptyLibrary : {...emptyLibrary, ...read(guestKey, {})});
        setReady(!next);
      }
      setUser(next);
    });
    return () => subscription.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let stopped = false;
    const id = user.id;
    async function load() {
      await writes.current;
      const previous = dataRef.current;
      const [library, playlists] = await Promise.all([
        backend.from('zest_library').select('kind,value'),
        backend.from('zest_playlists').select('*').or(`owner.eq.${id},collaborators.cs.{${id}}`),
      ]);
      if (stopped || account.current !== id || previous !== dataRef.current) return;
      if (library.error || playlists.error) {
        setError('Your cloud library could not be loaded. Check your connection and refocus this tab to retry.');
        return;
      }
      store({...emptyLibrary, ...Object.fromEntries(library.data.map(row => [row.kind, row.value])), playlists: playlists.data});
      setReady(true);
    }
    load();
    window.addEventListener('focus', load);
    return () => { stopped = true; window.removeEventListener('focus', load); };
  }, [user?.id]);

  function update(kind, change) {
    if (!ready) return;
    const value = change(dataRef.current[kind]);
    const next = {...dataRef.current, [kind]: value};
    store(next);
    if (!user) return write(guestKey, next);
    const id = user.id;
    writes.current = writes.current.then(async () => {
      if (account.current !== id) return;
      const {error: issue} = await backend.from('zest_library').upsert({owner: id, kind, value});
      if (issue && account.current === id) setError('A library change could not sync. Check your connection and try again.');
    });
  }

  async function changePlaylist(id, changes) {
    if (!ready) return false;
    const previous = dataRef.current.playlists.find(list => list.id === id);
    if (user) {
      let result;
      if (!changes) result = await backend.from('zest_playlists').delete().eq('id', id).select('id').single();
      else if (!previous) result = await backend.from('zest_playlists').insert({id, ...changes}).select().single();
      else if (previous.owner !== user.id) {
        result = await backend.rpc('zest_edit_collaborative_playlist', {target: id, expected: previous.tracks, replacement: changes.tracks});
        if (!result.data && !result.error) result.error = {message: 'Reload the playlist to get its latest version.'};
      } else {
        let query = backend.from('zest_playlists').update(changes).eq('id', id);
        if (changes.tracks) query = query.eq('tracks', JSON.stringify(previous.tracks));
        result = await query.select().single();
      }
      if (account.current !== user.id) return false;
      if (result.error) { setError('The playlist could not be saved. Refresh it and try again.'); return false; }
      if (result.data?.name) changes = result.data;
    }
    const playlists = dataRef.current.playlists;
    const next = {...dataRef.current, playlists: changes
      ? (previous ? playlists.map(list => list.id === id ? {...list, ...changes} : list) : [...playlists, {id, tracks: [], artwork: '', ...changes}])
      : playlists.filter(list => list.id !== id)};
    store(next);
    if (!user) write(guestKey, next);
    return true;
  }

  function toggle(kind, item) {
    update(kind, items => items.some(entry => entry.id === item.id) ? items.filter(entry => entry.id !== item.id) : [...items, item]);
  }

  function listen(track) {
    if (!dataRef.current.recordHistory) return;
    update('history', history => [{id: crypto.randomUUID(), track, at: new Date().toISOString()}, ...history].slice(0, 400));
  }

  return {user, ready, data, update, toggle, listen, changePlaylist, error, setError};
}
