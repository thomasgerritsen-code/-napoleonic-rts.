'use strict';
// The rooms of the online game: two players, their connections, readiness, reconnecting and the rounds, round an
// authoritative simulation. It knows no transport: a connection is anything with readyState, bufferedAmount, send(),
// close() and on('message' | 'close' | 'error' | 'pong'). The Node server (server/index.js) gives it WebSockets, the
// browser of a player who hosts (peer-match.js) a direct line to the friend.
(function expose(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./command-protocol.js'),require('./state-delta.js'),require('./match-clock.js'),require('./player-name.js'));
  else root.NRTS_MATCH_ROOMS=factory(root.NRTS_COMMAND_PROTOCOL,root.NRTS_STATE_DELTA,root.NRTS_MATCH_CLOCK,root.NRTS_PLAYER_NAME);
})(typeof globalThis!=='undefined'?globalThis:this,function createRoomsModule(protocol,{createEncoder},{createClock},{playerName}){
// The maps two players can fight on (battle-maps.js marks the same ones `online`).
const MAPS=['rivierdal','bergpas','eilanden'];
const OPEN=1,alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// 256 is a whole number of times 32 letters: every letter is as likely as the next.
const newCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>alphabet[n%alphabet.length]).join('');
const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const send=(ws,data)=>{if(ws.readyState===OPEN)ws.send(JSON.stringify(data));};
// host(): the simulations; a room waits lobbyMs for its match and awayMs for a player who lost his line.
function createRooms({host,maxRooms=2,joinTimeoutMs=30000,lobbyMs=600000,awayMs=90000,code=newCode}){
  const rooms=new Map(),connections=new Set(),limits=new Map();
  const fail=(ws,reason)=>send(ws,{type:'error',reason});
  function roomInfo(room){return {type:'room',room:room.code,round:room.round,started:!!room.started,phase:room.phase,players:['france','britain'].map(side=>({side,name:room.players[side]?.name||null,connected:room.players[side]?.ws?.readyState===OPEN,loaded:!!room.players[side]?.loaded,ready:!!room.players[side]?.ready,rematch:!!room.players[side]?.rematch}))};}
  function broadcast(room){const info=roomInfo(room);for(const p of Object.values(room.players))if(p.ws)send(p.ws,info);}
  function phase(room){
    const previous=room.phase;
    room.phase=room.restarting?'restarting':room.finished?'finished':room.players.france?.ready&&room.players.britain?.ready&&['france','britain'].every(s=>room.players[s]?.ws?.readyState===OPEN)?'playing':room.started?'paused':'waiting';
    // Reconnect time must never be simulated. Between running requests, retain
    // short async delays rather than silently dropping their simulation ticks.
    if(previous!==room.phase)room.clock.reset(performance.now());
    if(room.phase==='playing')room.started=true;
    broadcast(room);
  }
  async function closeRoom(room,reason){
    if(room.closed)return;room.closed=true;rooms.delete(room.code);
    for(const p of Object.values(room.players))if(p.ws){send(p.ws,{type:'ended',reason});p.ws.close(1000,'Match ended');}
    await room.sim?.close().catch(()=>{});
    await room.restartTask?.catch(()=>{});
  }
  const currentRound=(room,msg)=>msg.round===room.round||(msg.round===undefined&&room.round===1);
  function restartRoom(room){
    room.restarting=true;room.commands.length=0;room.clock.reset(performance.now());phase(room);
    const previous=room.sim;room.sim=null;
    // Dispose the old simulation before allocating its replacement on the free
    // server. Retain identities and the room, but never an old tick/baseline.
    room.restartTask=(async()=>{
      await room.inFlight?.catch(()=>{});
      await previous.close();
      if(room.closed)return;
      const next=await host().create(room.map);
      if(room.closed){await next.close();return;}
      room.sim=next;room.round++;room.finished=false;room.finishedAt=null;room.started=false;room.createdAt=Date.now();room.lastSnapshotAt=0;
      for(const p of Object.values(room.players)){p.ready=false;p.loaded=false;p.confirmed=false;p.rematch=false;p.epoch++;p.ws&&(p.ws.encoder=createEncoder());}
      room.restarting=false;room.clock.reset(performance.now());
      for(const p of Object.values(room.players))if(p.ws)send(p.ws,{type:'new-round',round:room.round});
      phase(room);
    })();
    room.restartTask.catch(e=>{if(!room.closed){console.error('Could not restart match:',e.message);void closeRoom(room,'server-error');}});
  }
  function rate(ip,key,max){
    const now=Date.now();let entry=limits.get(ip);
    if(!entry||now-entry.since>=60000){entry={since:now,create:0,join:0};limits.set(ip,entry);}
    entry[key]++;return entry[key]<=max;
  }
  function attach(ws,room,side,player){
    clearTimeout(ws.joinTimer);
    if(player.ws&&player.ws!==ws){const old=player.ws;old.session=null;old.close(4001,'Connected elsewhere');}
    ws.session={room,side,player};player.ws=ws;player.disconnectedAt=null;player.ready=false;player.loaded=false;player.epoch=(player.epoch||0)+1;ws.encoder=createEncoder();
    send(ws,{type:'welcome',room:room.code,side,map:room.map,...(room.lands?{lands:room.lands}:{}),token:player.token,seq:player.seq,protocol:1,round:room.round,name:player.name,confirmed:!!player.confirmed,started:!!room.started});phase(room);
  }
  function connect(ws,ip){
    connections.add(ws);ws.alive=true;
    ws.joinTimer=setTimeout(()=>{if(!ws.session)ws.close(1008,'Join timeout');},joinTimeoutMs);
    let pending=false,windowAt=Date.now(),messages=0;
    ws.on('pong',()=>{ws.alive=true;});
    ws.on('error',()=>{});
    ws.on('message',async data=>{
      if(Date.now()-windowAt>=1000){windowAt=Date.now();messages=0;}
      if(++messages>50){fail(ws,'rate-limit');return;}
      let msg;try{msg=JSON.parse(data.toString());}catch(_){fail(ws,'invalid-message');return;}
      if(!msg||typeof msg!=='object'||pending){fail(ws,'busy');return;}
      if(!ws.session){
        if(!['create','join','resume'].includes(msg.type)){fail(ws,'join-required');return;}
        if(msg.protocol!==1){fail(ws,'version-mismatch');return;}
        if(msg.type==='create'){
          // The countries of both sides (nations-v1): only names to a room, the page draws them.
          const lands=Array.isArray(msg.lands)&&msg.lands.length===2&&msg.lands.every(l=>typeof l==='string'&&/^[a-z]{1,12}$/.test(l))?msg.lands:null;
          const map=msg.map??MAPS[0];if(!MAPS.includes(map)){fail(ws,'version-mismatch');return;}
          if(!rate(ip,'create',5)||rooms.size>=maxRooms){fail(ws,'server-full');return;}
          // This client has joined the protocol. A cold simulation can take
          // longer than the idle handshake deadline on a small free server;
          // its bounded browser startup timeout now governs this request.
          clearTimeout(ws.joinTimer);
          pending=true;
          const room={code:code(),map,lands,round:1,createdAt:Date.now(),players:{},commands:[],busy:false,phase:'waiting',steps:0,clock:createClock(performance.now())};
          while(rooms.has(room.code))room.code=code();
          rooms.set(room.code,room);
          try{
            room.sim=await host().create(room.map);
            if(ws.readyState!==OPEN){await closeRoom(room,'host-left');return;}
            const player={token:newToken(),name:playerName(msg.name,'france'),seq:0,ready:false,confirmed:false,loaded:false};room.players.france=player;attach(ws,room,'france',player);
          }catch(e){console.error('Could not create match:',e.message);await closeRoom(room,'server-error');fail(ws,'server-error');}
          finally{pending=false;}
          return;
        }
        if(!rate(ip,'join',30)||typeof msg.room!=='string'){fail(ws,'join-limit');return;}
        const room=rooms.get(msg.room.toUpperCase());
        if(!room?.sim||room.closed){fail(ws,'room-not-found');return;}
        if(msg.type==='resume'){
          const side=typeof msg.token==='string'&&/^[a-f0-9]{64}$/.test(msg.token)&&['france','britain'].find(s=>room.players[s]&&room.players[s].token===msg.token);
          if(!side){fail(ws,'invalid-session');return;}
          attach(ws,room,side,room.players[side]);return;
        }
        if(room.players.britain){fail(ws,'room-full');return;}
        const player={token:newToken(),name:playerName(msg.name,'britain'),seq:0,ready:false,confirmed:false,loaded:false};room.players.britain=player;attach(ws,room,'britain',player);return;
      }
      const {room,side,player}=ws.session;
      if(room.closed)return;
      if(msg.type==='ping'){
        if(!Number.isSafeInteger(msg.nonce)||msg.nonce<1){fail(ws,'invalid-message');return;}
        send(ws,{type:'pong',nonce:msg.nonce});return;
      }
      if(msg.type==='leave'){await closeRoom(room,'player-left');return;}
      if(!currentRound(room,msg)){fail(ws,'stale-round');return;}
      if(msg.type==='profile'){
        if(room.started||player.confirmed||room.finished||room.restarting){fail(ws,'name-locked');return;}
        player.name=playerName(msg.name,side);broadcast(room);return;
      }
      if(msg.type==='loaded'){
        if(room.restarting)return;
        player.loaded=true;if(!room.finished)player.ready=!!player.confirmed;phase(room);return;
      }
      if(msg.type==='ready'){
        if(room.finished||room.restarting)return;
        if(msg.value!==undefined&&typeof msg.value!=='boolean'){fail(ws,'invalid-message');return;}
        if(room.started&&msg.value===false){fail(ws,'match-started');return;}
        // Legacy round-one clients use ready as their loaded signal. New
        // clients send loaded separately and choose readiness with the button.
        player.loaded=true;player.confirmed=msg.value!==false;player.ready=player.confirmed;phase(room);return;
      }
      if(msg.type==='rematch'){
        if(msg.round!==room.round||!room.finished||room.restarting||!['france','britain'].every(s=>room.players[s]?.ws?.readyState===OPEN)){fail(ws,'rematch-unavailable');return;}
        player.rematch=true;broadcast(room);
        if(['france','britain'].every(s=>room.players[s].rematch))restartRoom(room);
        return;
      }
      if(msg.type!=='command'){fail(ws,'invalid-message');return;}
      if(room.phase!=='playing'){fail(ws,'match-paused');return;}
      const normalized=protocol.normalize(msg.command);
      if(!normalized.ok){fail(ws,normalized.reason);return;}
      if(room.commands.length>=128){fail(ws,'rate-limit');return;}
      // Side is bound to the connection and is never read from client data.
      room.commands.push({side,command:normalized.command});
    });
    ws.on('close',()=>{
      clearTimeout(ws.joinTimer);
      connections.delete(ws);const session=ws.session;if(!session)return;
      const {room,player}=session;if(player.ws===ws){player.ws=null;player.ready=false;player.loaded=false;player.disconnectedAt=Date.now();if(!room.closed)phase(room);}
    });
  }
  // Once every 50 ms: the matches go on, the views go out, forgotten rooms are closed.
  function tick(){
    for(const room of rooms.values()){
      if(room.closed||room.restarting||room.busy||!room.sim)continue;
      const now=Date.now();
      if(now-room.createdAt>2*60*60*1000||(room.finished&&now-room.finishedAt>300000)||Object.values(room.players).some(p=>p.disconnectedAt&&now-p.disconnectedAt>awayMs)||(!room.started&&now-room.createdAt>lobbyMs)){void closeRoom(room,'expired');continue;}
      const advance=room.phase==='playing';
      const snapshot=!room.lastSnapshotAt||now-room.lastSnapshotAt>=(advance?100:500);
      if(!advance&&!snapshot)continue;
      if(snapshot)room.lastSnapshotAt=now;
      const seconds=advance?room.clock.take(performance.now()):0;
      room.steps++;
      room.busy=true;
      const commands=room.commands.splice(0,128);
      const epochs=Object.fromEntries(['france','britain'].map(side=>[side,room.players[side]?.ws?.readyState===OPEN?room.players[side].epoch:0]));
      const round=room.round;
      room.inFlight=room.sim.advance(commands,advance,snapshot,seconds,epochs).then(result=>{
        if(room.closed||room.restarting||round!==room.round)return;
        for(const ack of result.receipts){const p=room.players[ack.side];if(ack.ok)p.seq=Math.max(p.seq,ack.seq);if(p.ws)send(p.ws,{type:'receipt',round,...ack});}
        if(!result.views&&!result.packets)return;
        const state=result.views?.france.state||result.packets?.france?.packet.view.state||result.packets?.britain?.packet.view.state;
        if(state?.gameOver&&!room.finished){room.finished=true;room.finishedAt=Date.now();phase(room);}
        for(const side of ['france','britain']){
          const p=room.players[side],ws=p?.ws;if(!ws||ws.readyState!==OPEN)continue;
          if(ws.bufferedAmount>512*1024){ws.close(4002,'Connection too slow');continue;}
          const encoded=result.packets?.[side];
          // An in-flight reply may still belong to the replaced connection.
          // Discard it; the next epoch produces a new full baseline.
          if(encoded){if(encoded.epoch===p.epoch)send(ws,{...encoded.packet,round});}
          else if(result.views)send(ws,{...ws.encoder.encode(result.views[side]),round});
        }
      }).catch(e=>{if(!room.closed){console.error('Match failed:',e.message);void closeRoom(room,'server-error');}}).finally(()=>{room.busy=false;});
    }
  }
  function prune(){for(const [ip,entry]of limits)if(Date.now()-entry.since>120000)limits.delete(ip);}
  return {rooms,connections,connect,tick,prune,closeRoom};
}
return {createRooms,newCode,MAPS};
});
