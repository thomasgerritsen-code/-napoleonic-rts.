'use strict';
// Behaviour-neutral facades over the final v0.7.1 globals. New code should depend on
// these subsystem names; the implementations can then be replaced one domain at a time.
(function installLegacyFacades(global) {
  const nrts = global.NRTS;
  if (!nrts) throw new Error('NRTS foundation runtime must load before legacy facades.');

  function invoke(name, ...args) {
    const fn = global[name];
    if (typeof fn !== 'function') throw new Error(`Legacy implementation unavailable: ${name}`);
    return fn(...args);
  }

  function register(name, api, responsibility) {
    if (nrts.subsystems.has(name)) return nrts.subsystems.get(name);
    return nrts.subsystems.register(name, Object.freeze(api), {
      phase: 'legacy-bridge',
      legacyBridge: true,
      responsibility
    });
  }

  register('movement', {
    moveUnit: (...args) => invoke('moveToward', ...args),
    orderBattalion: (...args) => invoke('orderGroupPathV06', ...args),
    terrainSpeed: (...args) => invoke('canonicalTerrainSpeedV071', ...args),
    desiredBattalionSpeed: (...args) => invoke('desiredGroupSpeedV064', ...args)
  }, 'authoritative movement bridge for loose units and battalion anchors');

  register('formation', {
    arrangeBattalion: (...args) => invoke('arrangeRegiment', ...args),
    applySelected: (...args) => invoke('applyFormationNow', ...args),
    createBattalion: (...args) => invoke('createRegiment', ...args),
    members: (...args) => invoke('regimentMembers', ...args)
  }, 'formation geometry, membership and selected-formation commands');

  register('navigation', {
    roadAt: (...args) => invoke('roadNetworkAtV066', ...args),
    crossingAt: (...args) => invoke('crossingAtV067', ...args),
    orderBattalionPath: (...args) => invoke('orderGroupPathV06', ...args)
  }, 'route, road and crossing classification bridge');

  register('ai-production', {
    develop: (...args) => invoke('aiDevelop', ...args),
    build: (...args) => invoke('aiBuild', ...args),
    queue: (...args) => invoke('aiQueue', ...args),
    formBattalion: (...args) => invoke('aiTryFormRegiment', ...args)
  }, 'British economy, production and army replenishment bridge');

  register('ai-tactics', {
    issueMilitaryOrder: (...args) => invoke('aiMilitaryOrder', ...args)
  }, 'British tactical order bridge, independent from production');

  register('combat', {
    applyDamage: (...args) => invoke('applyDamage', ...args),
    fire: (...args) => invoke('fire', ...args),
    routeUnit: (...args) => invoke('routeUnit', ...args)
  }, 'damage, firing, morale consequence and routing bridge');

  register('simulation', {
    step: (...args) => global.RTS_SIM?.step(...args),
    snapshot: (...args) => global.RTS_SIM?.snapshot(...args),
    audit: (...args) => global.RTS_SIM?.audit(...args),
    metrics: (...args) => global.RTS_SIM?.getMetrics(...args),
    reset: (...args) => invoke('resetGame', ...args)
  }, 'stable simulation and deterministic test facade');

  nrts.events.emit('legacy-facades:ready', {
    subsystems: ['movement', 'formation', 'navigation', 'ai-production', 'ai-tactics', 'combat', 'simulation']
  });
})(window);
const fogScoutingScript=document.createElement('script');fogScoutingScript.src='src/systems/visibility/fog-scouting.js?build=fs2';fogScoutingScript.async=false;document.body.appendChild(fogScoutingScript);
const moraleCommandScript=document.createElement('script');moraleCommandScript.src='src/systems/morale/command-morale.js?build=winter1';moraleCommandScript.async=false;document.body.appendChild(moraleCommandScript);
const tacticalTerrainScript=document.createElement('script');tacticalTerrainScript.src='src/systems/terrain/tactical-terrain.js?build=winter1';tacticalTerrainScript.async=false;document.body.appendChild(tacticalTerrainScript);
const staminaDisciplineScript=document.createElement('script');staminaDisciplineScript.src='src/systems/movement/stamina-discipline.js?build=sd1';staminaDisciplineScript.async=false;document.body.appendChild(staminaDisciplineScript);
const cavArtScript=document.createElement('script');cavArtScript.src='src/systems/combat/cavalry-artillery.js?build=147ranks';cavArtScript.async=false;document.body.appendChild(cavArtScript);
const weatherScript=document.createElement('script');weatherScript.src='src/systems/world/battlefield-weather.js?build=bw1';weatherScript.async=false;document.body.appendChild(weatherScript);
const objectiveScript=document.createElement('script');objectiveScript.src='src/systems/scenario/objectives.js?build=147camps';objectiveScript.async=false;document.body.appendChild(objectiveScript);
const frameStabilityScript=document.createElement('script');frameStabilityScript.src='src/systems/rendering/frame-stability-v1.js?build=smooth1';frameStabilityScript.async=false;document.body.appendChild(frameStabilityScript);
const postCrossingTargetSafetyScript=document.createElement('script');postCrossingTargetSafetyScript.src='src/systems/navigation/post-crossing-target-safety-v1.js?build=pcts2';postCrossingTargetSafetyScript.async=false;document.body.appendChild(postCrossingTargetSafetyScript);
const formationFacingV146BridgeScript=document.createElement('script');formationFacingV146BridgeScript.src='src/foundation/formation-facing-v146-bridge.js?build=259a';formationFacingV146BridgeScript.async=false;document.body.appendChild(formationFacingV146BridgeScript);
const tacticalHudV147Script=document.createElement('script');tacticalHudV147Script.src='src/systems/ui/tactical-hud-v147.js?build=147a';tacticalHudV147Script.async=false;document.body.appendChild(tacticalHudV147Script);
const tacticalHudV148Script=document.createElement('script');tacticalHudV148Script.src='src/systems/ui/tactical-hud-v148.js?build=sup1';tacticalHudV148Script.async=false;document.body.appendChild(tacticalHudV148Script);
const tacticalHudV149Script=document.createElement('script');tacticalHudV149Script.src='src/systems/ui/tactical-hud-v149.js?build=sup1';tacticalHudV149Script.async=false;document.body.appendChild(tacticalHudV149Script);
const visualFoundationV2Script=document.createElement('script');visualFoundationV2Script.src='src/systems/rendering/visual-foundation-v2.js?build=vf2a';visualFoundationV2Script.async=false;document.body.appendChild(visualFoundationV2Script);
