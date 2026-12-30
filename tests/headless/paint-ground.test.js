'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..', '..', 'graphics-lab', 'assets', 'iso');
test('every map picture had its finishing brush (scripts/paint-ground.py)', () => {
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'ground-paint.json'), 'utf8'));
  const maps = ['game/ground.jpg', ...fs.readdirSync(path.join(ROOT, 'maps')).map(m => `maps/${m}/ground.jpg`)];
  for (const f of maps) assert.equal(book[f], crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 12), f);
});
