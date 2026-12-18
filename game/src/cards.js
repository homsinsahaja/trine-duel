// Card definitions for TRINE DUEL: four suits told apart by colour AND shape,
// a shared 40-card deck recipe, and the three lanes with rotating affinities.

export const SUITS = [
  { id: 'tide',  name: 'Tide',  glyph: '≈', color: '#2dd4ee', deep: '#0b3a4a', word: 'wave' },
  { id: 'stone', name: 'Stone', glyph: '■', color: '#ffb454', deep: '#4a2c0b', word: 'block' },
  { id: 'gale',  name: 'Gale',  glyph: '▲', color: '#c39bff', deep: '#33204f', word: 'peak' },
  { id: 'bloom', name: 'Bloom', glyph: '✿', color: '#7fe08a', deep: '#173d1e', word: 'flower' },
];

export const suitById = (id) => SUITS.find((s) => s.id === id);

// Card names are flavour only; power is what fights. One name per suit/value
// band so a hand reads like a little warband instead of bare numbers.
const NAMES = {
  tide:  ['Ripple', 'Undertow', 'Breaker', 'Maelstrom', 'Tsunami'],
  stone: ['Pebble', 'Boulder', 'Bastion', 'Avalanche', 'Monolith'],
  gale:  ['Draft', 'Gust', 'Cyclone', 'Tempest', 'Skyrend'],
  bloom: ['Sprout', 'Thicket', 'Bramble', 'Elderwood', 'Worldroot'],
};

// Values 2..9. Cost is derived from power so cheap cards are weak but let you
// fill lanes for combos, and the 8s and 9s are round-defining plays.
export function costOf(value) {
  if (value <= 3) return 1;
  if (value <= 5) return 2;
  if (value <= 7) return 3;
  return 4;
}

export function nameOf(suit, value) {
  const band = value <= 3 ? 0 : value <= 4 ? 1 : value <= 6 ? 2 : value <= 7 ? 3 : 4;
  return NAMES[suit][band];
}

let nextUid = 1;
export function makeCard(suit, value) {
  return {
    uid: nextUid++,
    suit,
    value,
    cost: costOf(value),
    name: nameOf(suit, value),
  };
}

// One shared deck: every suit carries values 2-9, with the mid values doubled
// so pairs and sequences actually happen. 4 suits x (2,3,4,4,5,5,6,6,7,8,9)
// would be 44; we trim the doubled 6s on two suits for a leaner 40.
export function buildDeck(rng) {
  const values = [2, 3, 4, 4, 5, 5, 6, 7, 8, 9];
  const deck = [];
  for (const suit of SUITS) {
    for (const v of values) deck.push(makeCard(suit.id, v));
  }
  shuffle(deck, rng);
  return deck;
}

export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Deterministic PRNG (mulberry32) so demo/shot states and tests are stable,
// while a normal game seeds it from the clock.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LANES = [
  { id: 'ridge',  name: 'The Ridge',  blurb: 'high ground' },
  { id: 'ford',   name: 'The Ford',   blurb: 'shallow crossing' },
  { id: 'hollow', name: 'The Hollow', blurb: 'low ground' },
];

// Each round every lane favours one suit: matching cards fight at +1 power.
// Affinities rotate deterministically so both duelists can plan around them.
export function affinitiesForRound(round) {
  return LANES.map((_, i) => SUITS[(round + i) % SUITS.length].id);
}
