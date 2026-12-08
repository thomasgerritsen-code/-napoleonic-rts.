'use strict';
// Every published copy of the game (Vercel, GitHub Pages, the Windows
// program) carries version.json with the commit it was built from, and knows
// that commit itself (src/foundation/deployment-info.js). The page compares
// the two now and then (src/foundation/update-check.js) to see a newer build.
// Only build output is written; the repository keeps deployment-info null.

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

function currentCommit(root) {
  const env = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA;
  if (env) return env;
  try { return execSync('git rev-parse HEAD', { cwd: root, encoding: 'utf8' }).trim(); } catch { return null; }
}

function stampVersion(root, commit = currentCommit(root), builtAt = new Date().toISOString()) {
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) throw new Error('Version stamp requires the 40-character Git commit SHA');
  const version = { commit: commit.toLowerCase(), builtAt };
  fs.writeFileSync(path.join(root, 'version.json'), `${JSON.stringify(version)}\n`);
  // GitHub Pages stamps deployment-info fully (scripts/stamp-deployment.js);
  // other builds only need the commit.
  const info = path.join(root, 'src/foundation/deployment-info.js');
  if (fs.existsSync(info) && /RTS_DEPLOYMENT_INFO = null;/.test(fs.readFileSync(info, 'utf8')))
    fs.writeFileSync(info, `'use strict';\nwindow.RTS_DEPLOYMENT_INFO = Object.freeze(${JSON.stringify({ commit: version.commit, deployedAt: builtAt })});\n`);
  return version;
}

if (require.main === module) {
  const at = process.argv.indexOf('--root');
  const root = path.resolve(at > 0 ? process.argv[at + 1] : path.join(__dirname, '..'));
  const v = stampVersion(root, currentCommit(path.join(__dirname, '..')));
  console.log(`version.json: ${v.commit.slice(0, 7)}`);
}

module.exports = { stampVersion, currentCommit };
