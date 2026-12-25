// Local, offline leaderboard. Scores live in localStorage on the booth machine,
// and every change is broadcast so board.html (on a second monitor, same browser)
// updates live with no Wi-Fi and no server.

const KEY = 'skyflick.scores.v1';
const MAX_KEEP = 2000;
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('skyflick') : null;

export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadScores() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(s => s && typeof s.score === 'number') : [];
  } catch {
    return [];
  }
}

function saveAll(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_KEEP)));
  } catch {
    // Storage full or blocked: keep playing, the board just won't persist.
  }
  channel?.postMessage({ type: 'scores' });
}

const byScore = (a, b) => b.score - a.score || a.t - b.t;

export function addScore(entry) {
  const list = loadScores();
  const row = { ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, t: Date.now(), day: dayKey() };
  list.push(row);
  saveAll(list);
  return row;
}

export function topToday(n = 10) {
  const today = dayKey();
  return loadScores().filter(s => s.day === today).sort(byScore).slice(0, n);
}

export function topAllTime(n = 5) {
  return loadScores().sort(byScore).slice(0, n);
}

// Rank this score would get today (1-based), counting ties in the player's favor.
export function rankToday(score) {
  const today = dayKey();
  return loadScores().filter(s => s.day === today && s.score > score).length + 1;
}

export function clearToday() {
  const today = dayKey();
  saveAll(loadScores().filter(s => s.day !== today));
}

export function toCSV() {
  const rows = [['initials', 'score', 'accuracy', 'avg_reaction_ms', 'fastest_flick_px_per_s', 'best_combo', 'time']];
  for (const s of loadScores().sort((a, b) => a.t - b.t)) {
    rows.push([s.initials, s.score, s.acc, s.rt, s.flick ?? '', s.combo, new Date(s.t).toISOString()]);
  }
  return rows.map(r => r.join(',')).join('\n');
}

export function onScoresChanged(fn) {
  channel?.addEventListener('message', e => e.data?.type === 'scores' && fn());
  window.addEventListener('storage', e => e.key === KEY && fn());
}
