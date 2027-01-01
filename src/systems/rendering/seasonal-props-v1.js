'use strict';
// Recolour shared plant pictures once, never individual trees or full maps.
(function installSeasonalProps(root){
 const config=root.NRTS_CONFIG?.seasons;if(!config)return;
 const budget=config.paletteBudgetMiB*2**20,entries=new Map(),ids=new WeakMap(),failed=new Set();
 let bytes=0,nextId=0,createdThisFrame=0;
 const stats={created:0,hits:0,evicted:0,failures:0,maxCreatedPerFrame:0};
 // Every kind turns in its own colour: [the one, the other, how much of the green goes,
 // how much light comes through the leaves]. The two lie through each
 // other in patches, as a crown turns. Oak, beech and the plain bushes, of which there are most, come in two ways.
 const TONES={oak:[[190,106,40],[214,150,56],.94,1.15],oak2:[[212,158,62],[156,132,58],.8,1.4],beech:[[206,94,36],[226,136,46],.95,1.1],beech2:[[176,74,38],[210,112,42],.95,1.15],
  birch:[[238,180,54],[214,148,42],.95,1.5],poplar:[[228,166,50],[196,140,48],.94,1.55],willow:[[200,178,78],[160,158,74],.78,1.4],hazel:[[220,172,64],[182,142,58],.9,1.5],
  bush:[[172,128,54],[146,126,62],.66,1.25],bush2:[[198,104,44],[178,128,56],.85,1.15],roundbush:[[186,142,58],[150,130,60],.7,1.3],roundbush2:[[190,86,42],[200,126,52],.88,1.1],
  hawthorn:[[178,80,44],[192,122,50],.85,1.15],dogwood:[[166,46,46],[190,84,50],.95,1.15],bramble:[[142,66,48],[120,106,58],.62,1.15],dogrose:[[200,124,52],[162,126,60],.78,1.3],
  elder:[[208,178,92],[166,156,80],.8,1.4],blackthorn:[[172,120,54],[132,112,58],.72,1.25],sallow:[[212,182,84],[176,160,76],.85,1.4],fern:[[182,104,46],[150,96,46],.95,1.2],
  reed:[[206,174,100],[190,154,84],.95,1.2],heather:[[154,96,66],[132,104,62],.7,1.1]},PLAIN=[[218,113,30],[218,113,30],.95,1];
 // Slow noise from 0 to 1 over the picture: the patches.
 const knot=(x,y)=>{const v=Math.sin(x*127.1+y*311.7)*43758.5453;return v-Math.floor(v);};
 function patch(x,y){const a=Math.floor(x),b=Math.floor(y),u=x-a,v=y-b,p=u*u*(3-2*u),q=v*v*(3-2*v),top=knot(a,b)*(1-p)+knot(a+1,b)*p,low=knot(a,b+1)*(1-p)+knot(a+1,b+1)*p;return top*(1-q)+low*q;}
 function drop(key){const e=entries.get(key);bytes-=e.cost;e.canvas.width=e.canvas.height=0;entries.delete(key);stats.evicted++;}
 function source(image,palette,kind,way=0){
  if(palette!=='autumn'&&palette!=='winter')return image;
  if(!ids.has(image))ids.set(image,++nextId);const id=ids.get(image),other=palette==='autumn'&&way>.55&&TONES[kind+'2']?'2':'',key=id+':'+palette+other;
  let e=entries.get(key);if(e){entries.delete(key);entries.set(key,e);stats.hits++;return e.canvas;}
  const fallback=(entries.get(id+':autumn')||entries.get(id+':autumn2'))?.canvas||image,cost=image.width*image.height*4;
  if(createdThisFrame>=1||cost>budget/2||failed.has(key))return fallback;
  createdThisFrame++;stats.maxCreatedPerFrame=Math.max(stats.maxCreatedPerFrame,createdThisFrame);
  while(bytes+cost>budget&&entries.size)drop(entries.keys().next().value);
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  try{
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height),data=pixels.data;
   const winter=palette==='winter',[one,two,gone,lift]=winter?[[214,228,235],[214,228,235],1,1]:TONES[kind+other]||PLAIN,cell=Math.max(4,Math.min(c.width,c.height)/7),tint=[0,0,0];
   for(let i=0;i<data.length;i+=4){
    if(!data[i+3])continue;
    const r=data[i],g=data[i+1],b=data[i+2],green=Math.max(Math.min(1,(g-Math.max(r,b)*1.04)/Math.max(1,g)*5),
     // Flowers, brown heath and reed are not green, but the snow lies on them too.
     winter&&image.snowy&&data[i+3]>200&&r+g+b>60?.68:0);
    if(!green)continue;
    const light=(r*.25+g*.6+b*.15)/160;
    const upper=Math.max(0,Math.min(1,(.9-Math.floor(i/4/c.width)/c.height)/.3));
    const x=i/4%c.width,y=Math.floor(i/4/c.width),m=winter?0:Math.max(0,Math.min(1,patch(x/cell+id*7,y/cell)*.7+patch(x/cell*2.7,y/cell*2.7+id)*.5-.1));
    for(let k=0;k<3;k++)tint[k]=one[k]+(two[k]-one[k])*m;
    const weight=green*(winter?.92*upper:gone),shade=winter?.65+Math.min(1,light)*.4:Math.max(.25,Math.min(1.15,light*lift));
    data[i]=r*(1-weight)+Math.min(255,tint[0]*shade)*weight;
    data[i+1]=g*(1-weight)+Math.min(255,tint[1]*shade)*weight;
    data[i+2]=b*(1-weight)+Math.min(255,tint[2]*shade)*weight;
   }
   ctx.putImageData(pixels,0,0);entries.set(key,{canvas:c,cost});bytes+=cost;stats.created++;return c;
  }catch(_){c.width=c.height=0;failed.add(key);stats.failures++;return image;}
 }
 root.__SEASONAL_PROPS_V1__=Object.freeze({source,beginFrame:()=>{createdThisFrame=0;},
  reset(){for(const key of [...entries.keys()])drop(key);failed.clear();createdThisFrame=0;},
  stats:()=>({...stats,bytes,budget,entries:entries.size,createdThisFrame})});
})(window);
