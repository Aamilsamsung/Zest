import test from 'node:test';
import assert from 'node:assert/strict';
import {formatSeconds, recommend, trackFrom, tracksFrom} from '../src/catalog.js';

const raw = {
  id: 'Xy123', title: 'Actual provider title', user: {name: 'Provider artist', id: 'abc'},
  duration: 157, genre: 'Jazz', is_streamable: true, is_available: true, permalink: '/artist/track',
};
test('public tracks retain provider attribution and full duration', () => {
  const track = trackFrom(raw);
  assert.equal(track.title, raw.title);
  assert.equal(track.duration, 157);
  assert.equal(track.artist, raw.user.name);
  assert.match(track.src, /\/Xy123\/stream\?/);
  assert.equal(tracksFrom([raw, raw]).length, 1);
});
test('gated, unavailable, preview, and malformed tracks are excluded', () => {
  for (const changes of [{is_streamable: false}, {is_available: false}, {is_unlisted: true}, {is_stream_gated: true},
    {stream_conditions: {usdc_purchase: {}}}, {is_preview: true}, {duration: 0}, {id: '../bad'}]) {
    assert.equal(trackFrom({...raw, ...changes}), null);
  }
});
test('time formatting', () => {
  assert.deepEqual([0, 67.8, Infinity, -6].map(formatSeconds), ['0:00', '1:07', '0:00', '0:00']);
});
test('recommendations reward preferences and deprioritize immediate repeats', () => {
  const jazz = {id: 'jazz', genre: 'Jazz', artistId: 'a'};
  const jazzTwo = {id: 'jazz2', genre: 'Jazz', artistId: 'a'};
  const pop = {id: 'pop', genre: 'Pop', artistId: 'b'};
  assert.deepEqual(recommend([pop, jazz, jazzTwo], [jazz], [{track: jazz}], [], ['Jazz'], 10).map(t => t.id),
    ['jazz2', 'pop', 'jazz']);
});
