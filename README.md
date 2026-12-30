# Curling Clash 🥌

[![make.fun bounty](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/c/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/kettledrift-3pt/curling-clash/rank.svg)](https://make.fun/c/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/kettledrift-3pt/curling-clash/reward.svg)](https://make.fun/c/best-curling-game-20261228-2125)

An entry for make.fun's [Make the best curling game](https://make.fun/c/best-curling-game-20261228-2125) bounty.

A complete, original HTML5 curling game. No dependencies, no network requests —
open `game/index.html` in any modern browser (works offline from `file://`).

You play **Red** against a strategy AI (**Yellow**) over **8 ends**, 8 stones
each per end, alternating deliveries.

## How to play

| Action | Control |
|---|---|
| Aim | Move mouse / drag on touch / ← → fine-tune |
| Curl direction | `Q` = curl left, `E` = curl right (or HUD buttons) |
| Deliver | Hold mouse button or `SPACE` to charge weight, release to throw |
| Sweep | Shake the mouse fast, hold `S`, or drag fast on touch while your stone slides |
| Mute | `M` or the Sound button |

The weight bar is marked with reference weights: **guard ≈ 52%**,
**draw to the button ≈ 62%**, **takeout ≈ 82%**. The dotted preview shows the
predicted path (including curl) at the current weight.

Sweeping melts the frost film in front of the stone: it runs **farther** and
**straighter** (less curl). Watch the sweep meter — scrubbing faster sweeps harder.

## Rules implemented

- Alternating deliveries; the team without the **hammer** 🔨 throws first.
- Stones stopping short of the **hog line** (without touching another stone),
  crossing a sideline, or passing the **back line** are removed.
- Curl grows as the stone slows, like real ice; collisions are elastic with
  slight energy loss, so takeouts, guards, draws and freezes all work.
- End scoring: only the team closest to the button scores — one point per
  stone closer than the opponent's best. Blank ends keep the hammer;
  otherwise the hammer passes to the team that did not score.
- After 8 ends the higher total wins; **New match** restarts.

## The AI

Yellow reads the house every shot: takeout on your shot rock when you are
counting late, guard its own shot rock, open with a centre guard, or draw in.
Aiming is solved by simulating the slide (curl included) and correcting the
release angle, then adding human-like execution error — good, but beatable.
Its sweepers also work draws home.

## Code layout

```
main.ts            hands the entry in: copies game/ + screenshots/ to /output, writes dossier.json
vendor/            make.fun kit library (unchanged)
game/index.html    page shell, scoreboard/HUD, styles
game/js/physics.js sheet geometry, friction/curl/collision simulation
game/js/ai.js      opponent strategy + trajectory solver
game/js/render.js  canvas art: pebbled ice, house, stones, sweepers, particles
game/js/input.js   mouse / keyboard / touch
game/js/audio.js   WebAudio-synthesized rumble, clacks, sweeping, chimes
game/js/main.js    match state machine, scoring, UI wiring
screenshots/       01-cover.png (cover), 02-aim.png, 03-takeout.png, 04-score.png
```

All sound is synthesized with WebAudio — there are no audio or image assets.
Total game size is well under 100 KB. MIT licensed (see LICENSE).
