'use strict';
// Writes src/menu/warm-list.json: the pictures and data files a battle in
// lichte modus fetches before its first frames (recorded from a real start on a
// phone-sized page). The start menu fetches these in the background while the
// player chooses, so the battle then starts from the browser's cache.
// Scripts and stylesheets that play.html names are not listed: the menu reads
// them from play.html itself (in a deployment those are the bundles). Scripts
// the battle adds later on its own are listed.
//
//   python3 -m http.server 4173 --bind 127.0.0.1 &
//   node scripts/make-warm-list.js [http://127.0.0.1:4173]
//
// tests/start-warmup.spec.js fails when the list no longer matches a start.

const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');

const OUT = path.join(__dirname, '..', 'src', 'menu', 'warm-list.json');
const SKIP = new Set(['document', 'stylesheet']);

// The files a light start asks for until its sheets are in, plus a moment for
// the ones it wants right after (workers, the first troop types on the field).
async function recordStart(page, base, playHtml = fs.readFileSync(path.join(__dirname, '..', 'play.html'), 'utf8')) {
  const seen = [];
  page.on('request', request => {
    if (SKIP.has(request.resourceType())) return;
    const url = new URL(request.url());
    if (url.origin !== new URL(base).origin) return;
    const file = url.pathname.replace(/^\//, '') + url.search;
    if (request.resourceType() === 'script' && playHtml.includes(`"${file}"`)) return;
    if (!seen.includes(file)) seen.push(file);
  });
  await page.goto(new URL('play.html?view=iso&mode=singleplayer&licht=1', base).href);
  await page.waitForFunction(() => window.__ISO_ASSETS_READY__ === true, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  return seen;
}

async function main(base = 'http://127.0.0.1:4173/') {
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  try {
    const page = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
    const files = await recordStart(page, base);
    fs.writeFileSync(OUT, JSON.stringify({ files }, null, 1) + '\n');
    console.log(`${files.length} files -> ${path.relative(process.cwd(), OUT)}`);
  } finally { await browser.close(); }
}

if (require.main === module) main(process.argv[2]).catch(error => { console.error(error); process.exit(1); });
module.exports = { recordStart };
