'use strict';
// Every rendered picture of the iso view has the softer light (scripts/relight-iso.py).
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
test('pictures rendered anew go through scripts/relight-iso.py', () => {
  const root = path.join(__dirname, '../../graphics-lab/assets/iso'), book = JSON.parse(fs.readFileSync(path.join(root, 'relit.json'), 'utf8'));
  const dirs = ['props', 'village', 'village/light', 'shrubs', 'trades', 'fieldworks', 'fortress', 'ships', 'wild', 'field'];
  const stale = dirs.flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.webp')).map(f => `${d}/${f}`))
    .filter(f => book[f] !== crypto.createHash('sha1').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 12));
  assert.deepStrictEqual(stale, []);
});
