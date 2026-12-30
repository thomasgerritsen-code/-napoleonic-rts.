'use strict';
// 'peer:' - the player who hosts runs the match in his own browser and the friend has a direct line to it
// (peer-match.js): free, no server. The dedicated server (server/index.js) serves this path with its own address.
window.NRTS_MULTIPLAYER_URL = window.NRTS_MULTIPLAYER_URL || 'peer:';
