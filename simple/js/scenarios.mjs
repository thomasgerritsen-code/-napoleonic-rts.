// The battles to choose from. France always comes from the south, Britain
// from the north; the player takes either side and the computer the other.
// x is a share of the field's width; y is a share of its height.
export const SCENARIOS = {
  veldslag: {
    name: 'Veldslag',
    desc: 'Twee legers op open veld met een dorp in het midden. Breek de vijand.',
    world: {},
    attacker: 'br',
    goal: { type: 'rout' },
    armies: {
      fr: [
        ['inf', 'line', '1er de ligne', 0.37, 0.82], ['inf', 'line', '2e de ligne', 0.5, 0.82], ['inf', 'line', '3e de ligne', 0.63, 0.82],
        ['inf', 'light', '4e léger', 0.76, 0.82], ['cav', 'hussars', '1er Chasseurs', 0.88, 0.85], ['gun', 'foot', 'Batterie à pied', 0.22, 0.85],
      ],
      br: [
        ['inf', 'line', '1st Foot', 0.24, 0.18], ['inf', 'line', '2nd Foot', 0.37, 0.18], ['inf', 'line', '3rd Foot', 0.5, 0.18],
        ['inf', 'light', '95th Rifles', 0.63, 0.18], ['inf', 'grenadiers', 'Coldstream Guards', 0.76, 0.18, { reserve: true }],
        ['cav', 'hussars', '7th Light Dragoons', 0.12, 0.15], ['gun', 'foot', 'Foot Battery', 0.88, 0.15],
      ],
    },
  },
  brug: {
    name: 'De brug',
    desc: 'Een rivier scheidt de legers: één stenen brug en een doorwaadbare plaats. De Britten moeten erover.',
    world: { river: { fy: 0.5 }, village: { fx: 0.62, fy: 0.64, size: 'small' }, woods: [[0.15, 0.22], [0.85, 0.82], [0.88, 0.2]], hills: 2 },
    attacker: 'br',
    goal: { type: 'rout' },
    armies: {
      fr: [
        ['inf', 'line', '12e de ligne', 0.44, 0.66], ['inf', 'grenadiers', 'Grenadiers', 0.58, 0.72], ['inf', 'line', '13e de ligne', 0.2, 0.66],
        ['inf', 'light', '9e léger', 0.32, 0.64], ['cav', 'cuirassiers', '5e Cuirassiers', 0.75, 0.84], ['gun', 'twelve', 'Batterie de 12', 0.5, 0.8],
      ],
      br: [
        ['inf', 'line', '28th Foot', 0.4, 0.2], ['inf', 'line', '42nd Highlanders', 0.53, 0.2], ['inf', 'grenadiers', '1st Foot Guards', 0.66, 0.2],
        ['inf', 'light', '52nd Light', 0.2, 0.22], ['inf', 'line', '73rd Foot', 0.3, 0.16], ['inf', 'line', '33rd Foot', 0.78, 0.18, { reserve: true }],
        ['cav', 'heavy', 'Scots Greys', 0.1, 0.12], ['gun', 'foot', 'Foot Battery', 0.6, 0.12], ['gun', 'horse', 'Horse Artillery', 0.3, 0.1],
      ],
    },
  },
  dorp: {
    name: 'Het dorp',
    desc: 'Frankrijk houdt een groot dorp: huizen geven dekking. Groot-Brittannië valt met overmacht aan.',
    world: { village: { fx: 0.5, fy: 0.6, size: 'large' }, hills: 2 },
    attacker: 'br',
    goal: { type: 'rout' },
    armies: {
      fr: [
        ['inf', 'grenadiers', 'Grenadiers de la Garde', 0.5, 0.6], ['inf', 'line', '45e de ligne', 0.36, 0.62], ['inf', 'line', '46e de ligne', 0.64, 0.62],
        ['inf', 'light', '6e léger', 0.5, 0.5], ['cav', 'lancers', 'Lanciers', 0.2, 0.75], ['gun', 'foot', 'Batterie à pied', 0.5, 0.74],
      ],
      br: [
        ['inf', 'line', '1st Foot', 0.2, 0.18], ['inf', 'line', '27th Foot', 0.35, 0.16], ['inf', 'grenadiers', 'Grenadier Guards', 0.5, 0.18],
        ['inf', 'line', '40th Foot', 0.65, 0.16], ['inf', 'light', '95th Rifles', 0.8, 0.18], ['inf', 'line', '92nd Highlanders', 0.5, 0.1, { reserve: true }],
        ['cav', 'hussars', '10th Hussars', 0.1, 0.12], ['cav', 'heavy', 'Royal Dragoons', 0.9, 0.12],
        ['gun', 'twelve', 'Heavy Battery', 0.38, 0.08], ['gun', 'foot', 'Foot Battery', 0.62, 0.08],
      ],
    },
  },
  achterhoede: {
    name: 'Achterhoede',
    desc: 'Een kleine Franse achterhoede moet zes minuten standhouden tegen een Britse overmacht.',
    world: { hills: 3 },
    attacker: 'br',
    goal: { type: 'hold', side: 'fr', seconds: 360 },
    armies: {
      fr: [
        ['inf', 'line', '21e de ligne', 0.4, 0.66], ['inf', 'line', '22e de ligne', 0.6, 0.66], ['inf', 'light', '3e léger', 0.5, 0.58],
        ['cav', 'hussars', '2e Hussards', 0.8, 0.74], ['gun', 'horse', 'Artillerie à cheval', 0.5, 0.75],
      ],
      br: [
        ['inf', 'line', '4th Foot', 0.2, 0.18], ['inf', 'line', '23rd Fusiliers', 0.35, 0.16], ['inf', 'grenadiers', 'Grenadier Guards', 0.5, 0.18],
        ['inf', 'line', '44th Foot', 0.65, 0.16], ['inf', 'light', '43rd Light', 0.8, 0.18],
        ['cav', 'hussars', '15th Hussars', 0.1, 0.12], ['cav', 'heavy', 'Household Cavalry', 0.9, 0.12],
        ['gun', 'foot', 'Foot Battery', 0.42, 0.08], ['gun', 'twelve', 'Heavy Battery', 0.58, 0.08],
      ],
    },
  },
};

// The troop types: what sets each apart (multipliers on the plain kind).
export const TYPES = {
  line: { kind: 'inf', label: 'Linie-infanterie' },
  grenadiers: { kind: 'inf', label: 'Grenadiers', moraleLoss: 0.7, melee: 1.35, about: 'staan vaster en zijn sterker in het handgemeen' },
  light: { kind: 'inf', label: 'Lichte infanterie', acc: 1.25, range: 1.12, pace: 1.1, formation: 'open', about: 'schieten beter en verder, starten in open orde' },
  hussars: { kind: 'cav', label: 'Lichte cavalerie', pace: 1.05, about: 'snel' },
  cuirassiers: { kind: 'cav', label: 'Kurassiers', pace: 0.9, melee: 1.5, shock: 1.35, armour: 0.75, about: 'zwaar gepantserd, een harde schok' },
  heavy: { kind: 'cav', label: 'Zware dragonders', pace: 0.92, melee: 1.4, shock: 1.3, armour: 0.85, about: 'zware ruiters, een harde schok' },
  lancers: { kind: 'cav', label: 'Lansiers', melee: 1.2, shock: 1.15, vsSquare: 2.6, about: 'de lans reikt over de bajonetten: gevaarlijk zelfs voor een carré' },
  foot: { kind: 'gun', label: 'Voetartillerie (6-ponders)' },
  twelve: { kind: 'gun', label: '12-ponders', range: 1.2, reload: 1.3, pace: 0.75, struck: 1, about: 'reiken verder en slaan harder, maar zijn traag' },
  horse: { kind: 'gun', label: 'Rijdende artillerie', pace: 1.9, range: 0.85, reload: 0.9, about: 'snel te verplaatsen' },
};
export const T = (reg, key, fallback = 1) => TYPES[reg.type]?.[key] ?? fallback;

// The sprite sheets of a troop type (graphics-lab/assets/sprites/iso/).
export function sheetsOf(side, type) {
  const v = { line: '', grenadiers: '4', light: '5' }[type];
  if (v !== undefined) return { inf: `${side}${v}_iso_infantry_atlas`, combat: `${side}${v}_iso_combat_atlas`, fallen: `${side}${v}_iso_fallen_atlas`, morale: `${side}${v}_iso_morale_atlas` };
  const cav = { hussars: `${side}c`, cuirassiers: 'frck', heavy: 'brcg', lancers: 'frcl' }[type];
  if (cav) return { cav: `${cav}_iso_cavalry_atlas`, cavfight: `${cav}_iso_cavfight_atlas` };
  const gun = { foot: [`${side}g`, 'gun'], twelve: [`${side}g12`, 'gun12'], horse: [`${side}gh`, 'gunh'] }[type];
  return { gun: `${gun[0]}_iso_${gun[1]}_atlas` };
}
