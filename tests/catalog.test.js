import test from "node:test";
import assert from "node:assert/strict";
import {tracks,collections,formatSeconds} from "../src/catalog.js";
test("tracks have unique IDs and valid source URLs",()=>{assert.equal(new Set(tracks.map(t=>t.id)).size,tracks.length);for(const t of tracks){assert.match(t.src,/^https:\/\//);assert.ok(t.title&&t.artist&&t.image)}});
test("collections reference known tracks",()=>{const ids=new Set(tracks.map(t=>t.id));for(const group of collections){assert.ok(group.ids.length);for(const id of group.ids)assert.ok(ids.has(id));}});
test("time formatting",()=>{assert.equal(formatSeconds(67),"1:07");assert.equal(formatSeconds(0),"0:00");assert.equal(formatSeconds(NaN),"0:00");});
