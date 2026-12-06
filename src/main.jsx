import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  AudioLines, Home, Search, Compass, Library, Plus, Heart, Play, Pause, SkipBack, SkipForward, Shuffle,
  Repeat, Repeat1, Volume2, VolumeX, ListMusic, ArrowRight, ArrowLeft, ArrowUp, ArrowDown, Menu, X,
  Clock3, Music2, Disc3, ChartNoAxesColumn, Settings, UserRound, Maximize, GripVertical,
} from 'lucide-react';
import {albumFrom, artistFrom, catalog, formatSeconds, languages, moods, openTracks, openArtist, openAlbum, recommend, tracksFrom} from './catalog';
import {backend} from './storage';
import {usePlayer} from './player';
import {useLibrary} from './library';
import {changeDownload, savedRecordings} from './offline';
import './styles.css';

const navigation = [
  ['home', Home, 'Home'], ['search', Search, 'Search'], ['discover', Compass, 'Discover'], ['library', Library, 'Library'],
];
const secondary = [
  ['liked', Heart, 'Liked songs'], ['recent', Clock3, 'Recently played'], ['history', ListMusic, 'Listening history'],
  ['stats', ChartNoAxesColumn, 'Statistics'], ['settings', Settings, 'Settings'],
];
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const artistId = /^[a-z0-9]+$/i;
const mediaLink = value => value?.startsWith('https://') ? value : undefined;

function useRoute() {
  const read = () => location.hash.slice(2).split('/');
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const listen = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', listen);
    return () => window.removeEventListener('hashchange', listen);
  }, []);
  return route;
}

function useRequest(load, dependencies, delay = 0) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState({loading: true});
  useEffect(() => {
    const controller = new AbortController();
    setState({loading: true});
    const timer = setTimeout(async () => {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setState({data});
      } catch (issue) {
        if (!controller.signal.aborted) setState({error: issue.message});
      }
    }, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [...dependencies, attempt]);
  return {...state, retry: () => retry(value => value + 1)};
}

function Artwork({src, className = ''}) {
  const [broken, setBroken] = useState('');
  return <span className={`artwork ${className}`}>
    {mediaLink(src) && broken !== src ? <img src={src} alt="" loading="lazy" onError={() => setBroken(src)}/> : <Music2 aria-hidden="true"/>}
  </span>;
}

function IconButton({label, icon: Icon, active, className = '', ...props}) {
  return <button className={`icon-button ${active ? 'active' : ''} ${className}`} title={label} aria-label={label} {...props}><Icon size={18}/></button>;
}

function Empty({children, action}) {
  return <div className="empty-state"><Music2 aria-hidden="true"/><p>{children}</p>{action}</div>;
}

function RequestView({state, children}) {
  if (state.loading) return <div role="status" aria-label="Loading catalog" className="skeletons">{[1, 2, 3, 4].map(id => <span key={id}/>)}</div>;
  if (state.error) return <Empty action={<button className="secondary-btn" onClick={state.retry}>Retry</button>}>{state.error}</Empty>;
  return children(state.data);
}

function TrackList({tracks, player, library, add, extra, empty = 'No tracks here yet.'}) {
  if (!tracks.length) return <Empty>{empty}</Empty>;
  return <div className="song-list">
    {tracks.map((track, index) => {
      const liked = library.data.liked.some(item => item.id === track.id);
      return <div className={`song-row ${player.current?.id === track.id ? 'song-active' : ''}`} key={track.eventId || track.id}>
        <span className="song-index">{player.current?.id === track.id && player.playing ? <span className="equalizer"><i/><i/><i/></span> : index + 1}</span>
        <Artwork src={track.image}/>
        <div className="song-meta">
          <button className="song-title" onClick={() => player.play(track, tracks)}>{track.title}</button>
          {track.artistId ? <a href={`#/artist/${track.artistId}`}>{track.artist}</a> : <span>{track.artist}</span>}
        </div>
        <span className="song-album truncate">{track.albumId ? <a href={`#/album/${track.albumId}`}>{track.album}</a> : track.album || track.genre}</span>
        <span className="duration">{formatSeconds(track.duration)}</span>
        <IconButton label={liked ? 'Unlike song' : 'Like song'} icon={Heart} active={liked} aria-pressed={liked} onClick={() => library.toggle('liked', track)}/>
        <IconButton label={`Add ${track.title} to playlist`} icon={Plus} onClick={() => add(track)}/>
        <IconButton label={`Queue ${track.title}`} icon={ListMusic} onClick={() => player.enqueue(track)}/>
        {extra && <div className="row-extra">{extra(track, index)}</div>}
      </div>;
    })}
  </div>;
}

function Tiles({items, type}) {
  return <div className="collection-grid">{items.map(item => <a key={item.id} className="collection" href={`#/${type}/${item.id}`}>
    <Artwork src={item.image} className="tile-cover"/><h3>{item.title}</h3><p>{item.subtitle}</p>
  </a>)}</div>;
}

function SearchPage({list, initial = ''}) {
  const [query, setQuery] = useState(initial);
  const [filter, setFilter] = useState('Songs');
  const [pageCount, setPageCount] = useState(1);
  useEffect(()=>setPageCount(1),[query,filter]);
  const term = query.trim();
  const state = useRequest(async signal => {
    if (!term) return [];
    const params = {query: term, limit: 32};
    if (filter === 'Artists') {
      const local = openArtist.title.toLowerCase().includes(term.toLowerCase()) ? [openArtist] : [];
      return [...local, ...(await catalog('/users/search', params, signal).catch(error => {
        if (local.length) return [];
        throw error;
      }) || []).map(artistFrom)];
    }
    if (filter === 'Albums') {
      const local = openAlbum.title.toLowerCase().includes(term.toLowerCase()) ? [openAlbum] : [];
      return [...local, ...(await catalog('/playlists/search', {...params, limit: 80}, signal).catch(error => {
        if (local.length) return [];
        throw error;
      }) || []).filter(album => album.is_album).map(albumFrom)];
    }
    const local = openTracks.filter(track => [track.title, track.artist, track.album, 'Bach'].join(' ').toLowerCase().includes(term.toLowerCase()));
    const pages = await Promise.allSettled(Array.from({length:pageCount},(_,index)=>catalog('/tracks/search', {...params,offset:index*32}, signal)));
    const remote = await Promise.resolve().then(()=>{if(pages[0].status==='rejected') throw pages[0].reason; return pages.filter(p=>p.status==='fulfilled').flatMap(p=>p.value || []);}).catch(error => {
      if (local.length) return [];
      throw error;
    });
    return [...local, ...tracksFrom(remote)];
  }, [term, filter, pageCount], 300);
  return <>
    <h1 className="page-title">Search</h1>
    <label className="search-field"><Search size={21}/><input aria-label="Search catalog" type="search" maxLength={100} placeholder="Songs, artists, albums" value={query} onChange={event => setQuery(event.target.value)}/></label>
    <div className="pills">{['Songs', 'Artists', 'Albums'].map(name => <button aria-pressed={filter === name} key={name} onClick={() => setFilter(name)}>{name}</button>)}</div>
    {term ? <RequestView state={state}>{results => results.length
      ? (filter === 'Songs' ? <>{list(results)}{results.length >= pageCount*32 && <button className="secondary-btn" onClick={()=>setPageCount(n=>n+1)}>Load more songs</button>}</> : <Tiles items={results} type={filter === 'Artists' ? 'artist' : 'album'}/>)
      : <Empty>No results for “{term}”.</Empty>}</RequestView>
      : <><h2>Browse by language</h2><div className="pills">{languages.map(language => <button key={language} onClick={() => setQuery(language)}>{language}</button>)}</div></>}
  </>;
}

function CatalogDetail({id, kind, list, library, player}) {
  const state = useRequest(async signal => {
    if (kind === 'artist' && id === openArtist.id) return {item: openArtist, tracks: openTracks};
    if (kind === 'album' && id === openAlbum.id) return {item: openAlbum, tracks: openTracks};
    if (!artistId.test(id || '')) throw new Error('This catalog link is invalid.');
    const base = kind === 'artist' ? 'users' : 'playlists';
    const [raw, tracks] = await Promise.all([
      catalog(`/${base}/${id}`, {}, signal), catalog(`/${base}/${id}/tracks`, {limit: 50}, signal),
    ]);
    const item = Array.isArray(raw) ? raw[0] : raw;
    if (!item) throw new Error('This release could not be found.');
    return {item: kind === 'artist' ? artistFrom(item) : albumFrom(item), tracks: tracksFrom(tracks)};
  }, [id, kind]);
  const category = kind === 'artist' ? 'artists' : 'albums';
  return <RequestView state={state}>{({item, tracks}) => <>
    <div className="playlist-detail"><Artwork src={item.image} className="detail-cover"/><div>
      <span className="overline">{kind}</span><h1>{item.title}</h1><p>{item.subtitle}</p><p>{item.description}</p>
      <button className="secondary-btn" onClick={() => library.toggle(category, item)}>
        {library.data[category].some(saved => saved.id === id) ? (kind === 'artist' ? 'Unfollow' : 'Remove album') : (kind === 'artist' ? 'Follow artist' : 'Save album')}
      </button>
    </div></div>
    <div className="album-actions"><button className="player-play" aria-label="Play album or artist" disabled={!tracks.length} onClick={()=>player.play(tracks[0],tracks)}><Play fill="currentColor"/></button><IconButton label="Shuffle collection" icon={Shuffle} active={player.shuffle} onClick={()=>player.setShuffle(!player.shuffle)}/></div><div className="album-track-header"><span>#</span><span>Title</span><span>Duration</span></div>{list(tracks)}
  </>}</RequestView>;
}

function Queue({player}) {
  return <><h2>Queue</h2>{player.queue.length ? <ol className="queue-list">{player.queue.map((track, index) =>
    <li key={`${track.id}-${index}`}>
      <Artwork src={track.image}/><button className="song-title" onClick={() => player.play(track)}>{track.title}<small>{track.artist}</small></button>
      <IconButton label="Move up" icon={ArrowUp} disabled={!index} onClick={() => player.move(index, index - 1)}/>
      <IconButton label="Move down" icon={ArrowDown} disabled={index === player.queue.length - 1} onClick={() => player.move(index, index + 1)}/>
      <IconButton label="Remove from queue" icon={X} onClick={() => player.setQueue(items => items.filter((_, position) => position !== index))}/>
    </li>)}</ol> : <Empty>Add a song to start a queue.</Empty>}
    {!!player.queue.length && <button className="secondary-btn" onClick={() => player.setQueue([])}>Clear queue</button>}
  </>;
}

function Controls({player, compact = false}) {
  const {advance, current, playing, repeat, shuffle, toggle} = player;
  return <div className={`player-controls ${compact ? 'compact-controls' : ''}`}>
    <IconButton label="Shuffle" icon={Shuffle} aria-pressed={shuffle} active={shuffle} className="optional" onClick={() => player.setShuffle(!shuffle)}/>
    <IconButton label="Previous track" icon={SkipBack} disabled={!current} onClick={() => advance(-1)}/>
    <button className="player-play" aria-label={playing ? 'Pause' : 'Play'} disabled={!current} onClick={toggle}>{playing ? <Pause size={19} fill="currentColor"/> : <Play size={19} fill="currentColor"/>}</button>
    <IconButton label="Next track" icon={SkipForward} disabled={!current} onClick={() => advance(1)}/>
    <IconButton label={`Repeat: ${repeat}`} icon={repeat === 'track' ? Repeat1 : Repeat} active={repeat !== 'off'} className="optional"
      onClick={() => player.setRepeat({off: 'queue', queue: 'track', track: 'off'}[repeat])}/>
  </div>;
}

function Seek({player}) {
  return <div className="progress"><span>{formatSeconds(player.time)}</span>
    <input type="range" min="0" max={player.length || 1} step="0.1" value={Math.min(player.time, player.length || 1)}
      aria-label="Seek" disabled={!player.length} onChange={event => player.seek(Number(event.target.value))}/>
    <span>{formatSeconds(player.length || player.current?.duration)}</span></div>;
}

function Volume({player}) {
  return <><IconButton icon={player.muted || !player.volume ? VolumeX : Volume2} label={player.muted ? 'Unmute' : 'Mute'}
    onClick={() => player.setMuted(!player.muted)}/>
    <input className="volume" type="range" min="0" max="1" step="0.01" value={player.muted ? 0 : player.volume}
      aria-label="Volume" onChange={event => { player.setVolume(Number(event.target.value)); player.setMuted(false); }}/>
  </>;
}

function NowPlaying({player, downloads, refreshDownloads}) {
  const [busy, setBusy] = useState(false);
  const frame = useRef(null);
  if (!player.current) return <><h1>Now playing</h1><Empty>Select a track to start listening.</Empty></>;
  const download = downloads.some(item => item.id === player.current.id);
  async function saveRecording() {
    setBusy(true);
    try {
      await changeDownload(player.current.id, !download);
      await refreshDownloads();
    } catch (error) {
      player.setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="now-page" ref={frame}>
    <Artwork src={player.current.image} className="now-cover"/>
    <h1>{player.current.title}</h1><a href={`#/artist/${player.current.artistId}`}>{player.current.artist}</a>
    {player.loading && <p role="status">Buffering audio…</p>}
    <Seek player={player}/><Controls player={player}/>
    <div className="detail-actions">
      <Volume player={player}/>
      <label>Speed <select value={player.speed} onChange={event => player.setSpeed(Number(event.target.value))}>
        {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
      </select></label>
      {document.fullscreenEnabled && <IconButton label="Toggle fullscreen" icon={Maximize} onClick={() => {
        const result = document.fullscreenElement ? document.exitFullscreen() : frame.current.requestFullscreen();
        result.catch(() => player.setError('Fullscreen is unavailable in this browser.'));
      }}/>}
    </div>
    <div className="pills"><a href="#/queue">Queue</a>
      {player.current.license && 'caches' in window && <button onClick={saveRecording} disabled={busy}>
        {busy ? 'Working…' : download ? 'Remove offline copy' : 'Save for offline'}
      </button>}
      <a href={mediaLink(player.current.link)} target="_blank" rel="noreferrer">{player.current.license ? 'Recording and CC0 license ↗' : 'Track on Audius ↗'}</a></div>
  </section>;
}

function Auth({user}) {
  const [registration, setRegistration] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <><h1>Signed in</h1><a href="#/profile">Open your profile</a></>;
  if (!backend) return <><h1>Account</h1><Empty>Cloud accounts are unavailable on this deployment. You can listen and save a library on this device.</Empty></>;
  const redirectTo = location.origin + location.pathname;
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setMessage('');
    const fields = new FormData(event.currentTarget);
    const credentials = {email: fields.get('email'), password: fields.get('password')};
    const {error} = registration
      ? await backend.auth.signUp({...credentials, options: {emailRedirectTo: redirectTo}})
      : await backend.auth.signInWithPassword(credentials);
    setBusy(false);
    if (error) setMessage(error.message);
    else if (registration) setMessage('Check your email to confirm your account.');
    else location.hash = '/profile';
  }
  return <><h1>{registration ? 'Create your account' : 'Log in to Zest'}</h1>
    <form className="form" onSubmit={submit}>
      <label>Email<input name="email" type="email" autoComplete="email" required/></label>
      <label>Password<input name="password" type="password" autoComplete={registration ? 'new-password' : 'current-password'} minLength={8} required/></label>
      <button className="primary-btn" disabled={busy}>{registration ? 'Register' : 'Log in'}</button>
      {import.meta.env.VITE_GOOGLE_AUTH === 'true' && <button type="button" className="secondary-btn" onClick={async () => {
        const {error} = await backend.auth.signInWithOAuth({provider: 'google', options: {redirectTo}});
        if (error) setMessage(error.message);
      }}>Continue with Google</button>}
      <button type="button" className="text-btn" onClick={() => { setRegistration(!registration); setMessage(''); }}>
        {registration ? 'Already registered? Log in' : 'Create an account'}
      </button>
      <p role="status">{message}</p>
    </form></>;
}

function Playlist({item, owner, onChange, player, list}) {
  const dragging = useRef(null);
  const [changed, setChanged] = useState('');
  const editable = owner || item.collaborators?.length !== undefined && item.canEdit;
  function reorder(from, to) {
    if (!Number.isInteger(from) || to < 0 || to >= item.tracks.length || from === to) return;
    const tracks = [...item.tracks];
    tracks.splice(to, 0, ...tracks.splice(from, 1));
    onChange({tracks});
  }
  return <>
    <div className="playlist-detail"><Artwork src={item.artwork} className="detail-cover"/>
      <div><span className="overline">Playlist</span><h1>{item.name}</h1><p>{item.tracks.length} tracks · {item.published ? 'Public' : 'Private'}</p></div>
    </div>
    <div className="detail-actions">
      <button className="primary-btn" disabled={!item.tracks.length} onClick={() => player.play(item.tracks[0], item.tracks)}><Play size={16}/> Play playlist</button>
      {item.published && <button className="secondary-btn" onClick={async () => {
        try { await navigator.clipboard.writeText(location.href); setChanged('Link copied.'); }
        catch { setChanged(location.href); }
      }}>Copy public link</button>}
      <span role="status">{changed}</span>
    </div>
    {owner && <details className="playlist-settings"><summary>Edit playlist</summary><form className="form" key={item.id} onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const name = fields.get('name').trim();
      const artwork = fields.get('artwork').trim();
      const collaborators = String(fields.get('collaborators') || '').split(',').map(value => value.trim()).filter(Boolean);
      if (!name || artwork && !mediaLink(artwork) || collaborators.some(id => !uuid.test(id)) || collaborators.length > 25) {
        setChanged('Enter a title, an HTTPS artwork URL, and valid collaborator IDs.'); return;
      }
      onChange({name, artwork, ...(backend && item.owner ? {published: fields.has('published'), collaborators: [...new Set(collaborators)]} : {})});
    }}>
      <label>Name<input name="name" maxLength={60} required defaultValue={item.name}/></label>
      <label>Artwork URL<input name="artwork" type="url" maxLength={1500} defaultValue={item.artwork}/></label>
      {item.owner && <>
        <label className="checkbox"><input type="checkbox" name="published" defaultChecked={item.published}/> Public playlist</label>
        <label>Collaborator profile IDs, separated by commas<input name="collaborators" defaultValue={item.collaborators?.join(', ')}/></label>
      </>}
      <button className="primary-btn">Save changes</button>
      <button className="text-btn" type="button" onClick={() => confirm('Delete this playlist?') && onChange(null)}>Delete playlist</button>
    </form></details>}
    {list(item.tracks, editable ? (track, index) => <div className="reorder" onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault(); reorder(dragging.current, index); dragging.current = null;
    }}>
      <span draggable onDragStart={event => { dragging.current = index; event.dataTransfer.setData('text/plain', track.id); }} onDragEnd={() => {dragging.current = null;}} title="Drag to reorder"><GripVertical size={17}/></span>
      <IconButton label="Move song up" icon={ArrowUp} disabled={!index} onClick={() => reorder(index, index - 1)}/>
      <IconButton label="Move song down" icon={ArrowDown} disabled={index === item.tracks.length - 1} onClick={() => reorder(index, index + 1)}/>
      <IconButton label="Remove song" icon={X} onClick={() => onChange({tracks: item.tracks.filter(entry => entry.id !== track.id)})}/>
    </div> : undefined)}
  </>;
}

function PlaylistPage({id, library, player, list}) {
  const saved = library.data.playlists.find(item => item.id === id);
  const state = useRequest(async signal => {
    if (saved || !backend || !uuid.test(id || '')) return null;
    const {data, error} = await backend.from('zest_playlists').select('*').eq('id', id).abortSignal(signal).maybeSingle();
    if (error) throw error;
    return data;
  }, [id, Boolean(saved), library.user?.id]);
  function render(item) {
    if (!item) return <Empty>This playlist is private or unavailable.</Empty>;
    return <Playlist key={id} item={{...item, canEdit: Boolean(saved)}} owner={Boolean(saved && (!saved.owner || saved.owner === library.user?.id))}
      player={player} list={list} onChange={async changes => {
        if (await library.changePlaylist(id, changes) && !changes) location.hash = '/library';
      }}/>;
  }
  return saved ? render(saved) : <RequestView state={state}>{render}</RequestView>;
}

function PlaylistDialog({track, library, close}) {
  const dialog = useRef(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  async function add(id, changes, go = false) {
    setBusy(true);
    if (await library.changePlaylist(id, changes)) {
      close();
      if (go) location.hash = `/playlist/${id}`;
    } else setBusy(false);
  }
  return <dialog ref={dialog} onCancel={close}>
    <header><h2>{track ? 'Add to playlist' : 'Create playlist'}</h2><IconButton label="Close" icon={X} onClick={close}/></header>
    {track && library.data.playlists.map(playlist => <button key={playlist.id} className="library-link"
      disabled={busy || playlist.tracks.some(item => item.id === track.id) || playlist.tracks.length >= 250}
      onClick={() => add(playlist.id, {tracks: [...playlist.tracks, track]})}><ListMusic size={17}/>{playlist.name}</button>)}
    <form className="form" onSubmit={event => {
      event.preventDefault();
      if (name.trim()) add(crypto.randomUUID(), {name: name.trim(), tracks: track ? [track] : []}, true);
    }}><label>New playlist name<input value={name} required maxLength={60} onChange={event => setName(event.target.value)}/></label>
      <button className="primary-btn" disabled={busy || !library.ready}>Create playlist</button>
      {library.error && <p role="alert">{library.error}</p>}
    </form>
  </dialog>;
}

function Profile({library}) {
  const {user, data, update} = library;
  const [message, setMessage] = useState('');
  return <><h1>Profile</h1><p>{user?.email || 'Guest library on this device'}</p>
    {user ? <><p>Your profile ID <code className="wrap">{user.id}</code></p>
      <form className="form" onSubmit={event => {
        event.preventDefault(); update('name', () => new FormData(event.currentTarget).get('name').trim()); setMessage('Display name saved.');
      }}><label>Display name<input name="name" maxLength={60} defaultValue={data.name}/></label><button className="primary-btn">Save profile</button></form>
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const id = new FormData(event.currentTarget).get('profile').trim();
        if (!uuid.test(id) || id === user.id) { setMessage('Enter another listener’s profile ID.'); return; }
        update('follows', entries => [...new Set([...entries, id])].slice(0, 100));
        event.currentTarget.reset();
      }}><label>Follow by profile ID<input required name="profile"/></label><button className="secondary-btn">Follow listener</button></form>
      <ul className="follow-list">{data.follows.map(id => <li key={id}><code>{id}</code> <button className="text-btn" onClick={() => update('follows', entries => entries.filter(entry => entry !== id))}>Unfollow</button></li>)}</ul>
      <p role="status">{message}</p>
      <button className="secondary-btn" onClick={async () => {
        const {error} = await backend.auth.signOut();
        setMessage(error ? error.message : 'Signed out.');
      }}>Sign out</button></>
      : <a href="#/login" className="secondary-btn">Log in or register</a>}
  </>;
}

function Preferences({library}) {
  const [message, setMessage] = useState('');
  const {data, update, user} = library;
  return <><h1>Settings</h1>
    <section className="settings-section"><h2>Privacy</h2>
      <label className="checkbox"><input type="checkbox" checked={data.recordHistory} onChange={event => {
        const checked = event.target.checked; update('recordHistory', () => checked);
      }}/> Record listening history</label>
      <button className="secondary-btn" disabled={!data.history.length} onClick={() => confirm('Clear listening history?') && update('history', () => [])}>Clear history</button>
      {user && <button className="text-btn" onClick={async () => {
        if (!confirm('Permanently delete your Zest account and cloud library?')) return;
        const {error} = await backend.rpc('zest_delete_account');
        if (error) { setMessage(error.message); return; }
        await backend.auth.signOut({scope: 'local'});
        location.hash = '/';
      }}>Delete account</button>}
      <p role="status">{message}</p>
    </section>
    <section className="settings-section"><h2>Preferred genres</h2><div className="pills">
      {['Electronic', 'Hip-Hop/Rap', 'Pop', 'Jazz', 'Classical', 'Rock', 'Ambient', 'World'].map(genre =>
        <button key={genre} aria-pressed={data.genres.includes(genre)} onClick={() => update('genres', items =>
          items.includes(genre) ? items.filter(item => item !== genre) : [...items, genre])}>{genre}</button>)}
    </div></section>
    <section className="settings-section"><h2>Copyright</h2><p>Include the track’s Audius link and details about the rights you represent.</p>
      {import.meta.env.VITE_COPYRIGHT_EMAIL && <a href={`mailto:${import.meta.env.VITE_COPYRIGHT_EMAIL}?subject=Zest%20copyright%20report`}>Contact Zest about copyright</a>}
      <a href="https://help.audius.co/product/what-are-the-audius-copyright-policies-and-processes" target="_blank" rel="noreferrer">Report content to Audius ↗</a>
    </section>
  </>;
}

function History({data, list, recent = false}) {
  const events = recent ? [...new Map(data.history.slice().reverse().map(event => [event.track.id, event])).values()]
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 24) : data.history;
  return <><h1>{recent ? 'Recently played' : 'Listening history'}</h1>
    {list(events.map(event => ({...event.track, eventId: event.id})), (_, index) =>
      <time dateTime={events[index].at}>{new Date(events[index].at).toLocaleString()}</time>)}
  </>;
}

function Stats({data}) {
  const artists = new Map();
  const days = new Map();
  for (const {track, at} of data.history) {
    artists.set(track.artist, (artists.get(track.artist) || 0) + 1);
    const day = new Date(at).toLocaleDateString();
    days.set(day, (days.get(day) || 0) + 1);
  }
  function ranking(entries) {
    return <ol className="stats-rank">{entries.map(([title, count]) => <li key={title}><span>{title}</span><strong>{count}</strong></li>)}</ol>;
  }
  return <><h1>Listening statistics</h1>{data.history.length ? <>
    <div className="metrics"><div><strong>{data.history.length}</strong> Track starts</div><div><strong>{artists.size}</strong> Artists</div>
      <div><strong>{new Set(data.history.map(event => event.track.id)).size}</strong> Unique tracks</div></div>
    <h2>Top artists</h2>{ranking([...artists].sort((a, b) => b[1] - a[1]).slice(0, 10))}
    <h2>Recent activity</h2>{ranking([...days].slice(0, 7))}
  </> : <Empty>Play a few tracks with listening history enabled to see your statistics.</Empty>}</>;
}

function App() {
  const [page = '', id] = useRoute();
  const active = page || 'home';
  const [menu, setMenu] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [nowOpen, setNowOpen] = useState(true);
  const [collapsed, setCollapsed] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [dialog, setDialog] = useState(null);
  const library = useLibrary();
  const [downloads, setDownloads] = useState([]);
  async function refreshDownloads() {
    setDownloads(await savedRecordings());
  }
  const player = usePlayer(library.listen, downloads);
  useEffect(() => { refreshDownloads().catch(() => {}); }, []);
  const home = useRequest(async signal => {
    const batches = await Promise.allSettled([catalog('/tracks/trending', {limit: 50}, signal), ...['Pop','Rock','Hip-Hop/Rap','Electronic','Jazz'].map(genre => catalog('/tracks/trending', {genre, limit: 20}, signal))]);
    const available = batches.filter(batch => batch.status === 'fulfilled');
    if (!available.length) throw batches[0].reason;
    return tracksFrom(available.flatMap(batch => batch.value || []));
  }, []);
  const [mood, setMood] = useState('');
  const moodTracks = useRequest(async signal => mood ? tracksFrom(await catalog('/tracks/search', {query: mood, mood, limit: 24}, signal)) : [], [mood], 300);
  const personal = useMemo(() => recommend([...(home.data || []), ...openTracks], library.data.liked, library.data.history,
    library.data.artists, library.data.genres, new Date().getHours()), [home.data, library.data]);
  useEffect(() => { setMenu(false); setQueueOpen(false); }, [active, id]);

  function list(tracks, extra) {
    return <TrackList tracks={tracks} player={player} library={library} add={track => setDialog({track})} extra={extra}/>;
  }

  function nav(entries) {
    return entries.map(([key, Icon, label]) => <a key={key} className={`nav-item ${active === key ? 'nav-active' : ''}`}
      aria-current={active === key ? 'page' : undefined} href={`#/${key === 'home' ? '' : key}`}><Icon size={19}/><span>{label}</span></a>);
  }

  function main() {
    switch (active) {
      case 'home': return <>
        <div className="pills home-filters"><a href="#/">All</a><a href="#/discover">Music</a><a href="#/library">Your library</a></div>
        <RequestView state={home}>{tracks => <>
          <div className="quick-grid">{tracks.slice(0,8).map(track => <button key={track.id} onClick={()=>player.play(track,tracks)}><Artwork src={track.image}/><strong>{track.title}</strong><Play size={18}/></button>)}</div>
          {[['Made for you',personal.slice(0,8)], ...(library.data.history.length ? [['Jump back in',[...new Map(library.data.history.map(event=>[event.track.id,event.track])).values()].slice(0,12)]] : []),['Popular right now',tracks.slice(8,24)],['Discover more',tracks.slice(24,48)], ...['Pop','Rock','Hip-Hop/Rap','Electronic','Jazz'].map(genre=>[genre,tracks.filter(track=>track.genre===genre).slice(0,20)]).filter(([,items])=>items.length)].map(([title,items])=><section key={title}><div className="section-title"><h2>{title}</h2><a className="subtle-link" href="#/discover">Show all</a></div><div className="music-shelf">{items.map(track=><button className="music-card" key={track.id} onClick={()=>player.play(track,items)}><span className="cover-wrap"><Artwork src={track.image}/><span className="hover-play"><Play fill="currentColor" size={20}/></span></span><strong>{track.title}</strong><small>{track.artist}</small></button>)}</div></section>)}
        </>}</RequestView>
        <div className="section-title"><h2>Open recordings</h2><a className="subtle-link" href="#/album/openbach">View album</a></div>{list(openTracks)}
        <footer className="site-footer"><span>Audius and Wikimedia Commons</span><a href="#/settings">Copyright and privacy</a></footer>
      </>;
      case 'search': {
        let initial = '';
        try { initial = decodeURIComponent(id || ''); } catch { /* Keep invalid routes usable. */ }
        return <SearchPage key={id || 'search'} list={list} initial={initial}/>;
      }
      case 'discover': return <><h1>Discover</h1><h2>Browse genres</h2><div className="pills">{['Pop','Rock','Hip-Hop','Rap','Electronic','Jazz','Classical','Ambient','Metal','Folk','Reggae','Blues','House','Techno','R&B','Country','World','Instrumental','Soundtrack','Dance'].map(genre=><a key={genre} href={'#/search/'+encodeURIComponent(genre)}>{genre}</a>)}</div><h2>Daily mix</h2>
        <p className="muted-copy">Based on your listening history, likes, followed artists and preferred genres.</p>
        <RequestView state={home}>{() => list(personal.slice(0, 9))}</RequestView>
        <h2>Browse by mood</h2>
        <div className="pills">{moods.map(value => <button key={value} aria-pressed={mood === value} onClick={() => setMood(value)}>{value}</button>)}</div>
        {mood && <RequestView state={moodTracks}>{tracks => list(tracks)}</RequestView>}
        <h2>Explore languages</h2><div className="pills">{languages.map(value => <a key={value} href={`#/search/${value}`}>{value}</a>)}</div>
      </>;
      case 'library': return <><h1>Your library</h1><div className="pills"><a href="#/liked">Liked songs · {library.data.liked.length}</a><a href="#/recent">Recently played</a>
        <a href="#/history">Listening history</a><a href="#/stats">Statistics</a></div>
        <div className="section-title"><h2>Playlists</h2><button className="primary-btn" onClick={() => setDialog({})}><Plus size={18}/> New playlist</button></div>
        {library.data.playlists.length ? <Tiles items={library.data.playlists.map(item => ({
          id: item.id, title: item.name, subtitle: `${item.tracks.length} tracks`, image: item.artwork,
        }))} type="playlist"/> : <Empty>Create a playlist to keep your favourite tracks together.</Empty>}
        <h2>Offline recordings</h2>{downloads.length ? list(downloads) : <Empty>Save a CC0 recording from Now Playing to listen offline.</Empty>}
        <h2>Followed artists</h2>{library.data.artists.length ? <Tiles items={library.data.artists} type="artist"/> : <Empty>Follow artists to find them here.</Empty>}
        <h2>Saved albums</h2>{library.data.albums.length ? <Tiles items={library.data.albums} type="album"/> : <Empty>Save albums to find them here.</Empty>}
      </>;
      case 'playlist': return <PlaylistPage id={id} player={player} library={library} list={list}/>;
      case 'artist':
      case 'album': return <CatalogDetail id={id} kind={active} list={list} library={library} player={player}/>;
      case 'liked': return <><h1>Liked songs</h1>{list(library.data.liked)}</>;
      case 'recent': return <History data={library.data} list={list} recent/>;
      case 'history': return <History data={library.data} list={list}/>;
      case 'stats': return <Stats data={library.data}/>;
      case 'queue': return <Queue player={player}/>;
      case 'now': return <NowPlaying player={player} downloads={downloads} refreshDownloads={refreshDownloads}/>;
      case 'profile': return <Profile key={library.user?.id || 'guest'} library={library}/>;
      case 'settings': return <Preferences library={library}/>;
      case 'login': return <Auth user={library.user}/>;
      default: return <Empty action={<a href="#/">Go home</a>}>This page could not be found.</Empty>;
    }
  }

  const current = player.current;
  return <div className={`app ${collapsed ? "library-collapsed" : ""} ${nowOpen && !queueOpen ? "with-now-side" : ""}`}>
    <aside className={`sidebar ${menu ? 'sidebar-open' : ''}`}>
      <a href="#/" className="brand"><span className="brand-glyph"><AudioLines size={22}/></span>zest<span className="period">.</span></a>
      <IconButton className="mobile-close" label="Close navigation" icon={X} onClick={() => setMenu(false)}/>
      <nav aria-label="Main navigation">{nav(navigation)}</nav>
      <div className="sidebar-line"/>
      <nav aria-label="Your music">{nav(secondary)}</nav>
      <div className="sidebar-line"/>
      <div className="library-heading"><button className="icon-button collapse-library" aria-label="Toggle library width" aria-pressed={collapsed} onClick={()=>setCollapsed(!collapsed)}><Library size={19}/></button><span>Playlists</span> <IconButton label="Create playlist" icon={Plus} onClick={() => setDialog({})}/></div>
      {library.data.playlists.slice(0, 8).map(item => <a className="library-link" key={item.id} href={`#/playlist/${item.id}`}><Artwork src={item.artwork || item.tracks[0]?.image}/><span className="truncate">{item.name}</span></a>)}
    </aside>
    <main className="main-panel">
      <header className="topbar"><div className="top-left">
        <IconButton className="mobile-menu" label="Open navigation" icon={Menu} onClick={() => setMenu(true)}/>
        <IconButton label="Go back" icon={ArrowLeft} onClick={() => history.back()}/><IconButton label="Go forward" icon={ArrowRight} onClick={() => history.forward()}/><a className="icon-button" aria-label="Home" href="#/"><Home size={22}/></a><form className="global-search" onSubmit={event=>{event.preventDefault();location.hash='/search/'+encodeURIComponent(globalSearch.trim());}}><Search size={20}/><input aria-label="Global search" placeholder="What do you want to play?" value={globalSearch} onChange={event=>setGlobalSearch(event.target.value)}/></form>
      </div><div className="top-right"><a className="subtle-link" href="#/queue"><ListMusic size={17}/> Queue</a>
      <a className="profile-button" href={library.user ? '#/profile' : '#/login'}><UserRound size={17}/><span>{library.user ? library.data.name || 'Profile' : backend ? 'Log in' : 'Account'}</span></a></div></header>
      <div className="content">{main()}</div>
    </main>
    {nowOpen && !queueOpen && <aside className="queue-panel now-side" aria-label="Now Playing panel"><IconButton label="Close Now Playing" icon={X} onClick={()=>setNowOpen(false)}/>{current ? <section className="side-track"><h3>{current.album || "Now playing"}</h3><Artwork src={current.image}/><h2>{current.title}</h2><p>{current.artist}</p><a className="subtle-link" href={current.albumId ? `#/album/${current.albumId}` : `#/artist/${current.artistId}`}>Explore release or artist</a><a className="subtle-link" href={current.link} target="_blank" rel="noreferrer">Original recording ↗</a></section> : <Empty>Choose a song to start listening.</Empty>}</aside>}
    {queueOpen && <aside className="queue-panel queue-open" aria-label="Queue panel">
      <IconButton label="Close queue" icon={X} onClick={() => setQueueOpen(false)}/><Queue player={player}/>
    </aside>}
    <div className="player" aria-label="Music player">
      <div className="player-track"><a className="now-playing" href="#/now" onClick={event=>{event.preventDefault();setNowOpen(!nowOpen);setQueueOpen(false);}} aria-label="Open Now Playing"><Artwork src={current?.image}/>
        <span className="playing-copy"><strong>{current?.title || 'Nothing playing'}</strong><span>{player.loading ? 'Buffering…' : current?.artist || 'Choose a track'}</span></span>
      </a>
      {current && <IconButton className="player-like" label="Toggle current song like" icon={Heart} active={library.data.liked.some(item=>item.id===current.id)} onClick={()=>library.toggle("liked",current)}/>}</div>
      <div className="player-center"><Controls player={player} compact/><Seek player={player}/></div>
      <div className="player-right"><IconButton label="Toggle Now Playing panel" icon={Music2} active={nowOpen} onClick={()=>{setNowOpen(!nowOpen);setQueueOpen(false);}}/><a className="icon-button" href="#/now" aria-label="Full player"><Maximize size={18}/></a><IconButton label="Toggle queue panel" icon={ListMusic} aria-pressed={queueOpen} onClick={() => setQueueOpen(!queueOpen)}/><Volume player={player}/></div>
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation">{nav(navigation)}</nav>
    {(player.error || library.error) && <div className="toast" role="alert">{player.error || library.error}
      <IconButton label="Dismiss" icon={X} onClick={() => {player.setError(''); library.setError('');}}/></div>}
    {dialog && <PlaylistDialog track={dialog.track} library={library} close={() => setDialog(null)}/>}
    <audio ref={player.audio} preload="metadata" {...player.events}/>
  </div>;
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}));
}
createRoot(document.getElementById('root')).render(<App/>);
