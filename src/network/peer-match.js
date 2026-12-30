'use strict';
// Playing with a friend without a game server. The browser of the player who hosts runs the authoritative match in a
// hidden page of its own (the same simulation and the same rooms as server/index.js); the friend's browser has a direct
// WebRTC line to it. A free public broker (PeerJS) only introduces the two to each other, by the code of the room: no
// name, no game goes through it. open() gives the online client something that behaves like its WebSocket.
(function installPeerMatch(root){
  if(root.NRTS_PEER_MATCH||root.__NRTS_SERVER__)return;
  const PREFIX='nrts-veldslag-1-',PIECE=15000,SILENCE=20000,DIAL=30000;
  let library=null,hosting=null;
  const options=()=>root.NRTS_PEER_OPTIONS||{};
  function load(){
    return library||=new Promise((ok,no)=>{
      if(root.Peer)return ok(root.Peer);
      const s=document.createElement('script');s.src='vendor/peerjs/peerjs.min.js?v=1.5.5';s.onload=()=>ok(root.Peer);s.onerror=()=>{library=null;s.remove();no(Error('library'));};document.head.appendChild(s);
    });
  }
  // The two ends of a line: `far` is what the rooms hold, `near` what the client holds.
  function far(send,close,waiting=()=>0){
    const on={};
    return {readyState:1,on(type,fn){on[type]=fn;},get bufferedAmount(){return waiting();},send,close(){if(this.readyState===1){this.readyState=2;close();}},
      hear(text){if(this.readyState===1)on.message?.(text);},gone(){if(this.readyState===3)return;this.readyState=3;on.close?.();}};
  }
  function near(send,close){
    return {readyState:0,onopen:null,onmessage:null,onclose:null,onerror:null,send(text){if(this.readyState===1)send(text);},close(){if(this.readyState<2){this.readyState=2;close();this.gone();}},
      opened(){if(this.readyState===0){this.readyState=1;this.onopen?.();}},hear(text){if(this.readyState===1)this.onmessage?.({data:text});},gone(){if(this.readyState===3)return;this.readyState=3;this.onclose?.();}};
  }
  // A data channel takes messages up to a size; a full view of a battle goes over in pieces.
  function speak(conn,text){for(let i=0;i<text.length||i===0;i+=PIECE)conn.send((i+PIECE<text.length?'+':'.')+text.slice(i,i+PIECE));}
  function listener(hear){let held='';return data=>{if(typeof data!=='string')return;held+=data.slice(1);if(held.length>8e6){held='';return;}if(data[0]==='.'){const whole=held;held='';hear(whole);}};}

  // ---- the host's side ----
  // One hidden page with the simulation, without a picture or a sound (play.html sets __NRTS_SERVER__ in it).
  function simulation(map){
    return new Promise((ok,no)=>{
      const frame=document.createElement('iframe'),since=performance.now();frame.title='Simulatie';frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;frame.dataset.nrtsAuthority='1';
      frame.style.cssText='position:fixed;left:-900px;top:0;width:800px;height:600px;border:0;visibility:hidden;pointer-events:none';
      const url=new URL('play.html',location.href);url.search='?view=iso&test=net&gpu=off&authority=1';url.searchParams.set('kaart',map);frame.src=url.href;document.body.appendChild(frame);
      const look=setInterval(()=>{
        const w=frame.contentWindow,sim=w?.__ONLINE_SIM_V1__;
        if(!sim){if(performance.now()-since>90000){clearInterval(look);frame.remove();no(Error('simulation'));}return;}
        clearInterval(look);
        // Commands and epochs become objects of that page; what comes back is written out before its next step.
        ok({advance:async(commands,...rest)=>JSON.parse(JSON.stringify(sim.advanceTransport(w.JSON.parse(JSON.stringify(commands)),...rest.map(v=>typeof v==='object'?w.JSON.parse(JSON.stringify(v)):v)))),close:async()=>{frame.remove();}});
      },60);
    });
  }
  // A page in the background has slow timers, a worker has not: the match goes on while the host reads his messages.
  function every(ms,fn){
    try{
      const url=URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`],{type:'text/javascript'})),w=new Worker(url);w.onmessage=fn;
      return ()=>{w.terminate();URL.revokeObjectURL(url);};
    }catch(_){const t=setInterval(fn,ms);return ()=>clearInterval(t);}
  }
  async function meet(id){
    const Peer=await load();
    return new Promise((ok,no)=>{
      const peer=id?new Peer(id,options()):new Peer(options()),late=setTimeout(()=>{peer.destroy();no(Error('broker'));},DIAL);
      peer.once('open',()=>{clearTimeout(late);ok(peer);});
      peer.on('error',e=>{if(['peer-unavailable','webrtc'].includes(e.type))return;clearTimeout(late);if(!peer.open){peer.destroy();no(Error(e.type==='browser-incompatible'?'browser':e.type==='unavailable-id'?'taken':'broker'));}});
    });
  }
  async function host(){
    if(hosting)return hosting;
    let code='',peer=null;
    for(let n=0;!peer;n++){code=root.NRTS_MATCH_ROOMS.newCode();try{peer=await meet(PREFIX+code);}catch(e){if(e.message!=='taken'||n>3)throw e;}}
    const rooms=root.NRTS_MATCH_ROOMS.createRooms({host:()=>({create:simulation}),maxRooms:1,joinTimeoutMs:60000,lobbyMs:3600000,awayMs:300000,code:()=>code});
    const lines=new Set(),stop=every(50,()=>{rooms.tick();const now=performance.now();for(const l of lines)if(now-l.heard>SILENCE)l.end.close();});
    peer.on('connection',conn=>{
      if(lines.size>=6){conn.close();return;}
      const line={heard:performance.now(),end:null};
      const end=line.end=far(text=>speak(conn,text),()=>{conn.close({flush:true});setTimeout(()=>{lines.delete(line);end.gone();},50);},()=>(conn.dataChannel?.bufferedAmount||0)+(conn.bufferSize||0)*PIECE);
      conn.on('open',()=>{lines.add(line);rooms.connect(end,conn.peer);});
      conn.on('data',(hear=>data=>{line.heard=performance.now();hear(data);})(listener(text=>{if(text.length<24*1024)end.hear(text);})));
      conn.on('close',()=>{lines.delete(line);end.gone();});conn.on('error',()=>{});
    });
    // The broker may drop us; the friend is not troubled by it, but could not come back without.
    const back=setInterval(()=>{if(peer.disconnected&&!peer.destroyed)try{peer.reconnect();}catch(_){}},4000);
    hosting={code,rooms,close(){if(hosting!==this)return;hosting=null;for(const room of [...rooms.rooms.values()])void rooms.closeRoom(room,'host-left');clearInterval(back);setTimeout(()=>{stop();peer.destroy();},400);}};
    return hosting;
  }
  function openHost(fresh){
    const own=near(text=>queueMicrotask(()=>end?.hear(text)),()=>queueMicrotask(()=>end?.gone()));let end=null;
    (async()=>{
      try{
        if(!fresh&&!hosting)throw Error('host-gone');
        const h=await host();end=far(text=>setTimeout(()=>own.hear(text)),()=>setTimeout(()=>{end.gone();own.gone();},20));
        h.rooms.connect(end,'host');own.opened();
      }catch(e){fail(own,e.message);}
    })();
    return own;
  }

  // ---- the friend's side ----
  function openGuest(room,again){
    let peer=null,conn=null,late=null,watch=null,heard=performance.now();
    const own=near(text=>speak(conn,text),()=>{clearTimeout(late);clearInterval(watch);conn?.close({flush:true});setTimeout(()=>peer?.destroy(),300);});
    const lost=reason=>{if(own.readyState>1)return;if(own.readyState===0&&!again)fail(own,reason);else own.close();};
    (async()=>{
      try{peer=await meet();}catch(e){lost(e.message);return;}
      if(own.readyState>1){peer.destroy();return;}
      peer.on('error',e=>{if(e.type==='peer-unavailable')lost('room-not-found');});
      conn=peer.connect(PREFIX+room,{reliable:true,serialization:'raw'});late=setTimeout(()=>lost('no-line'),DIAL);
      conn.on('open',()=>{clearTimeout(late);heard=performance.now();watch=setInterval(()=>{if(performance.now()-heard>SILENCE)own.close();},2000);own.opened();});
      conn.on('data',(hear=>data=>{heard=performance.now();hear(data);})(listener(text=>own.hear(text))));
      conn.on('close',()=>lost('no-line'));conn.on('error',()=>lost('no-line'));
    })();
    return own;
  }
  // What went wrong is told as the server tells it.
  function fail(own,reason){setTimeout(()=>{own.readyState=1;own.hear(JSON.stringify({type:'error',reason}));own.close();});}

  root.NRTS_PEER_MATCH=Object.freeze({version:'1.0',available:()=>typeof RTCPeerConnection==='function',open:(mode,room,side)=>mode==='create'||side==='france'?openHost(mode==='create'):openGuest(room,mode==='resume'),
    hosting:()=>!!hosting,close:()=>hosting?.close()});
  addEventListener('pagehide',()=>hosting?.close());
})(window);
