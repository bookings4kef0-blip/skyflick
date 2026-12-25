# AI-powered workflow (bonus prize write-up)

SKYFLICK was built by Kevin Foster with **Claude Code**, an AI coding agent working in the terminal, alongside **JetBrains WebStorm**.

**What the agent did**
- Turned the Category 3 brief (fast, intuitive, booth-ready, local leaderboard) into a design: three 20-second drills, offline leaderboard, idle resets.
- Wrote the Three.js scene, drills, scoring, synthesized sound and the second-monitor board.
- Set up the WebStorm project (code style + inspection profile), ran `webstorm inspect` headless, read the XML reports and fixed what they flagged (repeated DOM lookups, a type mismatch, a missing font fallback, an old Safari API name, a spelling slip), then re-ran the inspection. Both reports are committed in `docs/webstorm`.
- Formatted every source file with `webstorm format`.
- Tested booth behaviour by running the game headless in Chrome with an autopilot: full runs, initials, saving, the reset back to the attract screen, and the board picking up each new score.
- Recorded the demo video frame by frame with a fixed 30 fps game clock, and rendered the game's own sound effects offline so audio and picture line up exactly.

**Where WebStorm helped the agent.** The inspections gave the agent a second, deterministic check on code it had just written. Two of the findings (the number assigned to `textContent`, and the missing generic font) were the kind of thing a quick read misses.

**Honest notes.** WebStorm's headless run cannot resolve the minified, vendored Three.js build, so it still reports Three.js method calls as unresolved even with `@types/three` installed; those are not bugs. The two remaining "unused selector" notes are CSS classes that are toggled from JavaScript (`playing`, `show`). The gameplay in the demo video is the autopilot, not a person.
