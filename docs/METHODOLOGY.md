# Methodology

**Problem.** A booth game has seconds to explain itself, has to end fast so the line moves, and has to survive hours of strangers using it with nobody resetting it.

**Approach.**
1. **One skill per drill, one minute total.** REACT, TRACK and FLICK each isolate a skill competitive players actually train (reaction time, tracking, flicks with target discipline). Twenty seconds each keeps a run at one minute, well under the three-minute target.
2. **Zero-tutorial input.** Click what glows. The only rule beyond that (skip the red) is shown on the attract screen and again as the FLICK drill starts.
3. **Scores people can compare.** Points come from measurable things: reaction in ms, flick speed in px/s, accuracy. The results screen shows those numbers, which gives players a reason to try again.
4. **Unattended operation.** Every path ends back at the attract screen: finishing, walking away mid-run (15 s idle), or leaving the results screen (auto-save after 30 s). Each run rebuilds its state from scratch.
5. **Leaderboard without infrastructure.** Booth Wi-Fi is unreliable, so scores stay in the browser's local storage and a second window shows them, kept in sync by BroadcastChannel. The organiser can export a CSV at the end of the day.
6. **Testing like a booth.** An autopilot (enabled only by `?bot` or `?capture`) plays full runs headless, saves initials and returns to the attract screen; we checked it repeatedly for page errors and for a clean reset into the next run.
