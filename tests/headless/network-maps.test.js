'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {MAPS}=require('../../src/network/match-rooms.js');
test('the rooms accept exactly the maps that are marked for online play',()=>{
  const root={location:{search:''}};root.window=root;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../../src/maps/battle-maps.js'),'utf8'),Object.assign(root,{URLSearchParams}));
  assert.deepEqual([...root.__BATTLE_MAPS__].filter(m=>m.online).map(m=>m.id),MAPS);
});
