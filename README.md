# SKYFLICK

A 60-second, mouse-only aim and reaction trainer built for a Cloud9 event booth.
Entry for **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026, Category 3 (Event Mini Game)**.

**Play:** https://bookings4kef0-blip.github.io/skyflick/
**Live leaderboard (second monitor):** https://bookings4kef0-blip.github.io/skyflick/board.html

## How it plays
One run is 60 seconds and three 20-second drills, each a real competitive skill:

| Drill | Skill | Scoring |
|---|---|---|
| **REACT** | reaction time | one orb at a time; faster click = more points (1100 minus your reaction in ms) |
| **TRACK** | tracking moving targets | two orbs on curved paths, three hits each |
| **FLICK** | flick accuracy + discipline | orbs spawn far from your last click; points scale with flick speed (px/s); red decoys cost 300 |

A combo multiplier (x1 to x5) rewards streaks; misses and expired orbs reset it.
The results screen shows score, accuracy, average reaction, fastest flick and best combo, then arcade-style initials.

## Booth-ready
- **No tutorial needed:** the attract screen explains the three drills; mouse or touch only.
- **Resets itself between players:** a run that goes idle for 15 s returns to the attract screen; an unsaved result auto-saves as `???` after 30 s.
- **Offline local leaderboard:** scores live in `localStorage` on the booth machine. `board.html` on a second monitor (same browser) updates instantly through `BroadcastChannel` and `storage` events. No Wi-Fi, no server, no accounts. Today's top 10, all-time top 5, runs today, and `E` exports a CSV.
- **Operator keys:** `F` fullscreen, `Ctrl+Shift+B` open the board window, `Ctrl+Shift+X` twice to clear today's board, `Esc` abandons a run.
- **Stays responsive:** one render loop, shared geometry, particles cleaned up every frame, the clock pauses when the tab is hidden.
- **Photosensitive-friendly:** no strobes or full-screen flashes; hits use a soft particle burst.
- **All original:** names, visuals and sound (synthesized live with Web Audio, no audio files). Not affiliated with Riot Games.

## Run it locally
No build step. Any static server works:

```bash
python3 -m http.server 8080
# open http://localhost:8080/ and, on the second screen, http://localhost:8080/board.html
```

Three.js is vendored in `vendor/` (MIT) and loaded through an import map, so it runs fully offline.
`npm install` only pulls type definitions for the IDE.

## JetBrains tools used
- **WebStorm** project (`.idea/` is committed): a shared code style (`.idea/codeStyles`) and inspection profile (`.idea/inspectionProfiles`).
- **WebStorm inspections** run headless (`webstorm inspect`). The first pass flagged repeated DOM lookups, a number-to-string type mismatch, a missing generic font fallback, an old Safari `webkitAudioContext` reference and a spelling slip; all were fixed. Reports: `docs/webstorm/inspection-before` and `docs/webstorm/inspection-after`.
- **WebStorm formatter** (`webstorm format -r`) applied to every source file with the project code style.

See [docs/METHODOLOGY.md](docs/METHODOLOGY.md) and [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md).

## Files
- `index.html`, `src/main.js`: screens, input, initials, idle resets
- `src/game.js`: Three.js scene, drills, scoring
- `src/leaderboard.js`: offline leaderboard + live sync
- `src/audio.js`: synthesized sound effects
- `board.html`: second-monitor leaderboard

MIT licensed. By Kevin Foster (KeFo).
