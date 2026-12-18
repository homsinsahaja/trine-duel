# TRINE DUEL

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/homsinsahaja/trine-duel/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/homsinsahaja/trine-duel/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

**Three lanes. One rival. Every card a wager.**

TRINE DUEL is a complete, original card game built for the make.fun bounty
[Make the best card game](https://make.fun/bounty/best-card-game-20261218-0000).
You duel **Vex, the Rival** across three lanes — the Ridge, the Ford and the
Hollow — committing cards from a shared 40-card deck and clashing lane by lane
until someone's life hits zero. It runs entirely offline as static files:
open `game/index.html` in a desktop browser and play.

## How to play

- You start at **24 life**, Vex at **22**. A duel lasts at most 9 rounds.
- Each round you gain energy (4 in round 1, up to 8) and draw 2 cards.
  Cards cost 1–4 energy by power; play up to **3 cards per lane**.
- Four suits, told apart by colour **and** shape: ≈ Tide, ■ Stone, ▲ Gale,
  ✿ Bloom. Each round every lane favours one suit — matching cards fight at
  **+1 power** (marked ★).
- Combos reward planning: a same-suit **pair +2**, a **trio +5**, a run of
  three consecutive values **+4**. Lane totals and combo notes update live.
- Vex **telegraphs her intent** each round — the lane she will strike hardest.
  Her plan is committed before you play, so the read is honest: counter it,
  or concede that lane and crush the other two.
- Once per round you may **burn** a hand card for +1 energy.
- Hit **Clash!** and the lanes resolve: the higher lane power deals the
  difference as damage (max 5 per lane). First to 0 life falls; after round 9
  the higher life total wins.

### Controls

| Input | Action |
| --- | --- |
| Click card, then lane | Play the card |
| `1`–`7` / `←` `→` | Select a card |
| `Q` `W` `E` | Play selected card to Ridge / Ford / Hollow |
| `Space` | Clash (end turn) |
| `D` | Burn selected card for +1 energy |
| `M` | Mute |
| `R` | Restart / rematch |

Sounds are synthesised with WebAudio — no audio files. Demo states for
screenshots live at `game/index.html?shot=title|table|win|loss`; they are
real engine states rendered by the same code path as a live duel.

## Layout

- `game/index.html` + `game/style.css` — the board
- `game/src/cards.js` — suits, deck recipe, lanes, seeded RNG
- `game/src/engine.js` — pure rules: lane power, combos, Vex's AI, clash
- `game/src/audio.js` — synthesised sound effects
- `game/src/ui.js` — rendering, input, animation, demo states
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — title, mid-duel table, victory and defeat, rendered from
  the game itself at 1280×720

## Run it

```sh
# play: serve the game folder with any static server, or open the file
python3 -m http.server -d game 8080   # then http://localhost:8080

# hand in (local): copy game/ + screenshots/ and write dossier.json
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see [LICENSE](LICENSE).
