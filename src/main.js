import { Game, RUN_SECONDS } from './game.js';
import { unlockAudio, sfxTick, setCaptureMode, renderCaptureWav } from './audio.js';
import { addScore, topToday, rankToday, clearToday, onScoresChanged } from './leaderboard.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture');          // fixed-step clock, driven by the recorder
const BOT = CAPTURE || params.has('bot');       // autopilot plays the game (demo only)
setCaptureMode(CAPTURE);

// ---------- clock-based scheduler (works identically live and in capture mode) ----------
const timers = [];
const after = (sec, fn) => {
  const t = { at: game.clock + sec, fn };
  timers.push(t);
  return t;
};
const cancelAll = () => {
  timers.length = 0;
};

function runTimers() {
  for (const t of [...timers]) {
    if (game.clock >= t.at) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
  }
}

// ---------- HUD + floating score text ----------
const hud = {
  score: $('hud-score'), combo: $('hud-combo'), stage: $('hud-stage'), time: $('hud-time'), pop: $('hud-pop'),
};
let popTimer = null;

const game = new Game($('stage'), {
  onHud({ score, combo, stage, left }) {
    hud.score.textContent = score.toLocaleString();
    hud.combo.textContent = `x${combo}`;
    hud.stage.textContent = stage;
    hud.time.style.transform = `scaleX(${Math.max(0, left)})`;
  },
  onPop(text, color, px, py, hint) {
    if (px == null) {
      hud.pop.innerHTML = `${text}<div style="font-size:.45em;letter-spacing:.15em;color:#9fb3d9;margin-top:6px">${hint || ''}</div>`;
      hud.pop.style.color = color;
      hud.pop.classList.add('show');
      if (popTimer) timers.splice(timers.indexOf(popTimer), 1);
      popTimer = after(1.4, () => {
        hud.pop.classList.remove('show');
        popTimer = null;
      });
      return;
    }
    const el = document.createElement('div');
    el.textContent = text;
    el.style.cssText = `position:fixed;left:${px}px;top:${py - 30}px;transform:translate(-50%,0);color:${color};`
      + 'font-weight:900;font-size:22px;letter-spacing:.08em;pointer-events:none;text-shadow:0 2px 6px rgba(0,0,0,.5);transition:transform .6s ease-out,opacity .6s;';
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = 'translate(-50%,-40px)';
      el.style.opacity = '0';
    });
    after(0.7, () => el.remove());
  },
  onEnd(result) {
    showResults(result);
  },
  onIdle() {
    toAttract();
  },
});

// ---------- screens ----------
const screens = ['attract', 'countdown', 'results'];
let mode = 'attract';

function show(id) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== id);
  $('hud').classList.toggle('hidden', id !== null);
  document.body.classList.toggle('playing', id === null);
}

function renderAttractBoard() {
  const top = topToday(5);
  $('attract-board').innerHTML = top.length
    ? top.map((s) => `<li><b>${s.initials}</b><span>${s.score.toLocaleString()}</span></li>`).join('')
    : '<li><span>be the first on the board</span></li>';
}

onScoresChanged(renderAttractBoard);

function toAttract() {
  cancelAll();
  game.abort();
  mode = 'attract';
  renderAttractBoard();
  show('attract');
}

function startCountdown() {
  if (mode !== 'attract') return;
  unlockAudio();
  mode = 'countdown';
  show('countdown');
  let n = 3;
  const countEl = $('count-n');
  const tick = () => {
    countEl.textContent = String(n);
    sfxTick(n === 0, game.clock);
    if (n === 0) {
      countEl.textContent = 'GO';
      after(0.45, startRun);
      return;
    }
    n--;
    after(0.7, tick);
  };
  tick();
}

function startRun() {
  mode = 'play';
  show(null);
  game.start();
}

// ---------- results + initials ----------
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
let letters = [0, 0, 0];
let cursor = 0;
let pending = null;
let returnTimer = null;

function paintWheels() {
  document.querySelectorAll('.wheel').forEach((w, i) => {
    w.querySelector('span').textContent = ALPHA[letters[i]];
    w.classList.toggle('active', i === cursor);
  });
}

function showResults(r) {
  mode = 'results';
  pending = r;
  letters = [0, 0, 0];
  cursor = 0;
  paintWheels();
  $('res-score').textContent = r.score.toLocaleString();
  $('res-acc').textContent = `${r.acc}%`;
  $('res-rt').textContent = r.rt ? `${r.rt} ms` : '-';
  $('res-flick').textContent = r.flick ? `${r.flick.toLocaleString()} px/s` : '-';
  $('res-combo').textContent = `${r.combo}`;
  const rank = rankToday(r.score);
  $('res-rank').textContent = rank <= 10 ? `#${rank} TODAY` : `RANK #${rank} TODAY`;
  $('initials').classList.remove('hidden');
  $('res-next').textContent = '';
  show('results');
  // Nobody at the booth? Save as ??? and reset for the next player.
  returnTimer = after(30, () => saveScore('???'));
}

function saveScore(forced) {
  if (mode !== 'results' || !pending) return;
  const initials = forced || letters.map((i) => ALPHA[i]).join('');
  addScore({ initials, ...pending });
  pending = null;
  if (returnTimer) timers.splice(timers.indexOf(returnTimer), 1);
  $('initials').classList.add('hidden');
  let n = 4;
  const count = () => {
    $('res-next').textContent = `saved as ${initials} · next player in ${n}`;
    if (n-- <= 0) return toAttract();
    after(1, count);
  };
  count();
}

document.querySelectorAll('.wheel').forEach((w, i) => {
  w.querySelector('.up').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    cursor = i;
    letters[i] = (letters[i] + 1) % ALPHA.length;
    paintWheels();
  });
  w.querySelector('.dn').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    cursor = i;
    letters[i] = (letters[i] + ALPHA.length - 1) % ALPHA.length;
    paintWheels();
  });
  w.querySelector('span').addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    cursor = i;
    paintWheels();
  });
});
$('save').addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  saveScore();
});

// ---------- input ----------
const cross = $('crosshair');

function moveCross(x, y) {
  cross.style.left = `${x}px`;
  cross.style.top = `${y}px`;
}

window.addEventListener('pointermove', (e) => {
  if (!BOT) moveCross(e.clientX, e.clientY);
});
window.addEventListener('pointerdown', (e) => {
  if (BOT) return;
  moveCross(e.clientX, e.clientY);
  if (mode === 'attract') return startCountdown();
  if (mode === 'play') game.shoot(e.clientX, e.clientY);
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

let clearArmed = 0;
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyX') {          // operator: wipe today's board (press twice)
    if (performance.now() - clearArmed < 3000) {
      clearToday();
      renderAttractBoard();
      clearArmed = 0;
    } else clearArmed = performance.now();
    return;
  }
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyB') {
    window.open('board.html', 'skyflick-board');
    return;
  }
  if (e.code === 'KeyF' && mode !== 'results') {
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    return;
  }
  if (mode === 'attract' && (e.code === 'Space' || e.code === 'Enter')) return startCountdown();
  if (mode === 'play' && e.code === 'Escape') return toAttract();
  if (mode !== 'results' || !pending) return;
  const ch = e.key.toUpperCase();
  if (ALPHA.includes(ch) && ch.length === 1) {
    letters[cursor] = ALPHA.indexOf(ch);
    cursor = Math.min(2, cursor + 1);
  } else if (e.code === 'ArrowUp') letters[cursor] = (letters[cursor] + 1) % ALPHA.length;
  else if (e.code === 'ArrowDown') letters[cursor] = (letters[cursor] + ALPHA.length - 1) % ALPHA.length;
  else if (e.code === 'ArrowLeft' || e.code === 'Backspace') cursor = Math.max(0, cursor - 1);
  else if (e.code === 'ArrowRight') cursor = Math.min(2, cursor + 1);
  else if (e.code === 'Enter') return saveScore();
  paintWheels();
});

// Pause the clock while the tab is hidden so a background tab never burns a run.
let hidden = false;
document.addEventListener('visibilitychange', () => {
  hidden = document.hidden;
});

// ---------- demo autopilot (only with ?bot or ?capture; never in normal play) ----------
const bot = { x: innerWidth / 2, y: innerHeight / 2, target: null, wait: 0 };

function botStep(dt) {
  if (mode !== 'play') return;
  const live = game.screenTargets().filter((t) => t.kind !== 'decoy');
  if (!bot.target || !live.some((t) => Math.hypot(t.x - bot.target.x, t.y - bot.target.y) < 160)) {
    bot.target = live.sort((a, b) => Math.hypot(a.x - bot.x, a.y - bot.y) - Math.hypot(b.x - bot.x, b.y - bot.y))[0] || null;
    bot.wait = 0.07 + Math.random() * 0.09;          // human-ish reaction delay
  }
  if (!bot.target) return;
  const cur = live.find((t) => Math.hypot(t.x - bot.target.x, t.y - bot.target.y) < 160);
  if (cur) bot.target = cur;
  bot.wait -= dt;
  if (bot.wait > 0) return;
  const k = 1 - Math.pow(0.00002, dt);               // eased flick toward the target
  bot.x += (bot.target.x - bot.x) * k;
  bot.y += (bot.target.y - bot.y) * k;
  moveCross(bot.x, bot.y);
  if (Math.hypot(bot.target.x - bot.x, bot.target.y - bot.y) < 10) {
    const miss = Math.random() < 0.06;
    game.shoot(bot.x + (miss ? 60 : 0), bot.y);
    bot.target = null;
    bot.wait = 0.05;
  }
}

// ---------- main loop ----------
function frame(dt) {
  if (BOT) botStep(dt);
  runTimers();
  game.update(dt);
}

toAttract();

if (CAPTURE) {
  // The recorder calls these through DevTools: fixed 1/fps steps, so the video is smooth.
  // noinspection JSUnusedGlobalSymbols
  window.__skyflick = {
    step(frames = 1, fps = 30) {
      for (let i = 0; i < frames; i++) frame(1 / fps);
      return game.clock;
    },
    clock: () => game.clock,
    mode: () => mode,
    play: () => startCountdown(),
    typeInitials(s) {
      letters = [...s].map((c) => ALPHA.indexOf(c));
      cursor = 2;
      paintWheels();
    },
    save: () => saveScore(),
    wav: (t0, secs) => renderCaptureWav(t0, secs),
  };
} else {
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!hidden) frame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  if (BOT) after(1, startCountdown);
}

export { RUN_SECONDS };
