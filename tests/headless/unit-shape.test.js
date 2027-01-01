'use strict';
// Men and regiments keep one shape (blankUnit in core.js, blankRegiment in regiments.js): that halves the
// time a large battle takes to compute. These are the two ways it was lost before.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '../../src');
const files = fs.readdirSync(SRC, { recursive: true }).filter(f => /\.m?js$/.test(f));

test('no field is ever deleted from a man or a regiment', () => {
  const found = files.flatMap(f => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n')
    .flatMap((line, i) => /\bdelete (u|unit|man|reg|r|regiment)[.[]/.test(line.replace(/\/\/.*$/, '')) ? [`${f}:${i + 1}`] : []));
  assert.deepEqual(found, [], 'empty it with "= undefined"');
});

test('all fields are there from the start, each once, and fewer than 128', () => {
  for (const [file, name, some] of [['core.js', 'blankUnit', ['x', 'troop', 'volleyFireAt']], ['regiments.js', 'blankRegiment', ['memberIds', 'marchV063']]]) {
    const body = new RegExp(`function ${name}\\(\\) \\{([\\s\\S]*?)\\n  \\}`).exec(fs.readFileSync(path.join(SRC, file), 'utf8'))[1];
    const names = [...body.matchAll(/(\w+):/g)].map(m => m[1]), blank = new Function(body)();
    assert.equal(new Set(names).size, names.length); assert.deepEqual(Object.keys(blank), names);
    assert.ok(names.length < 124, `${name}: ${names.length} fields`); for (const k of some) assert.ok(k in blank);
  }
});
