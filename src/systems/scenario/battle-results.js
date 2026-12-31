'use strict';
(function installBattleResults(root){
  if(!root.NRTS_CONFIG?.territories||root.__BATTLE__)return;
  if(document.readyState!=='complete'){addEventListener('load',()=>installBattleResults(root),{once:true});return;}
  let model,remote=null,shown=null,renderProgress=()=>{},closeResult=()=>{},renderRematch=()=>{};
  function reset(){model=root.NRTS_BATTLE_STATE.create({holdSeconds:0});model.observe(units,buildings,true);remote=null;shown=null;closeResult();renderProgress();}
  const state=()=>root.__ONLINE_MATCH_V1__?.active?(remote||model.state()):model.state();
  function finish(result){if(!result)return;gameOver=true;showBattleOutcome(result.winner==='draw'?'GELIJKSPEL':result.winner==='france'?'OVERWINNING!':'NEDERLAAG',explanation(result));renderResult(result,'france');}
  checkVictory=function checkBattleVictory(){if(root.__ONLINE_MATCH_V1__?.active)return;if(gameOver)return;const fleet=root.__SHIPS_V1__;finish(model.elimination(fleet?[...units,...fleet.aboard(),...fleet.drowned()]:units,buildings,elapsed,root.__TERRITORIES__?.state()));};
  const oldUpdate=update;
  update=function updateUntilBattleEnds(dt){if(gameOver)return;return oldUpdate(dt);};
  const oldReset=resetGame;
  resetGame=function resetGameWithBattleResults(...args){const value=oldReset.apply(this,args);reset();return value;};
  (root.__SAVED_PARTS__ ||= []).push(['battle',()=>model.keep(),k=>{model.load(k);renderProgress();}]);
  root.__BATTLE__=Object.freeze({state,hunted:e=>hunted(e),resetRemote(){remote=null;shown=null;closeResult();renderProgress();},lobby(){renderRematch();},territoryStep(dt,territories){if(gameOver||root.__ONLINE_MATCH_V1__?.active)return;finish(model.territoryStep(dt,territories,elapsed));renderProgress();},receive(value,side){if(!value)return;remote=value;renderProgress();if(value.result)renderResult(value.result,side);}});
  // A side without headquarters cannot hide: its last buildings, and its last few soldiers, show on the map.
  const FEW=6;
  function hunted(e){const left=e&&(root.__ONLINE_MATCH_V1__?.active?null:model.state().last[e.side]);return !!left&&!e.dead&&(e.kind==='building'||(e.kind==='unit'&&e.type!=='worker'&&left.troops<=FEW));}
  const baseVisible=isVisibleToFrance;
  isVisibleToFrance=function visibleOrHunted(e){return baseVisible(e)||hunted(e);};
  const names={france:'Frankrijk',britain:'Groot-Brittannië'};
  function explanation(result){return result.reason==='territories'?`${names[result.winner]} heeft alle drie gebieden twee minuten onbetwist beheerst.`:result.winner==='draw'?'Beide legers zijn al hun gebouwen en soldaten kwijt.':`${names[result.winner]} heeft alle vijandelijke gebouwen en soldaten uitgeschakeld.`;}
  function renderResult(result,side){
    if(root.__NRTS_SERVER__||shown)return;shown=result;
    messageEl.classList.add('hidden');
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    document.getElementById('battleResultTitle').textContent=result.winner==='draw'?'Gelijkspel':result.winner===side?'Overwinning!':'Nederlaag';
    document.getElementById('battleResultReason').textContent=explanation(result);
    document.getElementById('battleResultDuration').textContent=`Speelduur ${time(result.elapsed)}`;
    for(const faction of ['france','britain'])for(const key of ['trained','unitsLost','unitsRemaining','buildingsLost','buildingsRemaining','territories'])document.getElementById(`battle-${faction}-${key}`).textContent=String(result.stats[faction][key]);
    document.getElementById('battleAgain').hidden=!!root.__ONLINE_MATCH_V1__?.active;
    document.getElementById('battleOnlineNote').hidden=!root.__ONLINE_MATCH_V1__?.active;
    renderRematch();
    document.getElementById('battleResult').showModal();
  }
  function time(seconds){const n=Math.max(0,Math.floor(seconds));return`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`;}
  reset();
  if(root.__NRTS_SERVER__)return;
  const style=document.createElement('style');style.textContent=`
    #battleResult{box-sizing:border-box;background:#19231d;color:#eee6d4;border:1px solid #b6a071;border-radius:12px;width:min(620px,calc(100vw - 24px));max-height:90dvh;overflow:auto;padding:24px;font:15px/1.5 system-ui}#battleResult::backdrop{background:rgba(0,0,0,.72)}#battleResult h2{margin:0;font-size:clamp(26px,7vw,40px);color:#f2d98f}#battleResult p{margin:8px 0}#battleResult table{width:100%;border-collapse:collapse;font-size:14px;margin:18px 0}#battleResult th,#battleResult td{padding:8px 4px;border-bottom:1px solid #52604d;text-align:right}#battleResult th:first-child{text-align:left;font-weight:500}#battleResult thead th{font-weight:700}#battleResult button{min-height:44px;padding:8px 12px;font:inherit;margin:4px}#battleResult [hidden]{display:none!important}#battleProgress{font-size:13px;color:#f2d98f;margin:12px 0}@media(max-width:440px){#battleResult{padding:16px}#battleResult table{font-size:12px}#battleResult th,#battleResult td{padding:8px 2px}}
  `;document.head.appendChild(style);
  const dialog=document.createElement('dialog');dialog.id='battleResult';dialog.setAttribute('aria-labelledby','battleResultTitle');dialog.setAttribute('aria-describedby','battleResultReason');
  dialog.innerHTML='<h2 id="battleResultTitle"></h2><p id="battleResultReason"></p><p id="battleResultDuration"></p><table><thead><tr><th scope="col">Leger</th><th scope="col">🇫🇷 Frankrijk</th><th scope="col">🇬🇧 Groot-Brittannië</th></tr></thead><tbody></tbody></table><button id="battleAgain" type="button">Nieuwe slag</button><button id="battleRematch" type="button" hidden>Opnieuw spelen</button><button id="battleMenu" type="button">Hoofdmenu</button><p id="battleOnlineNote">Kies allebei Opnieuw spelen voor een nieuwe slag in dezelfde kamer.</p><p id="battleRematchStatus" role="status" aria-live="polite"></p>';
  const rows={trained:'Getrainde eenheden',unitsLost:'Verloren eenheden',unitsRemaining:'Resterende eenheden',buildingsLost:'Verloren gebouwen',buildingsRemaining:'Resterende gebouwen',territories:'Gebieden in bezit'};
  for(const [key,label]of Object.entries(rows)){const tr=document.createElement('tr'),th=document.createElement('th');th.scope='row';th.textContent=label;tr.appendChild(th);for(const side of ['france','britain']){const td=document.createElement('td');td.id=`battle-${side}-${key}`;tr.appendChild(td);}dialog.querySelector('tbody').appendChild(tr);}
  document.body.appendChild(dialog);dialog.addEventListener('cancel',e=>e.preventDefault());
  closeResult=()=>{dialog.close();messageEl.classList.add('hidden');};
  document.getElementById('battleAgain').onclick=()=>{if(!root.__ONLINE_MATCH_V1__?.active)resetGame();};
  renderRematch=()=>{
    const online=root.__ONLINE_MATCH_V1__,button=document.getElementById('battleRematch'),detail=document.getElementById('battleRematchStatus');
    button.hidden=!online?.active;
    if(!online?.active){detail.textContent='';return;}
    const mine=online.roomInfo?.players.find(p=>p.side===online.side),other=online.roomInfo?.players.find(p=>p.side!==online.side);
    button.disabled=online.phase!=='finished'||!online.stats().connected||!other?.connected||!!mine?.rematch;
    button.textContent=mine?.rematch?'Wachten op tegenstander…':'Opnieuw spelen';
    detail.textContent=online.phase==='restarting'?'Nieuwe slag laden…':!other?.connected?'Wachten tot de tegenstander weer verbonden is.':mine?.rematch?'Jij wilt opnieuw spelen. De tegenstander moet ook instemmen.':other?.rematch?`${other.name} wil opnieuw spelen.`:'';
  };
  document.getElementById('battleRematch').onclick=()=>{if(root.__ONLINE_MATCH_V1__?.requestRematch())document.getElementById('battleRematch').disabled=true;};
  document.getElementById('battleMenu').onclick=()=>document.getElementById('mainMenuButton').click();
  const rules=document.createElement('p');rules.id='battleRules';rules.textContent='Je wint pas als alle vijandelijke gebouwen én soldaten weg zijn. Gebieden leveren voorraden op.';
  const progress=document.createElement('p');progress.id='battleProgress';progress.setAttribute('role','status');progress.setAttribute('aria-live','polite');
  // The territories panel may install after this load listener. Attach once when
  // its DOM exists, using the following module's explicit notification as well.
  renderProgress=()=>{const panel=document.getElementById('territoriesPanel');if(panel&&!rules.isConnected){panel.insertBefore(rules,panel.querySelector('article'));panel.insertBefore(progress,panel.querySelector('article'));}const left=state().last?.[root.__ONLINE_MATCH_V1__?.active&&root.__ONLINE_MATCH_V1__.side==='britain'?'france':'britain'];
    const many=(n,one,more)=>`${n} ${n===1?one:more}`,text=left?`Hoofdkwartier van de vijand gevallen · nog ${many(left.buildings,'gebouw','gebouwen')} en ${many(left.troops,'soldaat','soldaten')}`:'Eerst het hoofdkwartier, dan de rest: zo valt het vijandelijke leger het snelst uiteen.';
    if(progress.textContent!==text)progress.textContent=text;};
  addEventListener('territories-ui-ready',renderProgress,{once:true});renderProgress();
})(window);
