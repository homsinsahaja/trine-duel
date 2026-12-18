// TRINE DUEL interface: renders engine state to the board, wires mouse and
// keyboard, animates the foe's plays and the clash, and provides seeded
// demo states (?shot=title|table|win|loss) so screenshots show real,
// rich game states rendered by this same code.

import { SUITS, suitById, LANES, makeCard, makeRng } from './cards.js';
import {
  START_LIFE, MAX_ROUNDS, newDuel, startRound, nextRound, laneTotals,
  canPlay, playCard, discardForEnergy, resolveClash, checkDuelEnd,
  energyForRound,
} from './engine.js';
import { sfx, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let state = null;
let selectedUid = null;
let busy = false;               // true while foe/clash animation runs
let clashSnapshot = null;       // lane cards kept on show during the clash
let laneVerdicts = [null, null, null];
let freshUids = new Map();      // uid -> animation class for just-played cards
let messageHtml = '';

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function cardHtml(card, kind, extra = '') {
  const suit = suitById(card.suit);
  const anim = freshUids.get(card.uid) || '';
  const star = extra === 'affinity' ? '<span class="affinity-star" title="Lane affinity: +1 power">★</span>' : '';
  const name = kind === 'mini-card' ? '' :
    `<div class="card-name">${esc(card.name)}</div><div class="suit-name">${suit.glyph} ${suit.name}</div>`;
  return `<div class="card ${kind} ${anim}" data-uid="${card.uid}" ` +
    `style="--suit:${suit.color};--suit-deep:${suit.deep}" ` +
    `title="${esc(card.name)} — ${suit.name} ${card.value}, costs ${card.cost} energy">` +
    `<span class="cost">${card.cost}</span>${star}` +
    `<div class="value">${card.value}</div><div class="glyph">${suit.glyph}</div>${name}</div>`;
}

function displayLanes(side) {
  return clashSnapshot ? clashSnapshot[side] : state[side].lanes;
}

function render() {
  // Header: foe life, intent, foe hand, round.
  $('foe-life').textContent = Math.max(0, state.foe.life);
  $('you-life').textContent = Math.max(0, state.you.life);
  $('foe-life-fill').style.width = `${Math.max(0, state.foe.life) / state.foe.maxLife * 100}%`;
  $('you-life-fill').style.width = `${Math.max(0, state.you.life) / state.you.maxLife * 100}%`;
  $('round-label').textContent = `Round ${state.round} / ${MAX_ROUNDS}`;
  $('deck-label').textContent = `deck ${state.deck.length} · discard ${state.discardPile.length}`;

  const intent = state.foeIntent;
  if (state.phase === 'play' && intent && intent.lane >= 0) {
    $('intent').innerHTML = `👁 Vex intends to strike <b>${LANES[intent.lane].name}</b> hardest`;
  } else if (state.phase === 'play') {
    $('intent').innerHTML = `👁 Vex is holding back this round…`;
  } else if (state.phase === 'over') {
    $('intent').innerHTML = state.winner === 'you' ? 'The rival bows her head.' : 'Vex savours the win.';
  } else {
    $('intent').innerHTML = 'The lanes are about to clash…';
  }

  $('foe-hand').innerHTML = '<span class="mini-label">her hand</span>' +
    state.foe.hand.map((c) => cardHtml(c, 'mini-card')).join('');

  // Lanes.
  const selected = state.you.hand.find((c) => c.uid === selectedUid) || null;
  $('lanes').innerHTML = LANES.map((lane, i) => {
    const aff = suitById(state.affinities[i]);
    const totals = laneTotals(state, i);
    const foeCards = displayLanes('foe')[i];
    const youCards = displayLanes('you')[i];
    const targetable = selected && canPlay(state, selected, i) && !busy;
    const verdict = laneVerdicts[i] ? ` won-${laneVerdicts[i]}` : '';
    const notes = [];
    if (totals.foe.comboNotes.length) notes.push(`<span class="cn-foe">Vex: ${esc(totals.foe.comboNotes.join(', '))}</span>`);
    if (totals.you.comboNotes.length) notes.push(`<span class="cn-you">You: ${esc(totals.you.comboNotes.join(', '))}</span>`);
    const side = (cards) => cards.length
      ? cards.map((c) => cardHtml(c, 'lane-card', c.suit === aff.id ? 'affinity' : '')).join('')
      : '<div class="lane-empty">empty</div>';
    return `<section class="lane${targetable ? ' targetable' : ''}${verdict}" data-lane="${i}" aria-label="${lane.name}">` +
      `<div class="lane-head"><span class="lane-name">${lane.name}</span>` +
      `<span class="affinity" style="color:${aff.color}" title="${aff.name} cards fight at +1 here">${aff.glyph} ${aff.name} +1</span></div>` +
      `<div class="lane-side">${side(foeCards)}</div>` +
      `<div class="clash-line">` +
      `<span class="total-badge total-foe${totals.foe.total > totals.you.total ? ' leading-foe' : ''}">${totals.foe.total}<small>Vex</small></span>` +
      `<span class="vs">VS</span>` +
      `<span class="total-badge total-you${totals.you.total > totals.foe.total ? ' leading-you' : ''}">${totals.you.total}<small>You</small></span>` +
      `</div>` +
      `<div class="combo-notes">${notes.join('<span class="cn-sep"> · </span>')}</div>` +
      `<div class="lane-side">${side(youCards)}</div>` +
      `</section>`;
  }).join('');

  for (const el of document.querySelectorAll('.lane')) {
    el.addEventListener('click', () => onLaneClick(Number(el.dataset.lane)));
  }

  // Player bar: energy, message, buttons.
  const maxEnergy = energyForRound(state.round);
  $('energy-pips').innerHTML = Array.from({ length: Math.max(maxEnergy, state.you.energy) }, (_, i) =>
    `<span class="pip${i < state.you.energy ? ' full' : ''}"></span>`).join('');
  $('energy-num').textContent = `${state.you.energy} ⚡`;
  $('message').innerHTML = messageHtml;
  $('end-btn').disabled = busy || state.phase !== 'play';
  $('discard-btn').disabled = busy || state.phase !== 'play' || !selected || state.discardedThisRound;
  $('discard-btn').textContent = state.discardedThisRound ? 'Burn used' : 'Burn card +1⚡';

  // Hand.
  $('hand').innerHTML = state.you.hand.map((card, i) => {
    const suit = suitById(card.suit);
    const classes = ['card', 'hand-card'];
    if (card.uid === selectedUid) classes.push('selected');
    if (card.cost > state.you.energy || state.phase !== 'play') classes.push('unaffordable');
    const anim = freshUids.get(card.uid) || '';
    return `<div class="${classes.join(' ')} ${anim}" data-uid="${card.uid}" role="button" tabindex="0" ` +
      `style="--suit:${suit.color};--suit-deep:${suit.deep}" ` +
      `title="${esc(card.name)} — ${suit.name} ${card.value}, costs ${card.cost} energy (key ${i + 1})">` +
      `<span class="cost">${card.cost}</span>` +
      `<div class="value">${card.value}</div><div class="glyph">${suit.glyph}</div>` +
      `<div class="card-name">${esc(card.name)}</div><div class="suit-name">${suit.glyph} ${suit.name}</div>` +
      `<span class="key-hint">${i + 1}</span></div>`;
  }).join('');
  for (const el of document.querySelectorAll('.hand-card')) {
    el.addEventListener('click', () => onHandClick(Number(el.dataset.uid)));
  }
  freshUids.clear();
}

function setMessage(html) { messageHtml = html; }

function banner(html, ms = 1300) {
  const el = $('banner');
  el.innerHTML = html;
  el.classList.remove('hidden');
  return sleep(ms).then(() => el.classList.add('hidden'));
}

// --- interaction ------------------------------------------------------------
function onHandClick(uid) {
  if (busy || state.phase !== 'play') return;
  const card = state.you.hand.find((c) => c.uid === uid);
  if (!card) return;
  if (selectedUid === uid) {
    selectedUid = null;
    setMessage('Pick a card, then a lane.');
  } else {
    selectedUid = uid;
    sfx.select();
    setMessage(card.cost > state.you.energy
      ? `<b>${esc(card.name)}</b> costs ${card.cost}⚡ — burn a card (D) or wait a round.`
      : `<b>${esc(card.name)}</b> ${card.value} — now click a glowing lane (Q / W / E).`);
  }
  render();
}

function onLaneClick(laneIndex) {
  if (busy || state.phase !== 'play') return;
  if (selectedUid == null) {
    setMessage('Select a card from your hand first.');
    render();
    return;
  }
  tryPlay(laneIndex);
}

function tryPlay(laneIndex) {
  const card = state.you.hand.find((c) => c.uid === selectedUid);
  if (!card) return;
  if (card.cost > state.you.energy) {
    sfx.denied();
    setMessage(`Not enough energy for <b>${esc(card.name)}</b> (${card.cost}⚡).`);
    render();
    return;
  }
  if (state.you.lanes[laneIndex].length >= 3) {
    sfx.denied();
    setMessage(`${LANES[laneIndex].name} already holds 3 of your cards.`);
    render();
    return;
  }
  const before = laneTotals(state, laneIndex).you;
  playCard(state, card.uid, laneIndex);
  freshUids.set(card.uid, 'slammed');
  selectedUid = null;
  const after = laneTotals(state, laneIndex).you;
  if (after.combo > before.combo) {
    sfx.combo();
    setMessage(`Combo! <b>${esc(after.comboNotes.join(', '))}</b> in ${LANES[laneIndex].name}.`);
  } else {
    sfx.play();
    setMessage(state.you.energy > 0
      ? `${esc(card.name)} holds ${LANES[laneIndex].name}. ${state.you.energy}⚡ left.`
      : 'Energy spent. Hit <b>Clash!</b> when ready.');
  }
  render();
}

function burnSelected() {
  if (busy || state.phase !== 'play' || selectedUid == null) return;
  const card = discardForEnergy(state, selectedUid);
  if (!card) {
    sfx.denied();
    setMessage('You already burned a card this round.');
    render();
    return;
  }
  selectedUid = null;
  sfx.discard();
  setMessage(`Burned <b>${esc(card.name)}</b> for +1⚡. Make it count.`);
  render();
}

async function endTurn() {
  if (busy || state.phase !== 'play') return;
  busy = true;
  selectedUid = null;
  state.phase = 'foe';
  setMessage('Vex commits her cards…');
  render();
  await sleep(520);

  // Vex plays the plan she committed to at round start — the one her
  // telegraphed intent described. No last-second countering.
  const moves = state.foePlan || [];
  for (const move of moves) {
    const idx = state.foe.hand.findIndex((c) => c.uid === move.uid);
    if (idx < 0) continue;
    const [card] = state.foe.hand.splice(idx, 1);
    state.foe.energy -= card.cost;
    state.foe.lanes[move.lane].push(card);
    freshUids.set(card.uid, 'foe-slammed');
    sfx.foePlay();
    setMessage(`Vex plays <b>${esc(card.name)}</b> ${card.value} into ${LANES[move.lane].name}.`);
    render();
    await sleep(560);
  }
  if (moves.length === 0) {
    setMessage('Vex plays nothing. Suspicious.');
    render();
    await sleep(520);
  }

  clashSnapshot = {
    you: state.you.lanes.map((l) => [...l]),
    foe: state.foe.lanes.map((l) => [...l]),
  };
  const report = resolveClash(state);
  laneVerdicts = report.map((r) => (r.winner === 'tie' ? null : r.winner));
  render();
  await sleep(380);

  let summary = [];
  for (const r of report) {
    const laneEl = document.querySelector(`.lane[data-lane="${r.lane}"]`);
    if (laneEl) laneEl.classList.add('shake');
    if (r.winner === 'you') { sfx.clashWin(); summary.push(`${LANES[r.lane].name} +${r.damage}`); }
    else if (r.winner === 'foe') { sfx.clashLose(); sfx.hurt(); summary.push(`${LANES[r.lane].name} −${r.damage}`); }
    else { sfx.clashTie(); summary.push(`${LANES[r.lane].name} tied`); }
    setMessage(`<b>${LANES[r.lane].name}</b>: ${r.you} vs ${r.foe}` +
      (r.winner === 'tie' ? ' — a dead tie, no damage.'
        : r.winner === 'you' ? ` — Vex takes <b>${r.damage}</b> damage!`
        : ` — you take <b>${r.damage}</b> damage!`));
    render();
    await sleep(780);
  }

  clashSnapshot = null;
  laneVerdicts = [null, null, null];
  const winner = checkDuelEnd(state);
  busy = false;
  if (winner) {
    showEnd(winner);
    render();
    return;
  }
  await banner(`Round ${state.round} — ${esc(summary.join(' · '))}`, 1250);
  nextRound(state);
  for (const c of state.you.hand) freshUids.set(c.uid, 'dealt');
  sfx.draw();
  setMessage(`Round ${state.round}: ${state.you.energy}⚡. ` +
    (state.foeIntent && state.foeIntent.lane >= 0
      ? `Vex eyes <b>${LANES[state.foeIntent.lane].name}</b>.`
      : 'Vex gives nothing away.'));
  render();
}

function showEnd(winner) {
  const won = winner === 'you';
  const card = document.querySelector('.end-card');
  card.classList.toggle('lost', !won);
  $('end-glyph').textContent = won ? '♛' : '☠';
  $('end-title').textContent = won ? 'Victory!' : 'Defeat';
  $('end-text').textContent = won
    ? `Vex's life hits ${Math.max(0, state.foe.life)} in round ${state.round}. The three lanes are yours.`
    : `Your life hits ${Math.max(0, state.you.life)} in round ${state.round}. Vex keeps the crossing — this time.`;
  $('end-stats').innerHTML =
    `<div class="stat"><div class="stat-num">${state.you.damageDealt}</div><div class="stat-label">damage dealt</div></div>` +
    `<div class="stat"><div class="stat-num">${state.you.lanesWon}</div><div class="stat-label">lanes won</div></div>` +
    `<div class="stat"><div class="stat-num">${Math.max(0, state.you.life)} – ${Math.max(0, state.foe.life)}</div><div class="stat-label">final life</div></div>` +
    `<div class="stat"><div class="stat-num">${state.round}</div><div class="stat-label">rounds</div></div>`;
  $('end-screen').classList.remove('hidden');
  if (won) sfx.fanfare(); else sfx.dirge();
}

function newGame(seed) {
  state = newDuel(makeRng(seed));
  startRound(state);
  selectedUid = null;
  busy = false;
  clashSnapshot = null;
  laneVerdicts = [null, null, null];
  for (const c of state.you.hand) freshUids.set(c.uid, 'dealt');
  setMessage(`Round 1: ${state.you.energy}⚡. Win lanes to damage Vex.`);
  $('end-screen').classList.add('hidden');
  render();
}

// --- seeded demo states for screenshots --------------------------------------
// Real engine states, arranged deterministically: the same render path a
// player sees, frozen at the most readable moment of a duel.
function demoState(kind) {
  state = newDuel(makeRng(20261218));
  state.round = 4;
  startRound(state);
  // Pin the affinities the arranged hands were designed around, so the demo
  // reads the same whatever round the rotation would have produced.
  state.affinities = ['bloom', 'tide', 'stone'];
  state.you.life = 14;
  state.foe.life = 11;
  state.you.energy = 3;
  state.foe.energy = 2;
  state.you.lanes = [
    [makeCard('bloom', 7), makeCard('bloom', 5)],
    [makeCard('tide', 6), makeCard('stone', 5)],
    [makeCard('stone', 4), makeCard('gale', 5), makeCard('bloom', 6)],
  ];
  state.foe.lanes = [
    [makeCard('stone', 8), makeCard('gale', 4)],
    [makeCard('tide', 9), makeCard('tide', 3)],
    [makeCard('stone', 7), makeCard('stone', 2)],
  ];
  state.you.hand = [
    makeCard('gale', 8), makeCard('tide', 4), makeCard('bloom', 3),
    makeCard('stone', 6), makeCard('gale', 2),
  ];
  state.foe.hand = [
    makeCard('bloom', 9), makeCard('stone', 5), makeCard('tide', 7), makeCard('gale', 3),
  ];
  state.foeIntent = { lane: 1, cards: 2 };
  state.you.damageDealt = 9;
  state.you.lanesWon = 5;
  selectedUid = state.you.hand[1].uid; // Tide 4 selected, lanes glow
  setMessage('<b>Undertow</b> 4 selected — the Ford favours Tide. Click a glowing lane.');
  busy = false;
  clashSnapshot = null;
  laneVerdicts = [null, null, null];

  if (kind === 'win' || kind === 'loss') {
    state.phase = 'over';
    if (kind === 'win') {
      state.winner = 'you';
      state.foe.life = 0;
      state.you.life = 9;
      state.you.damageDealt = 22;
      state.you.lanesWon = 11;
      state.round = 6;
    } else {
      state.winner = 'foe';
      state.you.life = 0;
      state.foe.life = 6;
      state.you.damageDealt = 14;
      state.you.lanesWon = 7;
      state.round = 7;
    }
    selectedUid = null;
    render();
    showEnd(state.winner);
    return;
  }
  render();
}

// --- boot ---------------------------------------------------------------------
function boot() {
  const params = new URLSearchParams(location.search);
  const hashShot = (location.hash.match(/shot=(\w+)/) || [])[1];
  const shot = params.get('shot') || hashShot;

  $('start-btn').addEventListener('click', () => {
    $('title-screen').classList.add('hidden');
    sfx.play();
    newGame(Date.now() % 2147483647);
  });
  $('rematch-btn').addEventListener('click', () => {
    sfx.play();
    newGame(Date.now() % 2147483647);
  });
  $('end-btn').addEventListener('click', endTurn);
  $('discard-btn').addEventListener('click', burnSelected);
  $('mute-btn').addEventListener('click', () => {
    setMuted(!isMuted());
    $('mute-btn').classList.toggle('muted', isMuted());
  });

  document.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === 'm') { $('mute-btn').click(); return; }
    if (!$('title-screen').classList.contains('hidden')) {
      if (key === 'enter' || key === ' ') { e.preventDefault(); $('start-btn').click(); }
      return;
    }
    if (state && state.phase === 'over') {
      if (key === 'r' || key === 'enter') newGame(Date.now() % 2147483647);
      return;
    }
    if (!state || busy || state.phase !== 'play') return;
    if (/^[1-7]$/.test(key)) {
      const card = state.you.hand[Number(key) - 1];
      if (card) onHandClick(card.uid);
    } else if (key === 'q' || key === 'w' || key === 'e') {
      onLaneClick({ q: 0, w: 1, e: 2 }[key]);
    } else if (key === 'arrowleft' || key === 'arrowright') {
      const dir = key === 'arrowleft' ? -1 : 1;
      const idx = state.you.hand.findIndex((c) => c.uid === selectedUid);
      const next = state.you.hand[(idx + dir + state.you.hand.length) % state.you.hand.length];
      if (next) onHandClick(next.uid);
    } else if (key === ' ') {
      e.preventDefault();
      endTurn();
    } else if (key === 'd') {
      burnSelected();
    } else if (key === 'r') {
      newGame(Date.now() % 2147483647);
    }
  });

  if (shot === 'table' || shot === 'win' || shot === 'loss') {
    $('title-screen').classList.add('hidden');
    demoState(shot);
  } else {
    // Title screen over a live, freshly dealt board.
    state = newDuel(makeRng(20261218));
    startRound(state);
    setMessage('Win lanes to damage Vex. First to 0 life falls.');
    render();
  }
}

boot();
