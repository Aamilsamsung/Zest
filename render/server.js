import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {json} from '../functions/api/_lib/response.js';
import {onRequest as tracks} from '../functions/api/tracks.js';
import {onRequest as playlists} from '../functions/api/playlists.js';
import {onRequest as like} from '../functions/api/like.js';
import {onRequest as play} from '../functions/api/play.js';
import {onRequest as ingest} from '../functions/api/ingest/index.js';
import {onRequest as queue} from '../functions/api/ingest/queue.js';

export function d1Adapter({account,database,token,fetcher=fetch}) {
  if(!/^[a-f0-9]{32}$/i.test(account)||!/^[a-f0-9-]{36}$/i.test(database)||!token) throw Error('Invalid D1 configuration');
  const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+database+'/query';
  async function query(batch) {
    const response=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({batch}),signal:AbortSignal.timeout(12000),redirect:'error'});
    if(!response.ok) throw Error('D1 request failed');
    const payload=await response.json();
    if(!payload.success||!Array.isArray(payload.result)||payload.result.length!==batch.length||payload.result.some(x=>x.success!==true))throw Error('D1 query failed');
    return payload.result.map(x=>({...x,results:x.results??[],meta:x.meta??{}}));
  }
  function prepare(sql){
    let params=[];
    const statement={bind(...values){params=values.map(v=>v===null?null:String(v));return statement},packet(){return {sql,params}},async all(){return (await query([statement.packet()]))[0]},async first(){return (await statement.all()).results[0]??null},async run(){return statement.all()}};
    return statement;
  }
  return {prepare,batch:stmts=>query(stmts.map(s=>s.packet()))};
}
const routes=new Map([['/api/tracks',tracks],['/api/playlists',playlists],['/api/like',like],['/api/play',play],['/api/ingest',ingest],['/api/ingest/queue',queue]]);
const assets=new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/styles.css',['styles.css','text/css; charset=utf-8']],['/app.js',['app.js','text/javascript; charset=utf-8']]]);
const publicDir=new URL('../public/',import.meta.url);
function configuredOrigin(s){try{const u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/')return u.origin}catch{}return null}
export function makeServer(config=process.env,db){
  const audio=configuredOrigin(config.AUDIO_BASE_URL);
  const base=configuredOrigin(config.PUBLIC_ORIGIN||config.RENDER_EXTERNAL_URL);
  const complete=!!(config.CF_ACCOUNT_ID&&config.CF_D1_DATABASE_ID&&config.CF_D1_TOKEN&&audio);
  if(!db&&complete)db=d1Adapter({account:config.CF_ACCOUNT_ID,database:config.CF_D1_DATABASE_ID,token:config.CF_D1_TOKEN});
  const ready=!!(db&&audio);
  const csp="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"+(audio?' '+audio:'')+"; media-src 'self'"+(audio?' '+audio:'')+"; connect-src 'self'"+(audio?' '+audio:'')+"; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
  return createServer(async(req,res)=>{
    const headers={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':csp,'Cache-Control':'no-store'};
    const send=async(out)=>{res.writeHead(out.status,{...headers,...Object.fromEntries(out.headers)});res.end(req.method==='HEAD'?undefined:Buffer.from(await out.arrayBuffer()))};
    try{
      const origin=base||'http://127.0.0.1:'+req.socket.localPort;
      const url=new URL(req.url,origin);
      if(url.origin!==origin)return send(json({ok:false,error:{code:'INVALID_URL',message:'Invalid URL'}},400));
      if(url.pathname==='/healthz')return send(json({ok:true,catalog_configured:ready}));
      if(routes.has(url.pathname)){
        if(!ready)return send(json({ok:false,error:{code:'SETUP_REQUIRED',message:'Zest is online. The owner still needs to connect the music catalog (Cloudflare D1 and R2).'}},503));
        let n=0;const chunks=[];
        for await(const chunk of req){n+=chunk.length;if(n>8192)return send(json({ok:false,error:{code:'TOO_LARGE',message:'Body too large'}},413));chunks.push(chunk)}
        const request=new Request(url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
        return send(await routes.get(url.pathname)({request,env:{DB:db,AUDIO_BASE_URL:audio,INGEST_ADMIN_SECRET:config.INGEST_ADMIN_SECRET}}));
      }
      const asset=assets.get(url.pathname);
      if(!asset)return send(json({ok:false,error:{code:'NOT_FOUND',message:'Not found'}},404));
      if(!['GET','HEAD'].includes(req.method))return send(json({ok:false,error:{code:'METHOD_NOT_ALLOWED',message:'Unsupported method'}},405,{Allow:'GET, HEAD'}));
      res.writeHead(200,{...headers,'Content-Type':asset[1]});res.end(req.method==='HEAD'?undefined:await readFile(new URL(asset[0],publicDir)));
    }catch(e){console.error('Render request failed:',e.name);if(!res.headersSent)await send(json({ok:false,error:{code:'INTERNAL_ERROR',message:'Server request failed'}},503));else res.end()}
  });
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const s=makeServer();s.listen(Number(process.env.PORT||10000),'0.0.0.0',()=>console.log('Zest HTTP ready; catalog credentials are never logged.'));
  process.on('SIGTERM',()=>s.close(()=>process.exit(0)));
}
