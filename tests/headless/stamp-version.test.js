'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {stampVersion}=require('../../scripts/stamp-version');
const SHA='0123456789abcdef0123456789abcdef01234567';

function site(info){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'stamp-version-'));
 fs.mkdirSync(path.join(dir,'src/foundation'),{recursive:true});
 fs.writeFileSync(path.join(dir,'src/foundation/deployment-info.js'),info);
 return dir;
}

test('a build writes version.json and gives an unstamped page its commit',()=>{
 const dir=site("'use strict';\n// note\nwindow.RTS_DEPLOYMENT_INFO = null;\n");
 const v=stampVersion(dir,SHA.toUpperCase(),'2026-12-08T10:00:00.000Z');
 assert.deepEqual(v,{commit:SHA,builtAt:'2026-12-08T10:00:00.000Z'});
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'version.json'),'utf8')),v);
 const window={};new Function('window',fs.readFileSync(path.join(dir,'src/foundation/deployment-info.js'),'utf8'))(window);
 assert.equal(window.RTS_DEPLOYMENT_INFO.commit,SHA);
});

test('a page GitHub Pages stamped fully keeps its deployment info',()=>{
 const full="'use strict';\nwindow.RTS_DEPLOYMENT_INFO = Object.freeze({\"commit\":\""+SHA+"\",\"runNumber\":7});\n";
 const dir=site(full);
 stampVersion(dir,SHA);
 assert.equal(fs.readFileSync(path.join(dir,'src/foundation/deployment-info.js'),'utf8'),full);
});

test('no stamp without a real commit',()=>{
 assert.throws(()=>stampVersion(site('window.RTS_DEPLOYMENT_INFO = null;'),'abc'),/40-character/);
});

test('the repository itself stays unstamped',()=>{
 const repo=path.resolve(__dirname,'../..');
 assert.match(fs.readFileSync(path.join(repo,'src/foundation/deployment-info.js'),'utf8'),/RTS_DEPLOYMENT_INFO = null;/);
 assert.equal(fs.existsSync(path.join(repo,'version.json')),false);
});
