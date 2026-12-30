import {test} from 'node:test';
import assert from 'node:assert/strict';
import {d1Adapter,makeServer} from '../render/server.js';
import {dbAdapter,seed} from './local-server.js';
test('Render server fails closed before cloud setup; static files and health work',async t=>{
 const s=makeServer({});await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close());
 const u='http://127.0.0.1:'+s.address().port;
 assert.equal((await fetch(u)).status,200);
 assert.equal((await (await fetch(u+'/healthz')).json()).catalog_configured,false);
 assert.equal((await fetch(u+'/api/tracks')).status,503);
 assert.equal((await fetch(u+'/README.md')).status,404);
});
test('D1 REST request shape and real API through Render HTTP adapter',async t=>{
 const db=dbAdapter();seed(db);
 const adapter=d1Adapter({account:'a'.repeat(32),database:'a'.repeat(36),token:'test',fetcher:async(url,opts)=>{
  assert.match(url,/\/query$/);assert.equal(opts.headers.Authorization,'Bearer test');
  const batch=JSON.parse(opts.body).batch;assert.ok(batch.every(x=>typeof x.sql==='string'&&Array.isArray(x.params)));
  const result=await db.batch(batch.map(x=>db.prepare(x.sql).bind(...x.params)));
  return Response.json({success:true,result});
 }});
 const s=makeServer({AUDIO_BASE_URL:'https://audio.example.com'},adapter);await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close());
 const u='http://127.0.0.1:'+s.address().port;
 const home=await (await fetch(u+'/api/tracks?view=home')).json();assert.equal(home.total_tracks,3);
 assert.equal(home.recently_added[0].audio_url.startsWith('https://audio.example.com/'),true);
 const headers={'Content-Type':'application/json','X-Client-ID':'1234567890123456',Origin:u};
 const r=await fetch(u+'/api/like',{method:'POST',headers,body:JSON.stringify({track_id:'fixture1',liked:true})});assert.equal(r.status,200);
 assert.equal((await r.json()).liked,true);
 assert.equal((await fetch(u+'/api/ingest/queue')).status,503);
 assert.equal((await fetch(u+'/api/like',{method:'POST',headers:{...headers,Origin:'https://other.example'},body:'{}'})).status,403);
});
