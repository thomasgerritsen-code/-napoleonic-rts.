'use strict';
// v265: the sound button, and when sound may begin. A browser lets a page make no sound before the player
// has touched it: the first touch in the battle opens it, unless the player had switched it off before.
// What is heard, and where, is soundscape-v1's business.
(function installTopdownSoundV265(root){
  if(!root.NRTS)return;
  const S=root.__SOUNDSCAPE_V1__,KEY='nrts-sound',params=new URLSearchParams(root.location?.search||'');
  const stats={shots:0,muskets:0,cannons:0,unlockAttempts:0};
  const supported=!!S?.supported;
  const button=document.createElement('button');
  button.id='topdown-audio-toggle';
  button.type='button';
  document.getElementById('resetBtn')?.insertAdjacentElement('afterend',button);
  const enabled=()=>!!S?.isOn();
  function show(){
    const on=enabled();
    button.textContent=on?'🔊 Geluid uit':'🔇 Geluid aan';
    button.title=supported?(on?'Het geluid staat aan':'Zet het geluid aan'):'Deze browser kan geen geluid maken';
    button.setAttribute('aria-label',on?'Zet het geluid uit':'Zet het geluid aan');
    button.setAttribute('aria-pressed',String(on));
  }
  show();button.disabled=!supported;
  const recall=()=>{try{return localStorage.getItem(KEY);}catch(_e){return null;}};
  async function set(on,remember){
    if(!supported)return false;
    if(on)stats.unlockAttempts++;
    await S.setOn(on);show();
    if(remember)try{localStorage.setItem(KEY,enabled()?'1':'0');}catch(_e){/* private window */}
    return enabled();
  }
  button.addEventListener('click',()=>{void set(!enabled(),true);});
  // Tests and machines hear nothing unless they ask for it (?geluid=1).
  const asks=params.get('geluid');
  if(supported&&asks!=='0'&&(asks==='1'||recall()!=='0'&&!root.navigator?.webdriver&&!params.has('test'))){
    const first=e=>{
      if(e.target?.closest?.('#topdown-audio-toggle,[data-for=topdown-audio-toggle]'))return stop();
      void set(true,false).then(on=>{if(on)stop();});
    };
    const kinds=['pointerup','touchend','click','keydown'],stop=()=>{for(const k of kinds)document.removeEventListener(k,first,true);};
    for(const k of kinds)document.addEventListener(k,first,true);
  }
  function shot(unit,kind){
    if(!unit||!enabled())return;
    stats.shots++;if(kind==='cannon')stats.cannons++;else stats.muskets++;
    S.shot(unit,kind);
  }
  const api=Object.freeze({
    version:'265.0',projection:'Canvas2D',requiresUserGesture:true,enabled,
    supported,stats:()=>({...stats,voices:S?.stats().voices||0,enabled:enabled()}),
    shot,buttonId:button.id
  });
  root.__TOPDOWN_AUDIO_V265__=api;
  root.NRTS.subsystems.register('topdown-audio-v265',api,{
    phase:'2d-only',legacyBridge:false,
    responsibility:'the sound button, remembered choice and first-touch start of soundscape-v1'
  });
})(window);
