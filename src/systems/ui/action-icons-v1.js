'use strict';
// Drawn icons for the command bar, in one hand with the period HUD: soldiers by their
// headdress, works in brick and earth, orders as the staff drew them. They take the
// place of colour emoji, which look different on every phone. Presentation only.
(function installActionIconsV1(root) {
  if (root.__ACTION_ICONS_V1__ || new URLSearchParams(location.search).get('view') !== 'iso') return;
  const INK = '#1a120a', GILT = '#e2bd6a', SKIN = '#e6b98f', BLUE = '#3f61b5', RED = '#b03a2e', GREEN = '#4c6b3a', STEEL = '#b9c3cd', WOOD = '#9c6b3b', BRICK = '#a95a41', EARTH = '#8d6a42', GRASS = '#7d9a4c', WHITE = '#f4ecd9', BLACK = '#2b2320';
  const p = (d, fill = 'none', more = '') => `<path d="${d}" fill="${fill}" ${more}/>`, c = (x, y, r, fill = 'none', more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
  const line = (d, colour, w = 1.6) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 1.6}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
  // ---- men: coat, face, hat ----
  const HAT = {
    shako: p('M11 13L9.500 4h13L21 13z', BLACK) + p('M10 6.500h12', 'none', `stroke="${GILT}" stroke-width="1"`) + c(16, 3, 1.700, RED) + p('M14.500 8h3v3h-3z', GILT, 'stroke-width=".6"'),
    plume: p('M11 13L9.500 5h13L21 13z', BLACK) + p('M14.500 5c-1.500-3 .5-4.500 1.500-4.800 1 .3 3 1.800 1.500 4.800z', '#c9b53c') + p('M14.500 8h3v3h-3z', GILT, 'stroke-width=".6"'),
    bearskin: p('M9.500 14C7 6 10 1.500 16 1.500S25 6 22.500 14z', '#33241a') + p('M21 12c4-3 3.500-8 1.500-10-1.500 2-2.500 4-1.500 10z', RED),
    guard: p('M9.500 14C7 6 10 1.500 16 1.500S25 6 22.500 14z', '#33241a') + p('M13 13V8.500c2-1.500 4-1.500 6 0V13z', GILT) + p('M21.500 12c4-3 3.500-8 1.500-10-1.500 2-2.500 4-1.500 10z', RED),
    helmet: p('M10.500 14c-.5-5 1.500-8.500 5.500-8.500s6 3.500 5.500 8.500z', STEEL) + p('M10 12h12v2H10z', BLACK) + p('M11 7c1-4 7-6 11-2.500 2 2 1.500 6 3 9-3.500-1-4-4-5-6.500C18 4.500 14 5 11 7z', BLACK),
    czapka: p('M11 13l1.200-6h7.600L21 13z', RED) + p('M9 2.500h14L20 7.500h-8z', RED) + p('M10.500 11h11', 'none', `stroke="${GILT}"`),
    colpack: p('M10 14L9 5c3-2.500 11-2.500 14 0l-1 9z', '#3b281b') + p('M22 5l4 7-3 1z', RED),
    bicorne: p('M4 12C7 3 25 3 28 12c-7-3.500-17-3.500-24 0z', BLACK) + c(16, 7, 1.800, RED) + p('M7.500 9.500C11 6 21 6 24.500 9.500', 'none', `stroke="${GILT}" stroke-width="1"`),
    straw: p('M4 13c5-2.500 19-2.500 24 0-5 2.500-19 2.500-24 0z', '#d9b25a') + p('M11 12c0-8 10-8 10 0z', '#e7c878')
  };
  const man = (hat, coat = BLUE, extra = '', belts = true) => p('M4.500 31c0-6 4.500-9 11.500-9s11.500 3 11.500 9z', coat) + (belts ? line('M10.500 23.500L20 31M21.500 23.500L12 31', WHITE, 1.5) : '') + c(16, 16.500, 4.800, SKIN) + HAT[hat] + extra;
  const epaulettes = p('M4.500 27c0-2.500 2-4 4.500-4v3zM27.500 27c0-2.500-2-4-4.500-4v3z', GILT);
  const horse = (coat, extra = '') => p('M6 31c-.5-9 2-13.500 7-16.500L11.500 9l4.500 3.200c6.500.8 9.500 4.800 11.500 12.300l-4.500 3-5-4c-.5 3 0 5 1 7.500z', coat) + p('M13 14.500C8 17 6.500 23 6 30L3.500 27c0-8 2.500-12 8-15z', BLACK) + c(18.500, 17, .9, INK) + line('M22.500 20l3 7M16 19.500l8 3', GILT, 1) + extra;
  // ---- guns ----
  const wheel = (x, y, r) => c(x, y, r, 'none', `stroke="${INK}" stroke-width="3.600"`) + c(x, y, r, 'none', `stroke="${WOOD}" stroke-width="2"`) + p([0, 1, 2, 3].map(i => { const a = i * Math.PI / 4, q = r - 1; return `M${(x - Math.cos(a) * q).toFixed(1)} ${(y - Math.sin(a) * q).toFixed(1)}L${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join(''), 'none', `stroke="${WOOD}" stroke-width="1.200"`) + c(x, y, 1.600, GILT);
  const gun = (barrel, extra = '') => line('M13 21L2.500 28.500', WOOD, 2.4) + p(barrel, '#c99a45') + wheel(14, 21.500, 7) + extra;
  const LONG = 'M6 13.500l22-6.500 1.300 4.400L7.500 18.500c-2.500.5-3.500-4-1.500-5z';
  // ---- works ----
  const bricks = (y0, y1, fill = BRICK, x0 = 3, x1 = 29) => { let s = p(`M${x0} ${y0}h${x1 - x0}V${y1}H${x0}z`, fill), l = ''; for (let y = y0 + 4, k = 0; y < y1; y += 4, k++) l += `M${x0} ${y}H${x1}`; for (let y = y0, k = 0; y < y1; y += 4, k++) for (let x = x0 + (k % 2 ? 3 : 6.5); x < x1; x += 6.5) l += `M${x} ${y}v${Math.min(4, y1 - y)}`; return s + p(l, 'none', 'stroke-width=".9" opacity=".65"'); };
  const flag = (x, y, fill = BLUE) => line(`M${x} ${y}v-11`, WOOD, 1.4) + p(`M${x} ${y - 11}c3-1.500 5 1.500 8 0v6c-3 1.500-5-1.500-8 0z`, fill);
  const roofed = (roof, wall = '#d8c39a', extra = '') => p('M6 15h20v14H6z', wall) + p('M3 16L16 5l13 11z', roof) + p('M13.500 21h5v8h-5z', '#5b3a22') + extra;
  const hammer = line('M8 27L20 13', WOOD, 2.6) + p('M14.500 7l5-3.500 8.500 9-4 4.500z', STEEL), shovel = line('M24 6L13 18', WOOD, 2.4) + line('M21.500 4.500l4.500 4', WOOD, 1.8) + p('M14.500 15.500l3 3c0 5-4 9.500-10 9.500 0-6 2.500-11 7-12.500z', STEEL);
  const axe = line('M8 28L21 8', WOOD, 2.6) + p('M17 6c4-4 9-3 11-1-1 4-3.500 7.500-7.500 8.500-.5-3-1.500-5-3.500-7.500z', STEEL), pick = line('M9 28L18 9', WOOD, 2.6) + p('M7 10c5-7 15-7 21 1-6-3-13-4-21-1z', STEEL), sickle = line('M9 28l4-7', WOOD, 3) + p('M12.500 21C27 22 28 9 17 4c17 1 18 22-4 21z', STEEL);
  const dots = list => list.map(([x, y]) => `<rect x="${x - 1.9}" y="${y - 1.9}" width="3.800" height="3.800" rx=".5" fill="#b9ccff" stroke-width=".5"/>`).join('');
  const grid = (nx, ny, sx, sy) => Array.from({ length: nx * ny }, (_, i) => [16 + (i % nx - (nx - 1) / 2) * sx, 16 + (Math.floor(i / nx) - (ny - 1) / 2) * sy]);
  const plus = c(25, 25, 5.600, '#7a5a1c') + line('M25 22v6M22 25h6', WHITE, 1.6), colours = line('M8 30V3', WOOD, 2) + p('M9 4c6-3 10 3 18 0v14c-8 3-12-3-18 0z', WHITE) + p('M9 4c2-1 4-1 6-.500v13.800c-2-.3-4-.3-6 .7z', BLUE) + p('M21 5.200c2-.2 4-.4 6-1.200v14c-2 .8-4 1.200-6 1.100z', RED);
  const sabre = line('M5 26C14 24 23 16 27 5', STEEL, 2) + line('M3.500 22.500l5 6', GILT, 2), bayonets = line('M5 28L25 5', STEEL, 1.8) + line('M27 28L7 5', STEEL, 1.8) + line('M4 29l6-7M28 29l-6-7', WOOD, 2.6), tent = p('M2.500 28L16 6l13.500 22z', WHITE) + p('M16 6l-4 22h8z', '#6d5437') + flag(16, 11, RED), barrel = p('M9 9c4-2 10-2 14 0 2 6 2 12 0 18-4 2-10 2-14 0-2-6-2-12 0-18z', WOOD) + line('M8 13.500h16M8 22.500h16', STEEL, 1.2);
  const star = 'M16 2l4 6.500 8-1-2 7.500 4 6-7.500 1.500L20 30l-4-5.500L12 30l-2.500-7.500L2 21l4-6-2-7.500 8 1z';
  const ICONS = {
    'train-infantry': man('shako'), 'train-missing': man('shako', BLUE, plus), 'train-grenadier': man('bearskin', BLUE, p('M4.500 27c0-2.500 2-4 4.500-4v3zM27.500 27c0-2.500-2-4-4.500-4v3z', RED)), 'train-voltigeur': man('plume', BLUE, p('M4.500 27c0-2.500 2-4 4.500-4v3zM27.500 27c0-2.500-2-4-4.500-4v3z', '#c9b53c')),
    'train-guard': man('guard', BLUE, epaulettes), 'train-sapper': man('bearskin', BLUE, p('M11.500 18c0 6 9 6 9 0-2 1.500-7 1.500-9 0z', '#5b3a22') + line('M27.500 30V15', WOOD, 1.8) + p('M24 12c2-1.500 5-1.500 6.500-.5v6.500c-2 .5-4.500 0-6.500-1z', STEEL)), 'train-rifle': man('plume', GREEN, '', false),
    'train-officer': man('bicorne', BLUE, epaulettes, false), 'assign-officer': man('bicorne', BLUE, epaulettes + plus, false), 'train-drummer': p('M6 11c0-5 20-5 20 0v13c0 5-20 5-20 0z', BLUE) + p('M6 11c0 5 20 5 20 0S6 6 6 11z', WHITE) + line('M7 14l4.500 13 4.500-11 4.500 11L25 14', WHITE, 1) + line('M3 3l11 7M29 3l-11 7', WOOD, 1.8), 'train-worker': man('straw', '#a98d5a', line('M27.500 31V9M24.500 9v4c0 2 6 2 6 0V9', WOOD, 1.4), false),
    'train-cavalry': horse('#8a5a33'), 'train-cavalry-missing': horse('#8a5a33', plus), 'train-cuirassier': man('helmet', STEEL, line('M16 23v8', '#7f8a95', 1), false), 'train-lancer': man('czapka', BLUE, line('M28 31V2', WOOD, 1.4) + p('M27.500 3l-7 2 7 3z', RED), false), 'train-hussar': man('colpack', GREEN, line('M11 25h10M11 28h10', GILT, 1.1), false), 'train-greys': man('bearskin', RED),
    'train-mounted': man('bicorne', BLUE, epaulettes + c(25, 25, 6, '#7a5a1c') + '<g transform="translate(20.200 20.200) scale(.3)" stroke-width="2.500">' + p('M7 5c-6 9-4 19 4 25l3.500-3.500C9 21 8.500 14 11.500 8c2.500-2 6.500-2 9 0 3 6 2.500 13-3 18.500L21 30c8-6 10-16 4-25-4-5-14-5-18 0z', STEEL) + '</g>', false),
    'train-artillery': gun(LONG), 'train-heavy12': gun('M5 12l24-7.500 1.800 6L7.500 19.500c-3.500.5-5-6-2.500-7.500z', c(27, 26, 3.400, '#3a3a40')), 'train-howitzer': gun('M9 18L20 4l6.500 4.800L15.500 22c-3 1.500-8-1.500-6.500-4z', p('M27 2l1 2.200 2.300.3-1.700 1.600.4 2.400L27 7.300', '#e58a2c')), 'train-horseart': gun(LONG, p('M20 31c0-4 1-6 3-7l-.500-2.500 2.200 1.500c2.500.3 4 2 5 5l-2 1.500-2.500-1.500V31z', '#8a5a33')), 'artillery-mode': gun(LONG, c(22, 27.500, 1.500, '#3a3a40') + c(26, 25, 1.500, '#3a3a40') + c(27.500, 29, 1.500, '#3a3a40')),
    'create-battery': gun(LONG, plus), 'crew-gun': gun(LONG, plus), 'create-cavalry-regiment': horse('#8a5a33', p('M20 3c3-1.500 5 1.500 9 0v7c-4 1.500-6-1.500-9 0z', BLUE)), 'charge': horse('#8a5a33', line('M12 7C18 8 25 5 30 1', STEEL, 1.8)),
    'quick-regiment': colours, 'quick-regiment-barracks': colours, 'create-regiment': colours, 'reinforce-regiment': colours + plus, 'add-nearest-regiment': colours + plus, 'auto-regiment': line('M26 12C23 4 11 3 7 11M6 20c3 8 15 9 19 1', GILT, 2.6) + p('M3 12l9 1-5-8zM29 20l-9-1 5 8z', GILT),
    'select-nearby-infantry': p('M3 9V3h6M23 3h6v6M29 23v6h-6M9 29H3v-6', 'none', `stroke="${GILT}" stroke-width="2"`) + dots(grid(3, 2, 7, 8)), 'toggle-regiment-tap-selection': dots(grid(4, 2, 6, 6).map(([x, y]) => [x, y - 6])) + p('M14 31l-5-7 2-2 3 2.500V15c0-3 4-3 4 0v5l7 2v4l-2 5z', SKIN),
    'line': dots(grid(6, 2, 5, 6)), 'column': dots(grid(2, 5, 6, 5.5)), 'square': dots([[7, 7], [13, 7], [19, 7], [25, 7], [7, 25], [13, 25], [19, 25], [25, 25], [7, 13], [7, 19], [25, 13], [25, 19]]), 'skirmish': dots([[5, 9], [13, 5], [21, 10], [28, 6], [9, 18], [18, 20], [26, 17], [5, 27], [15, 28], [24, 27]]),
    'rotate-left': line('M25 25C30 11 15 3 8 12', GILT, 2.6) + p('M3 9l3.500 10 7-6.500z', GILT) + dots([[10, 26], [16, 26], [22, 26]]), 'rotate-right': line('M7 25C2 11 17 3 24 12', GILT, 2.6) + p('M29 9l-3.500 10-7-6.500z', GILT) + dots([[10, 26], [16, 26], [22, 26]]),
    'set-rally': p('M16 31c-6-1-9-2-9-3.500S11 25 16 25s9 1 9 2.500S22 30 16 31z', GRASS) + line('M14 28V3', WOOD, 1.8) + p('M14.500 4l13 5-13 5.500z', RED), 'quick-cavalry-stable': horse('#8a5a33', p('M20 3c3-1.500 5 1.500 9 0v7c-4 1.500-6-1.500-9 0z', BLUE)),
    'halt': p('M11 31c-5-5-6-9-7-13l3-.5 3 4V7c0-2.500 3.200-2.500 3.200 0v8-10.500c0-2.600 3.400-2.600 3.400 0V15 6c0-2.500 3.200-2.500 3.200 0v10-6.500c0-2.300 3-2.300 3 0V21c0 5-1 7-3 10z', SKIN), 'bayonet': bayonets, 'defend-stance': bricks(18, 28, EARTH) + line('M8 18L16 4M15 18l8-14M22 18l7-12', STEEL, 1.6), 'trench-upgrade': p('M2 28V19l7-4 14 0 7 4v9z', EARTH) + line('M9 15v13M16 15v13M23 15v13', WOOD, 1.8) + p('M16 1l5 7h-3v5h-4V8h-3z', GILT),
    'build-house': roofed('#b45a3c'), 'build-farm': roofed('#c39b52', '#d8c39a', line('M27 31V20M23.500 31V21', '#e0b850', 1.6)), 'build-barracks': p('M3 13h26v16H3z', '#d8c39a') + p('M2 13l3-6h22l3 6z', '#5c6a78') + p('M13.500 19h5v10h-5zM6 17h4v5H6zM22 17h4v5h-4z', '#4b3524') + flag(16, 11), 'build-tower': p('M9 12h14l1.500 18h-17z', '#c5b48e') + p('M7 5h4v3h3V5h4v3h3V5h4v8H7z', '#a99670') + p('M14.500 17h3v6h-3z', INK),
    'tower-upgrade': p('M9 14h14l1.500 16h-17z', '#c5b48e') + p('M7 9h4v2.500h3V9h4v2.500h3V9h4v6H7z', '#a99670') + p('M16 0l5 6h-3v4h-4V6h-3z', GILT), 'build-hospital': p('M2.500 28L16 6l13.500 22z', WHITE) + p('M14 13.500h4v4h4v4h-4v4h-4v-4h-4v-4h4z', RED), 'build-stable': p('M7 5c-6 9-4 19 4 25l3.500-3.500C9 21 8.500 14 11.500 8zM25 5c6 9 4 19-4 25l-3.500-3.500C23 21 23.500 14 20.500 8z', STEEL) + p('M7 5c4-5 14-5 18 0l-4.500 3c-2.500-2-6.500-2-9 0z', STEEL) + [[7.5, 11], [8, 18], [24.5, 11], [24, 18], [16, 3.8]].map(([x, y]) => c(x, y, .9, INK)).join(''),
    'build-foundry': gun(LONG, p('M23 31c-4-2-3-6 0-9 0 2 1 2 2 0 3 3 4 7 0 9z', '#e58a2c')), 'build-mine': pick + c(24, 25, 4, '#69737f') + c(18, 28, 2.600, '#8f9aa8'), 'mine-assign': pick, 'build-lumbercamp': axe + p('M20 22h9v7h-9z', WOOD) + c(20.500, 25.500, 3.400, '#e3bd84'), 'lumber-assign': axe, 'farm-assign': sickle, 'resume-construction': hammer, 'fieldwork-repair': hammer + bricks(24, 31, BRICK, 17, 30),
    'build-fieldwall': bricks(10, 28), 'build-fieldgate': bricks(8, 28) + p('M10 28V17c0-7 12-7 12 0v11z', '#5b3a22') + line('M16 12v16', INK, .2), 'build-fieldwalk': bricks(14, 28, BRICK, 16, 29) + p('M3 18h15v4H3z', WOOD) + line('M5 22v7M14 22v7', WOOD, 1.8) + c(9.500, 8, 2.500, SKIN) + p('M6 18c0-7 7-7 7 0z', BLUE), 'build-forttower': bricks(12, 30, '#b7a67f', 8, 24) + p('M6 6h4v3h4V6h4v3h4V6h4v7H6z', '#a99670'),
    'build-palisade': [4, 10, 16, 22].map(x => p(`M${x} 28V9l3-5 3 5v19z`, WOOD)).join('') + line('M3 20h26', '#6d4a28', 1.8), 'build-fieldditch': shovel, 'build-fieldabatis': line('M3 27L27 12M12 21L9 9M17 18l0-13M22 15l5-10M8 24l-5-8', WOOD, 2) + p('M6 9l3-6 3 6zM14 6l3-5 3 5z', GRASS), 'build-fieldcheval': line('M3 18h26', WOOD, 3) + line('M6 27L12 8M12 27L6 8M14 27l6-19M20 27L14 8M22 27l6-19M28 27L22 8', STEEL, 1.3),
    'build-fieldmagazine': barrel + p('M16 1c3 3 4 6 1 8-4 0-4.500-3-3-5 .5 1 1 1 2-3z', '#e58a2c'), 'build-fieldpost': tent, 'build-bastion': p('M3 29V17L16 3l13 14v12h-7V20l-6-6-6 6v9z', BRICK) + p('M7 27v-8l9-10 9 10v8', 'none', `stroke="${GRASS}" stroke-width="1.600"`), 'build-fortress': p(star, BRICK) + p('M16 7.500l2.700 4 5-.5-1 4.500 2.300 3.500-4.500 1-2 4.500-2.500-3.500-2.500 3.500-2-4.500-4.500-1L9.300 15.500 8.300 11l5 .5z', GRASS) + p('M13.500 14h5v5h-5z', '#5c6a78'),
    'fort-strengthen': bricks(15, 30) + p('M16 0l6 7h-3.500v6h-5V7H10z', GILT), 'build-fieldbattery': bricks(18, 29) + p('M11 18l2 6h6l2-6z', INK) + p('M11 12l15-7 2 4-15 8c-3 1-4.500-4-2-5z', '#c99a45')
  };
  const svg = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" stroke="${INK}" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
  const url = body => `url("data:image/svg+xml,${encodeURIComponent(svg(body))}")`;
  const BAR = '.actions.menu-v1 button';
  const css = [`${BAR}::before{content:"";display:block;width:26px;height:26px;margin:-1px 0 0;background:center/contain no-repeat;filter:drop-shadow(0 1px 1px #0009)}`];
  for (const [key, body] of Object.entries(ICONS)) {
    const at = ['line', 'column', 'square'].includes(key) ? `[data-formation="${key}"]` : `[data-action="${key}"]`;
    css.push(`${BAR}${at}::before{content:"";background-image:${url(body)}}`);
  }
  const style = document.createElement('style'); style.id = 'action-icons'; style.textContent = css.join('\n');
  // After the bar's own sheet, whichever of the two is laid first.
  // The canvas writes these symbols too: have the font at hand.
  document.fonts?.load?.('12px "NRTS Icons"', '\u{1F941}\u2694\u{1F3F3}').catch(() => {});
  const put = () => document.head.appendChild(style); put(); addEventListener('load', put, { once: true });
  root.__ACTION_ICONS_V1__ = Object.freeze({ version: '1.0', keys: Object.keys(ICONS), svg: key => ICONS[key] ? svg(ICONS[key]) : null });
})(window);
