'use strict';
// The start page loads no battlefield, renderer, sprites or network connection.
(function installStartMenu(){
  const params=new URLSearchParams(location.search);
  for(const [id,mode,lab,scenario,learn] of [['startLearn','singleplayer',false,null,true],['startSingleplayer','singleplayer'],['startMultiplayer','multiplayer'],['startLab','singleplayer',true],['startFort','singleplayer',false,'verdedig'],['startAssault','singleplayer',false,'verover']]){
    const link=document.getElementById(id),url=new URL('play.html',location.href);
    for(const key of ['gpu','hd'])if(params.has(key))url.searchParams.set(key,params.get(key));
    if(mode==='multiplayer'&&params.has('server'))url.searchParams.set('server',params.get('server'));
    url.searchParams.set('view','iso');url.searchParams.set('mode',mode);if(lab)url.searchParams.set('lab','1');if(scenario)url.searchParams.set('scenario',scenario);if(learn)url.searchParams.set('leer','1');url.searchParams.set('v','147');
    link.href=url.href;
  }
  // Someone who has never played sees the lesson stand out (tutorial-v1.js remembers it).
  let taught=true;try{taught=!!(localStorage.getItem('nrts-geleerd')||localStorage.getItem('nrts-kaart'));}catch{}
  document.getElementById('startLearn').classList.toggle('first',!taught);
  // The map (src/maps/battle-maps.js), remembered on this device. The forts have their own ground; online plays every map.
  const maps=[...document.querySelectorAll('input[name="kaart"]')],KEY='nrts-kaart';
  const mapId=()=>maps.find(m=>m.checked)?.value||'rivierdal';
  function chooseMap(){
    for(const id of ['startSingleplayer','startLab','startMultiplayer']){
      const link=document.getElementById(id),url=new URL(link.href);
      if(mapId()==='rivierdal')url.searchParams.delete('kaart');else url.searchParams.set('kaart',mapId());
      link.href=url.href;
    }
  }
  let wanted=params.get('kaart');try{wanted=wanted||localStorage.getItem(KEY);}catch{}
  const known=maps.find(m=>m.value===wanted);if(known)known.checked=true;
  for(const m of maps)m.addEventListener('change',()=>{try{localStorage.setItem(KEY,mapId());}catch{}chooseMap();if(warmState.started)warmMap();});
  chooseMap();

  // Which country one leads and which one fights (nations-v1.js), for every kind of battle; remembered too.
  const NATIONS=window.__NATIONS_V1__,lands=[...document.querySelectorAll('input[name="land"]')],against=[...document.querySelectorAll('input[name="tegen"]')];
  const picked=list=>list.find(r=>r.checked)?.value;
  for(const e of document.querySelectorAll('[data-land]')){const c=document.createElement('canvas');c.width=96;c.height=64;NATIONS.paint(c.getContext('2d'),e.dataset.land,0,0,96,64);e.style.backgroundImage=`url(${c.toDataURL()})`;}
  function chooseLand(){
    const own=picked(lands);for(const r of against)r.disabled=r.value===own;
    if(picked(against)===own)against.find(r=>r.value===(own==='brittannie'?'frankrijk':'brittannie')).checked=true;
    for(const list of [lands,against])list[0].closest('fieldset').querySelector('legend i').textContent=': '+NATIONS.ALL[picked(list)].name;
    for(const id of ['startLearn','startSingleplayer','startMultiplayer','startLab','startFort','startAssault']){const link=document.getElementById(id);link.href=NATIONS.write(new URL(link.href),own,picked(against)).href;}
  }
  for(const [list,name] of [[lands,'land'],[against,'tegen']]){
    let wish=params.get(name);try{wish=wish||localStorage.getItem('nrts-'+name);}catch{}
    const at=list.find(r=>r.value===wish);if(at)at.checked=true;
    for(const r of list)r.addEventListener('change',()=>{chooseLand();try{localStorage.setItem('nrts-land',picked(lands));localStorage.setItem('nrts-tegen',picked(against));}catch{}showSaved();});
  }
  chooseLand();

  // How strong the computer plays (NRTS_CONFIG.ai, singleplayer only), remembered as well.
  const foes=[...document.querySelectorAll('input[name="vijand"]')],FOE_KEY='nrts-vijand';
  const FOES={rustig:'Rustig: een klein leger dat laat en zelden aanvalt. Goed om te bouwen en te oefenen.',gewoon:'Gewoon: eerst een verkenning na een minuut of vijf, daarna steeds zwaardere aanvallen.',geducht:'Geducht: een groot leger met meer voorraad, dat vroeg en vaak aanvalt.'};
  const setFoe=(url,foe)=>{if(foe==='rustig'||foe==='geducht')url.searchParams.set('vijand',foe);else url.searchParams.delete('vijand');};
  function chooseFoe(){
    const foe=foes.find(f=>f.checked)?.value,link=document.getElementById('startSingleplayer'),url=new URL(link.href);
    setFoe(url,foe);link.href=url.href;document.getElementById('foeStory').textContent=FOES[foe]||'';
  }
  let foeWanted=params.get('vijand');try{foeWanted=foeWanted||localStorage.getItem(FOE_KEY);}catch{}
  const foeKnown=foes.find(f=>f.value===foeWanted);if(foeKnown)foeKnown.checked=true;
  for(const f of foes)f.addEventListener('change',()=>{try{localStorage.setItem(FOE_KEY,f.value);}catch{}chooseFoe();});
  chooseFoe();

  // Battles that were left (saved-game-v1.js): the last one large, the others below it.
  const shelf=window.NRTS_SAVED_GAMES,saved=document.getElementById('startSaved');
  const MAPS={rivierdal:'Het Rivierdal',bergpas:'De Bergpas',eilanden:'De Eilanden'};
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  function when(at){
    const d=new Date(at),now=new Date(),days=Math.round((new Date(now).setHours(0,0,0,0)-new Date(at).setHours(0,0,0,0))/864e5);
    return `${days<=0?'vandaag':days===1?'gisteren':d.toLocaleDateString('nl-NL',{day:'numeric',month:'long'})} om ${d.toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'})}`;
  }
  const story=s=>[MAPS[s.map]||'Slag',s.land?`${NATIONS.ALL[s.land]?.name} tegen ${NATIONS.ALL[s.tegen]?.name}`:'',`${Math.max(1,Math.round(s.elapsed/60))} min gespeeld`,s.foe==='rustig'?'rustige vijand':s.foe==='geducht'?'geduchte vijand':'',s.regiments?`${s.regiments} ${s.regiments===1?'regiment':'regimenten'}`:'',when(s.at)].filter(Boolean).join(' · ');
  function battle(s){
    const url=new URL(document.getElementById('startSingleplayer').href);
    if(s.map==='rivierdal')url.searchParams.delete('kaart');else url.searchParams.set('kaart',s.map);
    NATIONS.write(url,s.land||'frankrijk',s.tegen||'brittannie');setFoe(url,s.foe);url.searchParams.set('hervat',s.id);return url.href;
  }
  function showSaved(){
    const list=shelf?.list()||[];saved.replaceChildren();saved.hidden=!list.length;
    list.forEach((s,i)=>{
      const row=el('div',i?'saved-row':'saved-first'),link=el('a',i?'saved-link':'mode-card start-learn start-resume'),bin=el('button','saved-bin','×');
      link.href=battle(s);if(!i){link.id='startResume';const icon=document.querySelector('#startSingleplayer .mode-icon').cloneNode(true);link.append(icon,el('span','mode-title','Verder spelen'),el('span','mode-description',story(s)));}
      else link.textContent=`Eerdere slag: ${story(s)}`;
      bin.type='button';bin.title='Deze slag wissen';bin.setAttribute('aria-label',`Slag wissen: ${story(s)}`);
      // Twice, so that a battle is not lost by a slip of the finger.
      bin.addEventListener('click',()=>{if(!bin.classList.contains('sure')){bin.classList.add('sure');bin.textContent='Wissen?';setTimeout(()=>{bin.classList.remove('sure');bin.textContent='×';},4000);return;}shelf.drop(s.id).catch(()=>{});showSaved();});
      row.append(link,bin);saved.append(row);
    });
  }
  showSaved();addEventListener('pageshow',showSaved);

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
  // Another map brings its own ground.
  function warmMap(){
    if(mapId()==='rivierdal')return;
    for(const file of ['ground.json','ground-light.webp','gamemap.json'])prefetch(new URL(`graphics-lab/assets/iso/maps/${mapId()}/${file}`,location.href).href);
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
      const other=mapId()!=='rivierdal';
      // The sheets of the countries that play, in the place of the French and the British.
      const plays=[picked(lands),picked(against)].map(l=>NATIONS.ALL[l].prefix),files=new Set();
      for(const file of list.files||[]){
        const [,p,rest]=file.match(/sprites\/iso\/(fr|br)([a-z]?_iso_.*)$/)||[];
        if(!p||rest[0]==='w'||plays.includes(p))files.add(file);
        if(p&&rest[0]!=='w')for(const q of plays)if(q!=='fr'&&q!=='br')files.add(file.replace(/(fr|br)([a-z]?_iso_[^/]*)$/,(m,_,r)=>q+r));
      }
      for(const file of files)if(!other||!file.includes('/iso/game/'))prefetch(new URL(file,location.href).href);
      warmMap();
      warmState.done=true;
    }catch(error){warmState.error=String(error?.message||error);}
  }
  const later=()=>(window.requestIdleCallback||(f=>setTimeout(f,200)))(warm,{timeout:1500});
  if(document.readyState==='complete')later();else addEventListener('load',later,{once:true});
})();
