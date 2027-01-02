'use strict';
// WebGL scene layer for the iso view. The depth-sorted scene - men, horses,
// guns, trees, houses, buildings - is drawn by the graphics chip into a canvas
// of its own, a page layer between the game canvas (the ground and what lies
// on it) and the layer of shots and smoke above it. Nothing is ever copied
// back into a 2D canvas (that stall is why the older GPU sprite path stays off
// on phones): the browser lays the layers over each other.
// Sprites are cut into 512 px tiles in one array texture (a bounded LRU, as
// iso-gpu-v1); small pictures share a layer (a fort is a hundred little pieces). Whatever the scene still draws by hand (a blood pool, a bridge,
// a man clipped by his trench) the iso view draws into a 2D scratch canvas,
// and that region is laid in as a texture at its place in the painter's order.
// On phones it is on by default: there the canvas drew every sprite with a
// draw call of its own (the older GPU path stays off there, see iso-gpu-v1),
// and this layer draws the whole scene in one or two. Without WebGL2, or when
// the context is lost or fails, the canvas draws as before. On a computer it is on
// when there is a real graphics chip (without one the canvas is as quick).
// ?gl=0 keeps it off, ?gl=1 puts it on whatever the chip.
(function installIsoGlScene(root) {
  const params = new URLSearchParams(location.search);
  const game = document.getElementById('game');
  if (!game || root.__ISO_GL_SCENE_V1__) return;
  const mobile = root.__MOBILE_RENDER_BUDGET_V1__?.state?.()?.mobile ??
    (matchMedia('(pointer:coarse)').matches || Math.min(innerWidth, innerHeight) <= 700);
  let enabled = params.get('gl') !== '0', paused = false;
  const TILE = 512, STORAGE = TILE + 2, LAYER_BYTES = STORAGE * STORAGE * 4;
  const budget = (mobile ? 96 : 160) * 2 ** 20, layerCount = Math.floor(budget / LAYER_BYTES);
  const MAX_UPLOADS = mobile ? 8 : 16;          // new tiles a frame, small ones by their share (the rest wait a frame, drawn by hand)
  const CELLS = [64, 128, 257, STORAGE];        // sizes of a place in a layer: 64, 16, 4 or 1 of them, or a mix of width and height
  const stats = { frames: 0, draws: 0, sprites: 0, inserts: 0, insertPixels: 0, uploads: 0, evictions: 0,
    bytes: 0, fallbacks: 0, contextLosses: 0, lastError: null, software: false };
  const el = document.createElement('canvas');
  el.id = 'iso-gl'; el.dataset.overlay = 'iso'; el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:0;top:0;z-index:3;pointer-events:none;display:none';
  // The layer of shots, smoke and dust drawn after the scene, above it.
  const fx = document.createElement('canvas'), fxCtx = fx.getContext('2d');
  fx.id = 'iso-fx'; fx.dataset.overlay = 'iso'; fx.setAttribute('aria-hidden', 'true');
  fx.style.cssText = 'position:fixed;left:0;top:0;z-index:3;pointer-events:none;display:none';
  game.insertAdjacentElement('afterend', el); el.insertAdjacentElement('afterend', fx);
  // Cleared only after something was drawn on it, and out of the page while there is nothing on it: a phone
  // lays every full-screen layer over the field again for each frame, empty or not.
  let fxUsed = false, fxShown = false, fxEmpty = 0;
  for (const name of ['fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage', 'fillText', 'strokeText', 'putImageData']) {
    const base = fxCtx[name]; fxCtx[name] = function () { fxUsed = true; return base.apply(fxCtx, arguments); };
  }
  function settleFx() {
    fxEmpty = fxUsed ? 0 : fxEmpty + 1; const on = fxUsed || fxShown && fxEmpty < 20;      // not on and off between two puffs
    if (on !== fxShown) { fxShown = on; fx.style.display = on ? 'block' : 'none'; }
  }
  // Hand drawing inside the scene goes here first (never shown).
  const scratch = document.createElement('canvas'), scratchCtx = scratch.getContext('2d');

  let gl = null, sprite = null, plain = null, arrayTexture = null, insertTexture = null, lost = false, failed = false;
  let freeLayers = [], slots = new Map(), layers = new Map(), frame = 0, queued = 0, uploaded = 0, width = 0, height = 0, dpr = 1;
  const textures = new Map(), sourceIds = new WeakMap(); let nextSourceId = 1;
  const vertices = new Float32Array(6 * 7 * 2048);

  function shader(type, source) {
    const sh = gl.createShader(type); gl.shaderSource(sh, source); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { const why = gl.getShaderInfoLog(sh); gl.deleteShader(sh); throw Error(why); }
    return sh;
  }
  function programOf(vsText, fsText, attributes) {
    const p = gl.createProgram(), vs = shader(gl.VERTEX_SHADER, vsText), fs = shader(gl.FRAGMENT_SHADER, fsText);
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = attributes.reduce((n, a) => n + a[1], 0) * 4; let offset = 0;
    for (const [name, size] of attributes) {
      const loc = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset); offset += size * 4;
    }
    return { p, vao, buffer, resolution: gl.getUniformLocation(p, 'resolution'), image: gl.getUniformLocation(p, 'image') };
  }
  const VS = (uv) => `#version 300 es
    in vec2 position; in ${uv} uv; in float opacity; uniform vec2 resolution; out ${uv} vUv; out float vOpacity;
    void main(){gl_Position=vec4(position.x*2.0/resolution.x-1.0,1.0-position.y*2.0/resolution.y,0.0,1.0);vUv=uv;vOpacity=opacity;}`;
  function setup() {
    // 'wear' (-1..1, 0 as painted): darker below nought, above it lighter, dusty and less bright of colour.
    // With MAN (10) added it is a man or beast out of an atlas: his shadow a see-through blue, his dark side with
    // colour in it, and light along his upper left edge, so that in a close rank one man stands clear of the next.
    // Each ten more is another coat for a chestnut horse: bay, black, grey, sorrel. Horsehair is told by its brown
    // (cuffs are redder, leather greyer, a face paler), so rider and saddle keep their colours.
    sprite = programOf(VS('vec3').replace('uniform vec2', 'in float wear; out float vWear; uniform vec2').replace('vOpacity=opacity;', 'vOpacity=opacity;vWear=wear;'), `#version 300 es
      precision mediump float; in vec3 vUv; in float vOpacity; in float vWear; uniform highp sampler2DArray image; out vec4 color;
      void main(){vec4 c=texture(image,vUv);
        float w=vWear;
        if(w>5.0){float n=floor((w+5.0)*.1);w-=n*10.0;float a=c.a;if(a>.01){vec3 u=c.rgb/a;
          if(n>1.5){float q=(u.g-u.b)/max(u.r-u.b,.02),t=(u.r-u.b)/max(u.r,.02),v=dot(u,vec3(.3,.59,.11));
            float m=smoothstep(.14,.22,q)*smoothstep(.76,.66,q)*smoothstep(.24,.36,t)*smoothstep(.07,.14,u.r)*(1.0-smoothstep(.48,.58,u.r)*smoothstep(.48,.40,t));
            u=mix(u,n<2.5?u*vec3(.66,.60,.55):n<3.5?v*vec3(.34,.32,.35)+.012:n<4.5?pow(min(v*1.25,1.0),.62)*vec3(.9,.89,.88):min(u*vec3(1.12,1.22,1.18)+vec3(.03,.03,.01),vec3(1.0)),m);}
          float l=max(dot(u,vec3(.3,.59,.11)),.012);
          float s=smoothstep(.93,.76,a)*smoothstep(.18,.08,l),rim=max(0.0,a-textureOffset(image,vUv,ivec2(-2,-2)).a)*(1.0-s);
          u=min(u*min(pow(l,-.15),1.6)+rim*vec3(.2,.18,.12),vec3(1.0));
          a*=1.0-s*.36;c=vec4(mix(u,vec3(.12,.15,.26),s)*a,a);}}
        if(w!=0.0){float d=max(w,0.0);vec3 dust=vec3(dot(c.rgb,vec3(.33,.5,.17)))*vec3(1.1,1.02,.86);
          c.rgb=min(mix(c.rgb,dust,d*.3)*(1.0+w*.17)+c.a*d*vec3(.035,.03,.018),vec3(c.a));}
        color=c*vOpacity;}`, [['position', 2], ['uv', 3], ['opacity', 1], ['wear', 1]]);
    plain = programOf(VS('vec2'), `#version 300 es
      precision mediump float; in vec2 vUv; in float vOpacity; uniform sampler2D image; out vec4 color;
      void main(){color=texture(image,vUv)*vOpacity;}`, [['position', 2], ['uv', 2], ['opacity', 1]]);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    insertTexture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, insertTexture);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  if (enabled) try {
    gl = el.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) enabled = false;
    else {
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      stats.software = /swiftshader|llvmpipe|softpipe|lavapipe|software rasterizer/i.test(debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '');
      if (stats.software && !mobile && params.get('gl') !== '1') { enabled = false; gl.getExtension('WEBGL_lose_context')?.loseContext(); gl = null; }
      else setup();
    }
  } catch (error) { failed = true; stats.lastError = error.message; }
  const active = () => enabled && !paused && !!gl && !lost && !failed;
  function clearTextures() {
    if (arrayTexture && !lost) gl.deleteTexture(arrayTexture);
    arrayTexture = null; freeLayers = []; slots.clear(); layers.clear(); textures.forEach(e => { e.gone = true; }); textures.clear(); stats.bytes = 0; queued = 0;
  }
  el.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; stats.contextLosses++; clearTextures(); insertTexture = null; });
  el.addEventListener('webglcontextrestored', () => { lost = false; try { setup(); failed = false; } catch (error) { failed = true; stats.lastError = error.message; } });

  function sizeLayer(c, w, h, s) {
    const pw = Math.round(w * s), ph = Math.round(h * s);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    const cw = `${w}px`, ch = `${h}px`;
    if (c.style.width !== cw) c.style.width = cw;
    if (c.style.height !== ch) c.style.height = ch;
  }
  // A frame: the layers sized like the game canvas and cleared.
  function beginFrame(w, h, scale, now) {
    frame++; stats.frames++; uploaded = 0; width = w; height = h; dpr = scale;
    if (!active()) return false;
    sizeLayer(el, w, h, scale); sizeLayer(fx, w, h, scale);
    if (scratch.width !== el.width || scratch.height !== el.height) { scratch.width = el.width; scratch.height = el.height; }
    gl.viewport(0, 0, el.width, el.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (frame % 30 === 0) textures.forEach((entry, key) => { if (!entry.warm && now - entry.usedAt > 20000) drop(key, entry); });
    fxCtx.setTransform(1, 0, 0, 1, 0, 0); if (fxUsed) { fxCtx.clearRect(0, 0, fx.width, fx.height); fxUsed = false; } fxCtx.setTransform(scale, 0, 0, scale, 0, 0);
    scratchCtx.setTransform(scale, 0, 0, scale, 0, 0);
    return true;
  }
  function show(on) {
    const d = on ? 'block' : 'none';
    if (el.style.display !== d) el.style.display = d;
    if (!on && fxShown) { fxShown = false; fx.style.display = 'none'; }
  }
  function drop(key, entry) {
    const { slot } = entry, layer = layers.get(slot.layer), free = slots.get(layer.kind);
    textures.delete(key); entry.gone = true; stats.evictions++;
    if (--layer.used) { free.push(slot); return; }
    // The last picture of a layer: the whole layer is free again, for any size.
    slots.set(layer.kind, free.filter(s => s.layer !== slot.layer)); layers.delete(slot.layer); freeLayers.push(slot.layer); stats.bytes -= LAYER_BYTES;
  }
  // A place for a picture of w x h (with its border); null when none is free.
  function takeSlot(w, h) {
    const cw = CELLS.find(c => c >= w), ch = CELLS.find(c => c >= h), kind = cw * 1000 + ch;
    let free = slots.get(kind); if (!free) slots.set(kind, free = []);
    if (!free.length) {
      const layer = freeLayers.pop(); if (layer === undefined) return null;
      layers.set(layer, { kind, used: 0 }); stats.bytes += LAYER_BYTES;
      for (let y = 0; y + ch <= STORAGE; y += ch) for (let x = 0; x + cw <= STORAGE; x += cw) free.push({ layer, x, y });
    }
    const slot = free.pop(); layers.get(slot.layer).used++; return slot;
  }
  function allocateArray() {
    if (arrayTexture) return;
    arrayTexture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrayTexture);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, STORAGE, STORAGE, layerCount);
    freeLayers = Array.from({ length: layerCount }, (_, i) => layerCount - i - 1);
  }
  // What is to be drawn, in order. The pieces are written over every frame: a battle draws some thousands
  // of them, and new ones each time were a good part of what the browser had to clear away.
  const pending = [], pieces = [];
  const piece = () => ({ layer: 0, x: .5, y: .5, w: .5, h: .5, u0: .5, v0: .5, u1: .5, v1: .5, a: .5, wear: .5, heel: null, hl: .5, hr: .5, vl: .5, vr: .5 });
  const tileCanvas = document.createElement('canvas'), tileCtx = tileCanvas.getContext('2d');
  function textureOf(image, x, y, w, h) {
    let source = sourceIds.get(image); if (!source) sourceIds.set(image, source = { id: nextSourceId++, last: null });
    // Most pictures are one tile, drawn many times over: the tile of the last time is at hand, without a key.
    let entry = source.last;
    if (entry && !entry.gone && entry.tx === x && entry.ty === y && entry.tw === w && entry.th === h && entry.frame === frame) return entry;
    const key = `${source.id}:${x}:${y}:${w}:${h}`;
    entry = textures.get(key);
    if (entry) {
      // The longest unused stands first: once a frame is enough for that.
      if (entry.frame !== frame) { textures.delete(key); textures.set(key, entry); entry.usedAt = performance.now(); entry.frame = frame; }
      source.last = entry; return entry;
    }
    if (uploaded >= MAX_UPLOADS) return null;
    allocateArray();
    const tw = w + 2, th = h + 2; let slot = takeSlot(tw, th);
    if (!slot) for (const [oldKey, old] of textures) { if (old.frame === frame) continue; drop(oldKey, old); slot = takeSlot(tw, th); if (slot) break; }
    if (!slot) return null;
    // A pixel of the neighbouring source keeps tile seams out under linear filtering.
    tileCanvas.width = tw; tileCanvas.height = th;
    const px = Math.max(0, x - 1), py = Math.max(0, y - 1), pw = Math.min(image.width, x + w + 1) - px, ph = Math.min(image.height, y + h + 1) - py;
    tileCtx.drawImage(image, px, py, pw, ph, px - x + 1, py - y + 1, pw, ph);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrayTexture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, slot.x, slot.y, slot.layer, tw, th, 1, gl.RGBA, gl.UNSIGNED_BYTE, tileCanvas);
    entry = { slot, layer: slot.layer, x: slot.x, y: slot.y, frame, usedAt: performance.now(), tx: x, ty: y, tw: w, th: h, gone: false, warm: false }; textures.set(key, entry); source.last = entry;
    uploaded += Math.max(1 / 8, tw * th / (STORAGE * STORAGE)); stats.uploads++;
    return entry;
  }
  // Is this cut of a picture on the chip? With 'bring' it is put there if it is not, a few tiles a frame. For who can
  // draw the same thing from another sheet for a moment: an army that changes sheets all at once (at some zoom) would
  // ask for more than a frame can bring, and be drawn by hand.
  const A_FEW = 2;
  function ready(image, sx, sy, sw, sh, bring) {
    if (!active()) return true;
    const id = sourceIds.get(image)?.id, endX = Math.min(image.width, sx + sw), endY = Math.min(image.height, sy + sh);
    try {
      for (let y = Math.floor(sy / TILE) * TILE; y < endY; y += TILE) for (let x = Math.floor(sx / TILE) * TILE; x < endX; x += TILE) {
        const w = Math.min(TILE, image.width - x), h = Math.min(TILE, image.height - y);
        if (id && textures.has(`${id}:${x}:${y}:${w}:${h}`)) continue;
        if (!bring || uploaded >= A_FEW || !textureOf(image, x, y, w, h)) return false;
      }
    } catch (error) { failed = true; stats.lastError = error.message; return false; }
    return true;
  }
  // Put a whole sheet on the chip before it is drawn (while the battle loads), a tile at a
  // time: `next` says where to go on, and is done when it returns false. It leaves a third of
  // the room for what the field itself brings, and these pictures stay while there is room.
  function warm(image) {
    let x = 0, y = 0;
    return function next() {
      if (!active() || y >= image.height) return false;
      allocateArray();
      if (freeLayers.length < layerCount / 3) return false;
      uploaded = 0;
      try { const entry = textureOf(image, x, y, Math.min(TILE, image.width - x), Math.min(TILE, image.height - y)); if (!entry) return false; entry.warm = true; }
      catch (error) { failed = true; stats.lastError = error.message; return false; }
      x += TILE; if (x >= image.width) { x = 0; y += TILE; }
      return y < image.height;
    };
  }
  // Queue a drawImage (4 or 8 arguments after the image, css px) at this opacity.
  // False when it cannot (yet): the caller draws it by hand. 'before' runs just
  // before it is queued (what was drawn by hand until now goes first).
  // A picture that heels over: all that is drawn until lean(null) turns by 'angle' about a point.
  let heel = null;
  const lean = (x, y, angle) => { heel = x === null ? null : { x, y, a: Math.cos(angle), b: Math.sin(angle), c: -Math.sin(angle), d: Math.cos(angle) }; };
  // The same with a turn over the ground instead of the screen: (a, b) is where its x goes, (c, d) its y; until lean(null).
  const lay = (x, y, a, b, c, d) => { heel = { x, y, a, b, c, d }; };
  // A line across the screen (points from left to right) below which nothing shows, between its ends: a man in a
  // trench behind its near bank. Holds until cut(null). The picture is cut in upright strips along it.
  let edge = null;
  const cut = line => { edge = line && line.length > 1 ? line : null; };
  function strip(p, xa, xb, ya, yb) {
    const low = p.y + p.h; if (xb - xa < 1e-3 || ya <= p.y && yb <= p.y) return;
    // Where the line leaves the picture at its top or its foot, the strip is parted.
    for (const c of [p.y, low]) if ((ya - c) * (yb - c) < -1e-6) { const k = (c - ya) / (yb - ya), x = xa + (xb - xa) * k; strip(p, xa, x, ya, c); strip(p, x, xb, c, yb); return; }
    const q = pending[queued] || (pending[queued] = piece()); queued++;
    const u = x => p.u0 + (p.u1 - p.u0) * (x - p.x) / p.w, v = y => p.v0 + (p.v1 - p.v0) * (y - p.y) / p.h, l = Math.min(low, ya), r = Math.min(low, yb);
    q.layer = p.layer; q.x = xa; q.y = p.y; q.w = xb - xa; q.h = p.h; q.u0 = u(xa); q.u1 = u(xb); q.v0 = p.v0; q.v1 = p.v1; q.a = p.a; q.wear = p.wear; q.heel = p.heel;
    q.hl = l - p.y; q.hr = r - p.y; q.vl = v(l); q.vr = v(r);
  }
  function cutPiece(p) {
    const x0 = p.x, x1 = p.x + p.w, low = p.y + p.h, last = edge.length - 1;
    if (x0 < edge[0][0]) strip(p, x0, Math.min(x1, edge[0][0]), low, low);
    for (let i = 0; i < last; i++) {
      const a = edge[i], b = edge[i + 1]; if (b[0] <= x0 || a[0] >= x1 || b[0] - a[0] < 1e-6) continue;
      const xa = Math.max(x0, a[0]), xb = Math.min(x1, b[0]), k = (b[1] - a[1]) / (b[0] - a[0]);
      strip(p, xa, xb, a[1] + (xa - a[0]) * k, a[1] + (xb - a[0]) * k);
    }
    if (x1 > edge[last][0]) strip(p, Math.max(x0, edge[last][0]), x1, low, low);
  }
  function draw(image, args, alpha = 1, before = null, wear = 0) {
    if (!active()) return false;
    let sx = 0, sy = 0, sw = image.width, sh = image.height, dx, dy, dw, dh;
    if (args.length === 4) { dx = args[0]; dy = args[1]; dw = args[2]; dh = args[3]; }
    else if (args.length === 8) { sx = args[0]; sy = args[1]; sw = args[2]; sh = args[3]; dx = args[4]; dy = args[5]; dw = args[6]; dh = args[7]; }
    else return false;
    if (!Number.isFinite(sx + sy + sw + sh + dx + dy + dw + dh) || sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0 || sx < 0 || sy < 0 ||
      sx + sw > image.width + .01 || sy + sh > image.height + .01) return false;
    const out = heel ? 160 : 0, left = Math.max(dx, -out), top = Math.max(dy, -out), right = Math.min(dx + dw, width + out), bottom = Math.min(dy + dh, height + out);
    if (left >= right || top >= bottom) return true;
    sx += (left - dx) * sw / dw; sy += (top - dy) * sh / dh; sw *= (right - left) / dw; sh *= (bottom - top) / dh;
    dx = left; dy = top; dw = right - left; dh = bottom - top;
    const endX = Math.min(image.width, sx + sw), endY = Math.min(image.height, sy + sh); let n = 0;
    try {
      for (let ty = Math.floor(sy / TILE) * TILE; ty < endY; ty += TILE) for (let tx = Math.floor(sx / TILE) * TILE; tx < endX; tx += TILE) {
        const tw = Math.min(TILE, image.width - tx), th = Math.min(TILE, image.height - ty), entry = textureOf(image, tx, ty, tw, th);
        if (!entry) { stats.fallbacks++; return false; }
        const x0 = Math.max(sx, tx), y0 = Math.max(sy, ty), x1 = Math.min(endX, tx + tw), y1 = Math.min(endY, ty + th);
        const p = pieces[n] || (pieces[n] = piece()); n++;
        p.layer = entry.layer; p.x = dx + (x0 - sx) / sw * dw; p.y = dy + (y0 - sy) / sh * dh; p.w = (x1 - x0) / sw * dw; p.h = (y1 - y0) / sh * dh;
        p.u0 = (entry.x + x0 - tx + 1) / STORAGE; p.v0 = (entry.y + y0 - ty + 1) / STORAGE; p.u1 = (entry.x + x1 - tx + 1) / STORAGE; p.v1 = (entry.y + y1 - ty + 1) / STORAGE;
        p.a = alpha; p.wear = wear; p.heel = heel; p.hl = p.hr = p.h; p.vl = p.vr = p.v1;
      }
    } catch (error) { failed = true; stats.lastError = error.message; return false; }
    before?.();
    // Into the queue; the worn ones from there serve for the next picture.
    if (edge) { for (let i = 0; i < n; i++) cutPiece(pieces[i]); stats.sprites++; return true; }
    for (let i = 0; i < n; i++) { const worn = pending[queued] || piece(); pending[queued++] = pieces[i]; pieces[i] = worn; }
    stats.sprites++;
    return true;
  }
  function vertex(offset, x, y, u, v, p) {
    const h = p.heel; if (h) { const a = x - h.x, b = y - h.y; x = h.x + a * h.a + b * h.c; y = h.y + a * h.b + b * h.d; }
    vertices[offset] = x; vertices[offset + 1] = y; vertices[offset + 2] = u; vertices[offset + 3] = v; vertices[offset + 4] = p.layer; vertices[offset + 5] = p.a; vertices[offset + 6] = p.wear;
  }
  function flush() {
    if (!queued || !active()) { queued = 0; return; }
    try {
      gl.useProgram(sprite.p); gl.bindVertexArray(sprite.vao); gl.bindBuffer(gl.ARRAY_BUFFER, sprite.buffer);
      gl.uniform2f(sprite.resolution, width, height); gl.uniform1i(sprite.image, 0); gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, arrayTexture);
      let cursor = 0;
      while (cursor < queued) {
        let count = 0;
        while (cursor < queued && count < 2048) {
          const p = pending[cursor++], o = count * 42;
          vertex(o, p.x, p.y, p.u0, p.v0, p); vertex(o + 7, p.x + p.w, p.y, p.u1, p.v0, p); vertex(o + 14, p.x, p.y + p.hl, p.u0, p.vl, p);
          vertex(o + 21, p.x, p.y + p.hl, p.u0, p.vl, p); vertex(o + 28, p.x + p.w, p.y, p.u1, p.v0, p); vertex(o + 35, p.x + p.w, p.y + p.hr, p.u1, p.vr, p);
          count++;
        }
        gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, count * 42), gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, count * 6); stats.draws++;
      }
    } catch (error) { failed = true; stats.lastError = error.message; }
    queued = 0;
  }
  const quad = new Float32Array(30);
  // Lay in a region of a 2D canvas (device px, same size as this layer) where it is in the order.
  function insert(source, x0, y0, x1, y1) {
    if (!active()) return false;
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(source.width, Math.ceil(x1)); y1 = Math.min(source.height, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return true;
    flush();
    const w = x1 - x0, h = y1 - y0;
    try {
      gl.bindTexture(gl.TEXTURE_2D, insertTexture);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, source.width);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      const s = 1 / dpr, X0 = x0 * s, Y0 = y0 * s, X1 = x1 * s, Y1 = y1 * s;
      quad.set([X0, Y0, 0, 0, 1, X1, Y0, 1, 0, 1, X0, Y1, 0, 1, 1, X0, Y1, 0, 1, 1, X1, Y0, 1, 0, 1, X1, Y1, 1, 1, 1]);
      gl.useProgram(plain.p); gl.bindVertexArray(plain.vao); gl.bindBuffer(gl.ARRAY_BUFFER, plain.buffer);
      gl.uniform2f(plain.resolution, width, height); gl.uniform1i(plain.image, 0); gl.activeTexture(gl.TEXTURE0);
      gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, 6);
      stats.inserts++; stats.insertPixels += w * h; stats.draws++;
      return true;
    } catch (error) { failed = true; stats.lastError = error.message; return false; }
  }
  root.__ISO_GL_SCENE_V1__ = Object.freeze({ lean, lay, cut, ready,
    active, beginFrame, draw, warm, flush, insert, show, settleFx, scratch, scratchCtx, fx, fxCtx, layer: el,
    // Off and on again in a running game (comparisons, a fallback switch); only where it was enabled.
    setPaused(on) { paused = !!on; },
    stats: () => ({ ...stats, active: active(), enabled, mobile, textureCount: textures.size, budget })
  });
  root.NRTS?.events?.on?.('game:reset', clearTextures);
})(window);
