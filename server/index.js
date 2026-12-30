'use strict';
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const {WebSocketServer}=require('ws');
const {createSimulationHost}=require('./simulation-host.js');
const {createRooms}=require('../src/network/match-rooms.js');
const VERSION=require('../package.json').version;
const ROOT=path.resolve(__dirname,'..');
const MIME={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.ico':'image/x-icon','.woff2':'font/woff2'};

async function createServer(options={}){
  const maxRooms=options.maxRooms??Number(process.env.MAX_ROOMS||2);
  if(!Number.isInteger(maxRooms)||maxRooms<1||maxRooms>16)throw Error('MAX_ROOMS must be 1–16');
  const joinTimeoutMs=options.joinTimeoutMs??30000;
  if(!Number.isInteger(joinTimeoutMs)||joinTimeoutMs<1||joinTimeoutMs>60000)throw Error('Invalid connection join timeout');
  let closing=false,host;
  const {rooms,connections,connect,tick,prune,closeRoom}=createRooms({host:()=>host,maxRooms,joinTimeoutMs});
  const origins=new Set((options.allowedOrigins??process.env.ALLOWED_ORIGINS??'').split(',').filter(Boolean).map(v=>new URL(v.trim()).origin));
  const configuredOrigin=options.publicOrigin??process.env.PUBLIC_ORIGIN??(process.env.RAILWAY_PUBLIC_DOMAIN?`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`:null);
  const publicOrigin=configuredOrigin?new URL(configuredOrigin).origin:null;
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(pathname==='/healthz'){const healthy=!!host&&!closing&&(!host.healthy||host.healthy());res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.statusCode=healthy?200:503;res.end(JSON.stringify({ok:healthy,protocol:1,version:VERSION,rooms:rooms.size,capacity:maxRooms}));return;}
    if(pathname==='/src/network/endpoint.js'){
      let endpoint;try{endpoint=new URL('/multiplayer',publicOrigin||`http://${req.headers.host}`);}catch(_){res.writeHead(400).end();return;}endpoint.protocol=endpoint.protocol==='https:'?'wss:':'ws:';
      res.setHeader('Content-Type','text/javascript');res.setHeader('Cache-Control','no-store');res.end(`window.NRTS_MULTIPLAYER_URL=${JSON.stringify(endpoint.href).replace(/</g,'\\u003c')};`);return;
    }
    try{
      const decoded=decodeURIComponent(pathname);
      if(!(decoded==='/'||/^\/(src\/|vendor\/|graphics-lab\/assets\/|assets\/|art\/)/.test(decoded)||/^\/[a-z0-9-]+\.(html|css|ico)$/.test(decoded)))throw Error('Not found');
      const file=await fs.realpath(path.join(ROOT,decoded==='/'?'index.html':decoded.slice(1)));
      if(!file.startsWith(ROOT+path.sep)||!MIME[path.extname(file)])throw Error('Not found');
      const data=await fs.readFile(file);res.setHeader('Content-Type',MIME[path.extname(file)]);res.setHeader('Cache-Control',/\.(html|js|mjs|json)$/.test(file)?'no-cache':'public, max-age=86400');
      res.end(req.method==='HEAD'?undefined:data);
    }catch(_){res.writeHead(404).end('Not found');}
  });
  const wss=new WebSocketServer({noServer:true,maxPayload:24*1024,perMessageDeflate:{threshold:1024,serverNoContextTakeover:true,clientNoContextTakeover:true,concurrencyLimit:4}});
  function allow(req){
    const origin=req.headers.origin;
    const sameOrigin=publicOrigin||`http://${req.headers.host}`;
    return !!origin&&(origin===sameOrigin||origins.has(origin));
  }
  server.on('upgrade',(req,socket,head)=>{
    if(closing||new URL(req.url,'http://localhost').pathname!=='/multiplayer'||!allow(req)||connections.size>=maxRooms*4+8){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
  });
  wss.on('connection',(ws,req)=>connect(ws,req.socket.remoteAddress));
  await new Promise(resolve=>server.listen(options.port??Number(process.env.PORT||8080),options.bind??'0.0.0.0',resolve));
  const address=server.address();
  try{host=options.simulationHost||await createSimulationHost({baseURL:`http://127.0.0.1:${address.port}`});}
  catch(e){server.close();throw e;}
  const clock=setInterval(tick,50);
  const heartbeat=setInterval(()=>{
    for(const ws of connections){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}
    prune();
  },20000);
  return {server,rooms,address,closeRoom:code=>{const room=rooms.get(code);return room?closeRoom(room,'player-left'):Promise.resolve();},
    async close(){closing=true;clearInterval(clock);clearInterval(heartbeat);for(const room of [...rooms.values()])await closeRoom(room,'server-stopped');for(const ws of connections)ws.terminate();await host.close();await new Promise(resolve=>wss.close(resolve));await new Promise(resolve=>server.close(resolve));}
  };
}
if(require.main===module){createServer().then(app=>{console.log(`Napoleonic RTS multiplayer listening on ${app.address.port}`);let stopping=false;for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{if(stopping)return;stopping=true;app.close().finally(()=>process.exit(0));});}).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={createServer};
