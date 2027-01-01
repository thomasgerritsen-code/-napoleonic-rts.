'use strict';
// ---------- The campaign map of the start menu ----------
// The staff map with a pennant for each battle of the campaign (src/campaign/chapters-v1.js): the
// ones won fly the player's colours, the next one waves, those after it are still furled. A pennant
// opens its order; from there the battle starts. Countries and strength are those of the menu.
(function installCampaignMap(){
  const K=window.__CAMPAIGN_CHAPTERS__,N=window.__NATIONS_V1__,open=document.getElementById('startCampaign');
  if(!K||!open)return;
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  const picked=name=>document.querySelector(`input[name="${name}"]:checked`)?.value;
  const own=()=>N.ALL[picked('land')]||N.ALL.frankrijk,foe=()=>N.ALL[picked('tegen')]||N.ALL.brittannie;
  // The stories speak of the British; here, as in the battle, of whoever has been chosen.
  const words=t=>t.replace(/\b(Britten|Britse|Brits|Frans(?:en|e)?)\b/g,w=>w==='Britten'?foe().people:w==='Britse'?foe().adj[1]:w==='Brits'?foe().adj[0]:w==='Fransen'?own().people:w==='Franse'?own().adj[1]:own().adj[0]);
  const MEDAL='<svg viewBox="0 0 32 40" aria-hidden="true"><path class="lint" d="M9 1h14l-4.5 13h-5z"/><path class="kruis" d="M11.5 12h9l-2.6 9.4 9.6-2.9v9l-9.6-2.6 2.6 9.6h-9l2.6-9.6-9.6 2.6v-9l9.6 2.9z"/><circle class="hart" cx="16" cy="23" r="4"/></svg>';
  function medals(n){const box=el('span','vt-medals');box.setAttribute('role','img');box.setAttribute('aria-label',`${n} van 3 medailles`);for(let i=0;i<3;i++){const m=el('i',i<n?'won':'');m.innerHTML=MEDAL;box.append(m);}return box;}
  const dialog=document.createElement('dialog');dialog.id='campaignMap';dialog.setAttribute('aria-labelledby','campaignMapTitle');
  const head=el('header'),title=el('h2','','De veldtocht'),sum=el('p','vt-sum'),close=el('button','vt-close','×');
  title.id='campaignMapTitle';close.type='button';close.setAttribute('aria-label','Sluiten');close.onclick=()=>dialog.close();head.append(title,sum,close);
  const sheet=el('div','vt-sheet'),order=el('section','vt-order');order.setAttribute('aria-live','polite');dialog.append(head,sheet,order);document.body.append(dialog);
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  let at=null;
  // The pennant in the colours of who holds the place.
  function flag(land){const f=el('i','vt-flag');f.style.backgroundImage=document.querySelector(`[data-land="${land.id}"]`).style.backgroundImage;return f;}
  function route(all){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 160 100');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');
    K.CHAPTERS.slice(1).forEach((c,i)=>{const a=K.CHAPTERS[i].pin,b=c.pin,line=document.createElementNS('http://www.w3.org/2000/svg','path'),mx=(a[0]+b[0])*80,my=(a[1]+b[1])*50,dx=(b[0]-a[0])*160,dy=(b[1]-a[1])*100;
      line.setAttribute('d',`M${a[0]*160} ${a[1]*100}Q${mx-dy*.14} ${my+dx*.14} ${b[0]*160} ${b[1]*100}`);line.setAttribute('class',K.open(c.id,all)?'gone':'');svg.append(line);});
    return svg;
  }
  // What the button of the menu says of it.
  function tell(){
    const all=K.read(),next=K.next(all),say=open.querySelector('.mode-description'),n=K.total(all);
    say.textContent=!next?`Gewonnen, met ${n} van ${K.CHAPTERS.length*3} medailles.`:n?`Verder met slag ${K.CHAPTERS.indexOf(next)+1}: ${next.name}. ${n} ${n===1?'medaille':'medailles'} verdiend.`:'Zes slagen die bij elkaar horen: van de eerste brug tot de bergpas.';
  }
  function draw(){
    const all=K.read(),next=K.next(all);at=at||(next||K.CHAPTERS.at(-1)).id;
    sum.textContent=next?`${K.total(all)} van ${K.CHAPTERS.length*3} medailles`:`Gewonnen! ${K.total(all)} van ${K.CHAPTERS.length*3} medailles`;
    sheet.replaceChildren(route(all));
    K.CHAPTERS.forEach((c,i)=>{
      const b=el('button','vt-pin'),won=K.medalsOf(c.id,all),free=K.open(c.id,all);b.type='button';b.dataset.slag=c.id;b.style.left=`${c.pin[0]*100}%`;b.style.top=`${c.pin[1]*100}%`;
      if(won)b.classList.add('won');else if(free)b.classList.add('next');else b.classList.add('later');if(at===c.id){b.classList.add('chosen');b.setAttribute('aria-current','true');}
      b.append(flag(won?own():foe()),el('b','',String(i+1)));b.setAttribute('aria-label',`Slag ${i+1}: ${c.name}${won?`, gewonnen met ${won} medailles`:free?', aan de beurt':', nog niet aan de beurt'}`);
      b.onclick=()=>{at=c.id;draw();sheet.querySelector(`[data-slag="${c.id}"]`).focus({preventScroll:true});};sheet.append(b);
    });
    const c=K.get(at),won=K.medalsOf(at,all),free=K.open(at,all),top=el('div','vt-head');
    top.append(el('p','vt-over',`Slag ${K.CHAPTERS.indexOf(c)+1} · ${c.place}`),el('h3','',c.name),medals(won));
    const parts=[top,el('p','vt-story',words(c.story)),el('p','vt-task',words(c.task))];
    if(free){const go=el('a','vt-start',won?'Speel opnieuw':'Naar de slag');go.id='campaignGo';
      const from=new URL(location.href);from.searchParams.set('land',picked('land')||'frankrijk');from.searchParams.set('tegen',picked('tegen')||'brittannie');const s=picked('vijand');if(s==='rustig'||s==='geducht')from.searchParams.set('vijand',s);else from.searchParams.delete('vijand');
      go.href=K.address(at,from.href);parts.push(go);}
    else parts.push(el('p','vt-wait','Win eerst de slag ervoor.'));
    order.replaceChildren(...parts);
  }
  function show(){at=null;draw();if(!dialog.open)dialog.showModal();document.getElementById('campaignGo')?.focus({preventScroll:true});}
  open.addEventListener('click',show);tell();addEventListener('pageshow',()=>{tell();if(dialog.open)draw();});
  if(new URLSearchParams(location.search).has('veldtocht'))show();
})();
