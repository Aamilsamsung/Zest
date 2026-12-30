import {normalizeSource,key,stmt,first} from '../functions/api/_lib/response.js';
const now=()=>new Date().toISOString(), after=s=>new Date(Date.now()+s*1000).toISOString();
export async function tick(env,fetcher=fetch){
 const db=env.DB;if(!env.INGEST_SECRET||env.INGEST_SECRET.length<32)throw Error('Missing ingestor secret');
 const remote=new URL(env.INGESTOR_URL);if(remote.protocol!=='https:'||remote.username||remote.password||remote.pathname!=='/'||remote.search||remote.hash)throw Error('Invalid ingestor origin');
 const stamp=now();
 await db.batch([stmt(db,"UPDATE ingest_queue SET status='failed',error='LEASE_EXPIRED',finished_at=?,updated_at=?,claim_token=NULL,lease_expires_at=NULL WHERE status='running' AND lease_expires_at<=? AND attempts>=4",[stamp,stamp,stamp]),stmt(db,"UPDATE ingest_queue SET status='pending',error='LEASE_EXPIRED',updated_at=?,next_attempt_at=?,claim_token=NULL,lease_expires_at=NULL,started_at=NULL WHERE status='running' AND lease_expires_at<=? AND attempts<4",[stamp,stamp,stamp])]);
 // SQLite generates an independent random token per row.
 const claimed=(await stmt(db,"UPDATE ingest_queue SET status='running',attempts=attempts+1,started_at=?,updated_at=?,claim_token=lower(hex(randomblob(16))),lease_expires_at=? WHERE id IN (SELECT id FROM ingest_queue WHERE status='pending' AND next_attempt_at<=? AND attempts<4 ORDER BY next_attempt_at,created_at,id LIMIT (SELECT max(0,min(5,5-count(*))) FROM ingest_queue WHERE status='running')) AND status='pending' RETURNING id,source_url,attempts,claim_token",[stamp,stamp,after(900),stamp]).all()).results;
 const process=async j=>{
  try{
   const source=normalizeSource(j.source_url);
   let track=source.startsWith('ytsearch1:')?null:await first(db,"SELECT * FROM tracks WHERE source_url=?",[source]);
   if(!track){
    const res=await fetcher(remote.origin+'/ingest',{method:'POST',redirect:'error',signal:AbortSignal.timeout(480000),headers:{Authorization:'Bearer '+env.INGEST_SECRET,'Content-Type':'application/json'},body:JSON.stringify({job_id:j.id,attempt_id:j.claim_token,source_url:source,max_duration_s:7200})});
    if(!res.ok){const err=Error('INGESTOR_HTTP_'+res.status);err.permanent=[400,404,413,415,422].includes(res.status);throw err}
    const data=await res.json();const canonical=normalizeSource(data.source_url);if(canonical.startsWith('ytsearch1:')||(!source.startsWith('ytsearch1:')&&canonical!==source))throw Error('SOURCE_MISMATCH');
    const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical))),x=>x.toString(16).padStart(2,'0')).join('');const id='track_'+hex;
    if(data.ok!==true||data.track_id!==id||data.codec!=='aac'||data.content_type!=='audio/mp4'||!Number.isFinite(data.duration_s)||data.duration_s<=0||data.duration_s>7200||!key(data.r2_key)||!data.r2_key.startsWith('audio/'+id+'/'+j.claim_token+'/')||!data.r2_key.endsWith('.m4a'))throw Error('INVALID_MEDIA_RESULT');
    if(data.art_key&&(!key(data.art_key)||!data.art_key.startsWith('artwork/'+id+'/'+j.claim_token+'/')))throw Error('INVALID_ART_KEY');
    const clean=(v,d)=>typeof v==='string'&&v.trim()?v.replace(/[\x00-\x1f]/g,' ').trim().slice(0,300):d;
    track={id,title:clean(data.title,'Untitled'),artist:clean(data.artist,'Unknown Artist'),album:clean(data.album,'Unknown Album'),r2_key:data.r2_key,art_url:data.art_key?env.AUDIO_BASE_URL+'/'+data.art_key:null,duration_s:data.duration_s,source_url:canonical,status:'ready'};
   }
   if(track.status!=='ready'){const e=Error('SOURCE_UNAVAILABLE');e.permanent=true;throw e}
   const t=now();
   const [insert,done]=await db.batch([stmt(db,"INSERT INTO tracks(id,title,artist,album,r2_key,art_url,duration_s,source_url) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM ingest_queue WHERE id=? AND claim_token=? AND status='running' AND lease_expires_at>?) ON CONFLICT(source_url) DO NOTHING",[track.id,track.title,track.artist,track.album,track.r2_key,track.art_url,track.duration_s,track.source_url,j.id,j.claim_token,t]),stmt(db,"UPDATE ingest_queue SET status='done',track_id=(SELECT id FROM tracks WHERE source_url=? AND status='ready'),finished_at=?,updated_at=?,error=NULL,claim_token=NULL,lease_expires_at=NULL WHERE id=? AND claim_token=? AND status='running' AND lease_expires_at>? AND EXISTS(SELECT 1 FROM tracks WHERE source_url=? AND status='ready')",[track.source_url,t,t,j.id,j.claim_token,t,track.source_url])]);
   if(!done.meta.changes)throw Error('CLAIM_LOST');
   return 'done';
  }catch(e){const terminal=e.permanent||j.attempts>=4,t=now(),code=/^[A-Z0-9_]+$/.test(e.message)?e.message.slice(0,80):'INGESTION_ERROR';await stmt(db,"UPDATE ingest_queue SET status=?,error=?,finished_at=?,updated_at=?,next_attempt_at=?,claim_token=NULL,lease_expires_at=NULL WHERE id=? AND claim_token=? AND status='running' AND lease_expires_at>?",[terminal?'failed':'pending',code,terminal?t:null,t,after(600*2**(j.attempts-1)),j.id,j.claim_token,t]).run();return terminal?'failed':'pending'}
 };
 return Promise.allSettled(claimed.map(process));
}
export default {scheduled(event,env,ctx){ctx.waitUntil(tick(env))},fetch(){return new Response('Scheduled only',{status:404})}};
