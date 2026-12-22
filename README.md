# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/melatim80186/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/melatim80186/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies bid sealed bids on delivery orders. Watch a duel live,
replay a loss order by order, check the round-robin leaderboard, and compare
two versions of your bot on identical seeds. Everything is deterministic:
the same seed and the same two bots always produce the identical duel log,
proven by the short log hash shown on the Arena and Replay screens.

## How to open the app

Static files, no build step, no network requests. Serve `game/` with any
static HTTP server and open it in desktop Chrome:

```sh
cd game && python3 -m http.server 8000
# then open http://localhost:8000/
```

Deep links select a deterministic state, e.g.
`?screen=replay&seed=arena-29&a=taktik-v2&b=zufall-fix&step=38`
(screens: `arena`, `replay`, `leaderboard`, `compare`, `developer`).

## Duel rules (exact)

- Exactly **30 delivery orders** per sequence. Each order: **size 1–5**
  capacity units, **price ceiling 8–28** points.
- Each bot starts each playing with **24 capacity units**. Cost is
  **3 points per capacity unit**.
- On every order both bots see size, ceiling and their own remaining
  capacity; each submits one hidden integer bid, or passes.
- A bid is valid only if **bid > cost (3 × size)**, **bid ≤ ceiling**, and
  **capacity left ≥ size**. Invalid or absent = pass. No valid bid = the
  order goes to nobody.
- **Lowest valid bid wins.** Equal bids are decided by fixed seat priority:
  **tie-break: Seat A priority** (labelled in the UI).
- The winner spends the capacity and earns **bid − cost**. The loser spends
  nothing.
- The same 30-order sequence is played **twice with seats swapped** (fresh
  24 capacity each playing). Higher combined total wins the duel; equal
  totals are a draw.
- Determinism: same seed + same two bots = identical duel log. The seed and
  an 8-hex-digit duel-log hash (FNV-1a over the canonical log) are shown
  prominently on Arena and Replay.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step
   forward/back through both legs (60 resolutions). Per order: size, ceiling,
   cost, both revealed bids (or PASS), winner and why, capacity bars, leg and
   combined scores, progress strip.
2. **Replay** — reopen a finished duel from its seed and bot pair, step order
   by order with a why-won/lost explanation per order; seed + log hash in
   large type.
3. **Leaderboard** — round-robin of all six built-in bots, each pair in both
   seat orders, 16 seeds per pairing (480 duels): wins/draws/losses, league
   points (3 win / 1 draw), average score.
4. **Version comparison** — Taktik v1 vs Taktik v2 against the same three
   opponents on the same 8 seeds: score difference per opponent and the
   orders where the result changed.
5. **Developer** — the bot interface documented on screen, plus JSON export
   (download/copy) and import (paste) of a full duel log; importing a log
   loads it into Replay and recomputes its hash.

## Built-in bots (all deterministic, no `Math.random` anywhere)

- **Sprint** — bids just above cost; wins volume while capacity lasts.
- **Marge** — bids near the ceiling for margin; passes thin orders.
- **Taktik v1** — adapts crudely to capacity vs orders left, near-flat margin.
- **Taktik v2** — scarcity-aware pricing: fat margins on rich orders, skips
  low value-density orders when capacity is tight, spends freely in the endgame.
- **Zufall-fix** — seeded pseudo-random bids from seed + leg + order index.
- **Banker** — selective: only high value-density orders, calm mid bids.

League lesson: Sprint wins the most orders at +1 pt each and still finishes
last — in BotArena, margin beats volume.

## Bot interface

A bot is a JavaScript function receiving the visible state and returning an
integer bid, or `null` to pass:

```js
function myBot(visibleState) {
  // visibleState: { size, ceiling, cost, capacityLeft, ordersLeft,
  //   seat: 'A'|'B', seed, orderIndex, leg, score, startCapacity, costPerUnit }
  // Return an integer bid with cost < bid <= ceiling, or null to pass.
  if (visibleState.capacityLeft < visibleState.size) return null;
  return visibleState.cost + 2;
}
```

## How to add a bot

Add an entry to `REFERENCE_BOTS` in `game/reference-bots.js` with an `id`,
`name`, one-line `strategy`, a `color`, and your `bid` function. It then
appears in the Arena/Replay selectors, the leaderboard round-robin and the
developer page automatically. Keep it deterministic — derive any randomness
from `visibleState.seed`, never `Math.random` — or replays will not match
their log hash.

## Files

- `game/index.html`, `game/style.css` — page shell and dark arena theme.
- `game/duel-engine.js` — seeded RNG, order generation, bid validation,
  order resolution, `runDuel`, duel-log hash, leaderboard, version comparison.
- `game/reference-bots.js` — the six bots and the documented bot interface.
- `game/arena-app.js` — the five screens, rendering, duel-log JSON export/import.
- `main.ts` — Node 22 entry program: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `buildDossier` from the
  vendored `vendor/makefun-game.ts` (byte-identical on re-runs).
- `screenshots/` — four real 1280×800 captures of the running app.

## License

MIT — see `LICENSE`.
