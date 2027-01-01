'use strict';
// Cache resampled scenery while preserving depth, opacity and clipping.
// Pictures are cached per scale level (quarter octaves), not per drawn size:
// trees, bushes and houses each have their own scale, and a cache per exact size
// needed hundreds of entries that it could only fill two a frame - the scenery
// was resampled from full size for half a minute after every zoom. A level is at
// most 19% larger than the size drawn, so the last step is a cheap, sharp one.
(function installStaticSpriteCache(root) {
  const entries = new Map(), ids = new WeakMap();
  const budget = (matchMedia('(pointer:coarse)').matches ? 24 : 48) * 2 ** 20;
  // New levels a frame: a few always, more while 3 ms of resampling lasts.
  const MIN_CREATE = 2, CREATE_MS = 3;
  let nextId = 0, frame = 0, bytes = 0, createdThisFrame = 0, createMs = 0;
  const stats = { hits: 0, misses: 0, created: 0, evicted: 0, direct: 0 };
  // The picture to draw for these drawImage arguments (the cached level, or the
  // picture itself): { image, args }. Used by draw, and by the WebGL scene,
  // which draws the cached level as a texture.
  // The answer is one and the same object each time, to be used at once: new ones for every tree and
  // house in every frame only make work for the browser.
  const AS_IS = { image: null, args: null }, CUT = { image: null, args: [0, 0, 0, 0, 0, 0, 0, 0] };
  const asIs = (image, args) => { AS_IS.image = image; AS_IS.args = args; return AS_IS; };
  function pick(ctx, image, ...args) { return pickArgs(ctx, image, args); }
  // 'upright': the pixels a point of a canvas that is known to be neither turned nor scaled (the WebGL scene).
  function pickArgs(ctx, image, args, upright = 0) {
    let sx=0, sy=0, sw=image.width, sh=image.height, dx, dy, dw, dh;
    if (args.length === 4) { dx=args[0]; dy=args[1]; dw=args[2]; dh=args[3]; }
    else if (args.length === 8) { sx=args[0]; sy=args[1]; sw=args[2]; sh=args[3]; dx=args[4]; dy=args[5]; dw=args[6]; dh=args[7]; }
    else return asIs(image,args);
    let rx=upright, ry=upright;
    if (!upright) { const m=ctx.getTransform(); rx=Math.hypot(m.a,m.b); ry=Math.hypot(m.c,m.d); }
    const scale=Math.max(dw*rx/sw, dh*ry/sh);
    // Near full size (or larger) the picture itself is drawn: nothing to save.
    if (!(scale>0) || scale>=0.84) { stats.direct++; return asIs(image,args); }
    const level=Math.ceil(Math.log2(scale)*4), s=2**(level/4);
    const w=Math.ceil(sw*s), h=Math.ceil(sh*s), cost=w*h*4;
    if (!(w>0&&h>0) || w>4096 || h>4096 || cost>budget/4) return asIs(image,args);
    let source=ids.get(image); if (!source) ids.set(image,source={ id:++nextId, last:null });
    // The same cut of the same picture as the last time (one kind of tree, over and over) needs no key.
    const near=source.last;
    if (near && near.frame===frame && near.canvas.width && near.sx===sx && near.sy===sy && near.sw===sw && near.sh===sh && near.level===level && near.smooth===ctx.imageSmoothingEnabled && near.quality===ctx.imageSmoothingQuality) { stats.hits++; return cut(near,dx,dy,dw,dh); }
    const key=source.id+':'+sx+':'+sy+':'+sw+':'+sh+':'+level+':'+ctx.imageSmoothingEnabled+':'+ctx.imageSmoothingQuality;
    let entry=entries.get(key);
    if (entry) { if (entry.frame!==frame) { entries.delete(key); entries.set(key,entry); entry.frame=frame; } stats.hits++; }
    else {
      stats.misses++;
      if (createdThisFrame>=MIN_CREATE && createMs>CREATE_MS) return asIs(image,args);
      createdThisFrame++; const t0=performance.now();
      while(bytes+cost>budget && entries.size) {
        const oldest=entries.keys().next().value, old=entries.get(oldest);
        bytes-=old.cost; entries.delete(oldest); old.canvas.width=old.canvas.height=0; stats.evicted++;
      }
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const c=canvas.getContext('2d');c.imageSmoothingEnabled=ctx.imageSmoothingEnabled;
      c.imageSmoothingQuality=ctx.imageSmoothingQuality;c.drawImage(image,sx,sy,sw,sh,0,0,w,h);
      entry={canvas,cost,w,h,frame,sx,sy,sw,sh,level,smooth:ctx.imageSmoothingEnabled,quality:ctx.imageSmoothingQuality};entries.set(key,entry);bytes+=cost;stats.created++;createMs+=performance.now()-t0;
    }
    source.last=entry;
    return cut(entry,dx,dy,dw,dh);
  }
  function cut(entry,dx,dy,dw,dh) {
    const a=CUT.args; CUT.image=entry.canvas; a[2]=entry.w; a[3]=entry.h; a[4]=dx; a[5]=dy; a[6]=dw; a[7]=dh; return CUT;
  }
  function draw(ctx, image, ...args) { const p = pick(ctx, image, ...args); ctx.drawImage(p.image, ...p.args); }
  root.__STATIC_SPRITE_CACHE_V1__=Object.freeze({ draw, pick, pickArgs, beginFrame:()=>{frame++;createdThisFrame=0;createMs=0;},
    stats:()=>({...stats,bytes,budget,entries:entries.size}) });
})(window);
