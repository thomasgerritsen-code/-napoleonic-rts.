'use strict';
// The start page loads no battlefield, renderer, sprites or network connection.
(function installStartMenu(){
  const params=new URLSearchParams(location.search);
  for(const [id,mode,lab] of [['startSingleplayer','singleplayer'],['startMultiplayer','multiplayer'],['startLab','singleplayer',true]]){
    const link=document.getElementById(id),url=new URL('play.html',location.href);
    for(const key of ['gpu','hd'])if(params.has(key))url.searchParams.set(key,params.get(key));
    if(mode==='multiplayer'&&params.has('server'))url.searchParams.set('server',params.get('server'));
    url.searchParams.set('view','iso');url.searchParams.set('mode',mode);if(lab)url.searchParams.set('lab','1');url.searchParams.set('v','147');
    link.href=url.href;
  }
  // Lichte modus: on unless switched off here (remembered on this device).
  const light=document.getElementById('lightMode'),mode=window.__LIGHT_MODE__;
  if(light&&mode){
    light.checked=mode.saved()??true;
    light.addEventListener('change',()=>mode.save(light.checked));
  }
})();
