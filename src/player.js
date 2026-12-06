import {useEffect, useRef, useState} from 'react';
import {sourceFor} from './catalog';
import {offlinePath} from './offline';
import {read, write} from './storage';

export function usePlayer(onListen, downloads) {
  function mediaSource(track) {
    return navigator.serviceWorker?.controller && downloads.some(item => item.id === track.id)
      ? offlinePath(track.id) : sourceFor(track);
  }
  const [restored] = useState(() => read('zest.player.v2', {}));
  const [current, setCurrent] = useState(restored.track || null);
  const [queue, setQueue] = useState(restored.queue || []);
  const [time, setTime] = useState(restored.time || 0);
  const [length, setLength] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(restored.volume ?? 0.75);
  const [muted, setMuted] = useState(restored.muted ?? false);
  const [speed, setSpeed] = useState(restored.speed || 1);
  const [repeat, setRepeat] = useState(restored.repeat || 'off');
  const [shuffle, setShuffle] = useState(restored.shuffle || false);
  const audio = useRef(null);
  const active = useRef(current);
  const played = useRef([]);
  const pendingSeek = useRef(restored.time || 0);
  const recorded = useRef(false);
  const saved = useRef({});
  const request = useRef(0);

  saved.current = {track: current, queue, time, volume, muted, speed, repeat, shuffle};

  useEffect(() => {
    const persist = () => write('zest.player.v2', saved.current);
    const timer = setInterval(persist, 1500);
    window.addEventListener('pagehide', persist);
    if (restored.track) audio.current.src = mediaSource(restored.track);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', persist);
    };
  }, [restored]);

  useEffect(() => {
    audio.current.volume = volume;
    audio.current.muted = muted;
    audio.current.playbackRate = speed;
  }, [volume, muted, speed]);

  function seek(value) {
    const media = audio.current;
    if (!Number.isFinite(media.duration)) return;
    media.currentTime = Math.max(0, Math.min(value, media.duration));
    setTime(media.currentTime);
  }

  function start() {
    const id = ++request.current;
    setError('');
    audio.current.play().catch(error => {
      if (id !== request.current || error.name === 'AbortError') return;
      setLoading(false);
      setError('Playback could not start. Try again or choose another track.');
    });
  }

  function play(track, context) {
    if (!track) return;
    if (context) {
      setQueue([...new Map(context.map(item => [item.id, item])).values()]);
      if (active.current?.id !== track.id) played.current = [];
    }
    if (active.current?.id === track.id && !audio.current.error && audio.current.getAttribute("src") === mediaSource(track)) {
      if (context && !audio.current.paused) seek(0);
      start();
      return;
    }
    if (active.current && active.current.id !== track.id) played.current.push(active.current);
    active.current = track;
    recorded.current = false;
    pendingSeek.current = 0;
    setCurrent(track);
    setTime(0);
    setLength(0);
    setLoading(true);
    audio.current.src = mediaSource(track);
    start();
  }

  function toggle() {
    if (!current) return;
    if (!audio.current.paused) audio.current.pause();
    else if (audio.current.getAttribute('src') !== mediaSource(current)) {
      pendingSeek.current = audio.current.currentTime || time;
      audio.current.src = mediaSource(current);
      start();
    } else if (audio.current.error) play(current);
    else start();
  }

  function advance(direction, automatic = false) {
    const index = queue.findIndex(track => track.id === active.current?.id);
    if (direction < 0 && audio.current.currentTime > 3) return seek(0);
    if (automatic && repeat === 'track') {
      seek(0);
      start();
      return;
    }
    if (direction < 0 && shuffle && played.current.length) {
      const previous = played.current.pop();
      play(previous);
      played.current.pop();
      return;
    }
    let track = queue[index + direction];
    if (shuffle && direction > 0) {
      const visited = new Set([...played.current.map(track => track.id), active.current?.id]);
      let choices = queue.filter(item => !visited.has(item.id));
      if (!choices.length && (!automatic || repeat === 'queue')) {
        played.current = [];
        choices = queue.filter(item => item.id !== active.current?.id);
      }
      track = choices[Math.floor(Math.random() * choices.length)];
    }
    if (!track && (!automatic || repeat === 'queue')) track = queue.at(direction < 0 ? -1 : 0);
    if (track?.id === active.current?.id) {
      seek(0);
      if (automatic || direction > 0) start();
    } else if (track) play(track);
  }

  function enqueue(track) {
    setQueue(items => items.some(item => item.id === track.id)
      ? [...items.filter(item => item.id !== track.id), track] : [...items, track]);
  }

  function move(index, destination) {
    setQueue(items => {
      if (destination < 0 || destination >= items.length || index === destination) return items;
      const next = [...items];
      next.splice(destination, 0, ...next.splice(index, 1));
      return next;
    });
  }

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = current ? new MediaMetadata({
      title: current.title, artist: current.artist, album: current.album,
      artwork: current.image ? [{src: current.image}] : [],
    }) : null;
  }, [current]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (length > 0) {
      navigator.mediaSession.setPositionState?.({duration: length, position: Math.min(time, length), playbackRate: speed});
    }
  }, [length, time, speed]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = current ? (playing ? 'playing' : 'paused') : 'none';
    const handlers = {
      play: start, pause: () => audio.current.pause(), nexttrack: () => advance(1), previoustrack: () => advance(-1),
      seekto: ({seekTime}) => seek(seekTime), seekbackward: ({seekOffset = 10}) => seek(audio.current.currentTime - seekOffset),
      seekforward: ({seekOffset = 10}) => seek(audio.current.currentTime + seekOffset),
    };
    for (const [action, handler] of Object.entries(handlers)) {
      try { navigator.mediaSession.setActionHandler(action, current ? handler : null); } catch { /* OS-specific actions */ }
    }
  }, [current, queue, repeat, shuffle, playing]);

  useEffect(() => {
    function keydown(event) {
      if (event.target.closest?.('button,input,textarea,select,a,[contenteditable]') || event.repeat || !current) return;
      if (event.code === 'Space') { event.preventDefault(); toggle(); }
      if (event.altKey && event.key === 'ArrowRight') { event.preventDefault(); advance(1); }
      if (event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); advance(-1); }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  const events = {
    onLoadedMetadata: ({currentTarget: media}) => {
      if (!Number.isFinite(media.duration)) return;
      setLength(media.duration);
      if (pendingSeek.current) {
        seek(pendingSeek.current);
        pendingSeek.current = 0;
      }
    },
    onTimeUpdate: ({currentTarget: media}) => setTime(media.currentTime),
    onPlaying: () => {
      setPlaying(true);
      setLoading(false);
      if (!recorded.current && active.current) {
        recorded.current = true;
        onListen(active.current);
      }
    },
    onPause: () => { setPlaying(false); setLoading(false); },
    onWaiting: () => setLoading(true),
    onCanPlay: () => setLoading(false),
    onEnded: () => { setPlaying(false); advance(1, true); },
    onError: () => { setLoading(false); setPlaying(false); setError('This Audius track is unavailable. Try another track or retry playback.'); },
  };

  return {
    audio, events, current, queue, setQueue, time, length, playing, loading, error, setError,
    volume, setVolume, muted, setMuted, speed, setSpeed, repeat, setRepeat, shuffle, setShuffle,
    seek, play, toggle, advance, enqueue, move,
  };
}
