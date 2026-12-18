// TRINE DUEL rules engine: pure state + transitions, no DOM. The UI drives
// it and animates whatever it returns, so the whole game is testable headless.
//
// A duel: you start at 24 life, Vex at 22. Each round both draw, gain energy,
// and secretly commit cards to three lanes (the player first, then the foe).
// Lanes clash: the higher lane power deals the difference as damage (capped)
// to the loser. Combos and lane affinities reward planning over raw power.

import { buildDeck, affinitiesForRound, shuffle } from './cards.js';

export const START_LIFE = 24;
export const MAX_ROUNDS = 9;
export const LANE_CAP = 3;      // cards per duelist per lane
export const HAND_CAP = 7;
export const DAMAGE_CAP = 5;    // one lane can never deal more than this

export function energyForRound(round) {
  return Math.min(3 + round, 8); // round 1: 4 ... round 5+: 8
}

export function newDuel(rng) {
  const deck = buildDeck(rng);
  const state = {
    rng,
    deck,
    discardPile: [],
    round: 1,
    phase: 'title', // title | play | foe | clash | over
    affinities: affinitiesForRound(1),
    you: freshDuelist('You'),
    foe: freshDuelist('Vex, the Rival'),
    // Vex starts 2 life down: she plans efficiently, so the player gets the
    // longer life bar and the honest intent read as counterweights.
    log: [],
    winner: null,
    foeIntent: null,
    discardedThisRound: false,
  };
  state.foe.life = START_LIFE - 2;
  state.foe.maxLife = START_LIFE - 2;
  draw(state.you, state, 5);
  draw(state.foe, state, 5);
  return state;
}

function freshDuelist(name) {
  return {
    name,
    life: START_LIFE,
    maxLife: START_LIFE,
    energy: 0,
    hand: [],
    lanes: [[], [], []],
    damageDealt: 0,
    lanesWon: 0,
  };
}

export function draw(duelist, state, count) {
  for (let i = 0; i < count && duelist.hand.length < HAND_CAP; i++) {
    if (state.deck.length === 0) {
      if (state.discardPile.length === 0) return;
      state.deck = shuffle(state.discardPile.splice(0), state.rng);
      state.log.push('The discard pile is shuffled back into the deck.');
    }
    duelist.hand.push(state.deck.pop());
  }
}

export function startRound(state) {
  state.affinities = affinitiesForRound(state.round);
  for (const d of [state.you, state.foe]) {
    d.energy = energyForRound(state.round);
    d.lanes = [[], [], []];
  }
  state.discardedThisRound = false;
  if (state.round > 1) {
    draw(state.you, state, 2);
    draw(state.foe, state, 2);
  }
  state.phase = 'play';
  // Vex commits to her plan now, before seeing your lanes. Her telegraphed
  // intent is therefore honest, and reading it is the player's edge.
  const plan = planFoe(state);
  state.foePlan = plan.moves;
  state.foeIntent = plan.intent;
  return state;
}

// --- lane power -------------------------------------------------------------
// Power = sum of values, +1 per card matching the lane affinity, plus combo
// bonuses: a same-suit pair +2, a same-suit trio +5 (instead of the pair),
// and a run of three consecutive values +4. Returns the breakdown so the UI
// can show exactly why a lane is winning.
export function lanePower(cards, affinity) {
  let base = 0;
  let affinityBonus = 0;
  for (const c of cards) {
    base += c.value;
    if (c.suit === affinity) affinityBonus += 1;
  }
  const bySuit = {};
  for (const c of cards) bySuit[c.suit] = (bySuit[c.suit] || 0) + 1;
  let combo = 0;
  const comboNotes = [];
  for (const [suit, n] of Object.entries(bySuit)) {
    if (n >= 3) { combo += 5; comboNotes.push(`trio of ${suit} +5`); }
    else if (n === 2) { combo += 2; comboNotes.push(`pair of ${suit} +2`); }
  }
  const values = [...new Set(cards.map((c) => c.value))].sort((a, b) => a - b);
  for (let i = 0; i + 2 < values.length; i++) {
    if (values[i + 1] === values[i] + 1 && values[i + 2] === values[i] + 2) {
      combo += 4;
      comboNotes.push(`run ${values[i]}-${values[i] + 1}-${values[i] + 2} +4`);
      break;
    }
  }
  return { total: base + affinityBonus + combo, base, affinityBonus, combo, comboNotes };
}

export function laneTotals(state, laneIndex) {
  const aff = state.affinities[laneIndex];
  return {
    you: lanePower(state.you.lanes[laneIndex], aff),
    foe: lanePower(state.foe.lanes[laneIndex], aff),
  };
}

// --- player actions ---------------------------------------------------------
export function canPlay(state, card, laneIndex) {
  return (
    state.phase === 'play' &&
    card.cost <= state.you.energy &&
    state.you.lanes[laneIndex].length < LANE_CAP
  );
}

export function playCard(state, uid, laneIndex) {
  const idx = state.you.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return null;
  const card = state.you.hand[idx];
  if (!canPlay(state, card, laneIndex)) return null;
  state.you.hand.splice(idx, 1);
  state.you.energy -= card.cost;
  state.you.lanes[laneIndex].push(card);
  return card;
}

// Once per round the player may burn a card for +1 energy: a real decision
// when the hand is full of expensive cards or a combo needs one more play.
export function discardForEnergy(state, uid) {
  if (state.phase !== 'play' || state.discardedThisRound) return null;
  const idx = state.you.hand.findIndex((c) => c.uid === uid);
  if (idx < 0) return null;
  const [card] = state.you.hand.splice(idx, 1);
  state.discardPile.push(card);
  state.you.energy += 1;
  state.discardedThisRound = true;
  return card;
}

// --- foe AI -----------------------------------------------------------------
// Vex plans greedily but readably: she scores every affordable placement by
// the lane power it adds (combos and affinity included), discounts lanes she
// already wins big, and values flipping a lane you currently lead. Her plan
// is computed at round start so her intent can be telegraphed to the player;
// when she actually plays she re-plans against your committed lanes, keeping
// the same character.
export function planFoe(state) {
  const hand = [...state.foe.hand];
  let energy = state.foe.energy || energyForRound(state.round);
  const lanes = state.foe.lanes.map((l) => [...l]);
  const moves = [];
  for (;;) {
    let best = null;
    for (const card of hand) {
      if (card.cost > energy) continue;
      for (let lane = 0; lane < 3; lane++) {
        if (lanes[lane].length >= LANE_CAP) continue;
        const before = lanePower(lanes[lane], state.affinities[lane]).total;
        const after = lanePower([...lanes[lane], card], state.affinities[lane]).total;
        const yours = lanePower(state.you.lanes[lane], state.affinities[lane]).total;
        let score = (after - before) / card.cost;
        if (before <= yours && after > yours) score += 1.6;        // flipping a lane
        if (before > yours + 4) score -= 1.2;                      // already crushing it
        if (lanes[lane].length === 0 && yours === 0) score += 0.35; // claim empty ground
        score += state.rng() * 0.42;                               // readable, not optimal
        if (!best || score > best.score) best = { card, lane, score };
      }
    }
    if (!best || best.score < 0.78) break;
    hand.splice(hand.indexOf(best.card), 1);
    energy -= best.card.cost;
    lanes[best.lane].push(best.card);
    moves.push({ uid: best.card.uid, lane: best.lane });
  }
  const laneStrength = lanes.map((l, i) => lanePower(l, state.affinities[i]).total);
  const strongest = laneStrength.indexOf(Math.max(...laneStrength));
  const intent = moves.length
    ? { lane: strongest, cards: moves.length }
    : { lane: -1, cards: 0 };
  return { moves, intent };
}

export function foeTakeTurn(state) {
  state.phase = 'foe';
  const moves = state.foePlan && state.foePlan.length ? state.foePlan : planFoe(state).moves;
  const played = [];
  for (const move of moves) {
    const idx = state.foe.hand.findIndex((c) => c.uid === move.uid);
    if (idx < 0) continue;
    const [card] = state.foe.hand.splice(idx, 1);
    state.foe.energy -= card.cost;
    state.foe.lanes[move.lane].push(card);
    played.push({ card, lane: move.lane });
  }
  return played;
}

// --- clash ------------------------------------------------------------------
// Resolves all three lanes. Returns a report the UI animates lane by lane.
export function resolveClash(state) {
  state.phase = 'clash';
  const report = [];
  for (let lane = 0; lane < 3; lane++) {
    const { you, foe } = laneTotals(state, lane);
    const diff = you.total - foe.total;
    const damage = Math.min(Math.abs(diff), DAMAGE_CAP);
    let winner = 'tie';
    if (diff > 0) {
      winner = 'you';
      state.foe.life -= damage;
      state.you.damageDealt += damage;
      state.you.lanesWon += 1;
    } else if (diff < 0) {
      winner = 'foe';
      state.you.life -= damage;
      state.foe.damageDealt += damage;
      state.foe.lanesWon += 1;
    }
    report.push({ lane, you: you.total, foe: foe.total, winner, damage });
  }
  for (const d of [state.you, state.foe]) {
    for (const laneCards of d.lanes) state.discardPile.push(...laneCards);
  }
  return report;
}

export function checkDuelEnd(state) {
  if (state.foe.life <= 0 && state.you.life <= 0) {
    state.winner = state.you.life >= state.foe.life ? 'you' : 'foe';
  } else if (state.foe.life <= 0) state.winner = 'you';
  else if (state.you.life <= 0) state.winner = 'foe';
  else if (state.round >= MAX_ROUNDS) {
    state.winner = state.you.life === state.foe.life
      ? (state.you.damageDealt >= state.foe.damageDealt ? 'you' : 'foe')
      : (state.you.life > state.foe.life ? 'you' : 'foe');
  }
  if (state.winner) state.phase = 'over';
  return state.winner;
}

export function nextRound(state) {
  state.round += 1;
  return startRound(state);
}
