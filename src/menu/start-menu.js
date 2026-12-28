'use strict';
// The start page loads no battlefield, renderer, sprites or network connection.
(function installStartMenu(){
  const params=new URLSearchParams(location.search);
  for(const [id,mode,lab,scenario] of [['startSingleplayer','singleplayer'],['startMultiplayer','multiplayer'],['startLab','singleplayer',true],['startFort','singleplayer',false,'verdedig'],['startAssault','singleplayer',false,'verover']]){
    const link=document.getElementById(id),url=new URL('play.html',location.href);
    for(const key of ['gpu','hd'])if(params.has(key))url.searchParams.set(key,params.get(key));
    if(mode==='multiplayer'&&params.has('server'))url.searchParams.set('server',params.get('server'));
    url.searchParams.set('view','iso');url.searchParams.set('mode',mode);if(lab)url.searchParams.set('lab','1');if(scenario)url.searchParams.set('scenario',scenario);url.searchParams.set('v','147');
    link.href=url.href;
  }
  // Lichte modus: on unless switched off here (remembered on this device).
  const light=document.getElementById('lightMode'),mode=window.__LIGHT_MODE__;
  if(light&&mode){
    light.checked=mode.saved()??true;
    light.addEventListener('change',()=>{mode.save(light.checked);if(light.checked)warm();});
  }

  // Sneller opstarten: while the player chooses, the browser fetches the battle
  // (play.html, its scripts and the pictures a light start needs) at low
  // priority, so pressing a button starts it from the cache. Only in lichte
  // modus (a test browser only when it asks for it, as in the battle), and never
  // when the device asks to save data. The scripts come from play.html itself
  // (bundles in a deployment), the pictures from warm-list.json
  // (scripts/make-warm-list.js).
  const warmState={started:false,done:false,files:[]};
  window.__START_WARMUP__=warmState;
  const lightWanted=()=>!!mode&&(mode.on||mode.saved()===true)&&(!light||light.checked);
  function prefetch(href){
    if(warmState.files.includes(href))return;
    const link=document.createElement('link');
    link.rel='prefetch';link.href=href;
    document.head.appendChild(link);warmState.files.push(href);
  }
  async function warm(){
    if(warmState.started||!lightWanted()||navigator.connection?.saveData)return;
    warmState.started=true;
    try{
      const play=document.getElementById('startSingleplayer').href;
      const html=await (await fetch(play)).text();
      prefetch(play);
      for(const [,href] of html.matchAll(/<(?:script|link rel="stylesheet")[^>]*?(?:src|href)="([^"]+)"/g))prefetch(new URL(href,play).href);
      const list=await (await fetch('src/menu/warm-list.json')).json();
      for(const file of list.files||[])prefetch(new URL(file,location.href).href);
      warmState.done=true;
    }catch(error){warmState.error=String(error?.message||error);}
  }
  const later=()=>(window.requestIdleCallback||(f=>setTimeout(f,200)))(warm,{timeout:1500});
  if(document.readyState==='complete')later();else addEventListener('load',later,{once:true});
})();
