import * as THREE from 'three';
import { sfxHit, sfxMiss, sfxDecoy, sfxExpire, sfxStage, sfxEnd } from './audio.js';

// One run = 60 seconds, three 20-second drills that each train a real aim skill.
export const RUN_SECONDS = 60;
export const STAGES = [
  { id: 'REACT', from: 0, to: 20, hint: 'hit it the instant it appears' },
  { id: 'TRACK', from: 20, to: 40, hint: 'stay on the moving targets' },
  { id: 'FLICK', from: 40, to: 60, hint: 'snap across, skip the red' },
];

const DEPTH = 20;            // targets live on a plane this far from the camera
const BLUE = new THREE.Color('#2fb8ff');
const WHITE = new THREE.Color('#f4f8ff');
const RED = new THREE.Color('#ff4d6d');

export class Game {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;      // { onHud, onPop, onEnd }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.raycaster = new THREE.Raycaster();
    this.targets = [];
    this.particles = [];
    this.running = false;
    this.clock = 0;          // seconds since the page started (virtual in capture mode)
    this.buildWorld();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ---------- world ----------
  buildWorld() {
    const s = this.scene;
    s.fog = new THREE.Fog('#0a1a3a', 60, 200);

    // Sky dome with a vertical gradient (deep blue at the top, warm horizon).
    const skyGeo = new THREE.SphereGeometry(300, 32, 16);
    const top = new THREE.Color('#06122e'), mid = new THREE.Color('#123a7a'), low = new THREE.Color('#3f6fb5');
    const col = [];
    const p = skyGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / 300;
      const c = h > 0 ? mid.clone().lerp(top, h) : mid.clone().lerp(low, Math.min(1, -h * 3));
      col.push(c.r, c.g, c.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    s.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));

    // Stars.
    const starPos = [];
    for (let i = 0; i < 700; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(250);
      if (v.y > 10) starPos.push(v.x, v.y, v.z);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    s.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, fog: false, transparent: true, opacity: 0.8 })));

    // Soft drifting clouds made of overlapping spheres.
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0.16, depthWrite: false });
    const puff = new THREE.SphereGeometry(1, 16, 12);
    for (let i = 0; i < 26; i++) {
      const c = new THREE.Group();
      const n = 4 + Math.floor(Math.random() * 4);
      for (let j = 0; j < n; j++) {
        const m = new THREE.Mesh(puff, cloudMat);
        m.position.set(j * 2.2 - n, Math.random() * 1.2, Math.random() * 1.5);
        m.scale.setScalar(1.6 + Math.random() * 1.6);
        c.add(m);
      }
      c.position.set((Math.random() - 0.5) * 220, -14 + Math.random() * 40, -45 - Math.random() * 110);
      c.userData.speed = 0.6 + Math.random() * 1.4;
      this.clouds.add(c);
    }
    s.add(this.clouds);

    // Grid floor far below gives speed and depth.
    const grid = new THREE.GridHelper(600, 120, 0x2fb8ff, 0x1d4b8f);
    grid.position.y = -18;
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    s.add(grid);
    this.grid = grid;

    s.add(new THREE.HemisphereLight(0xcfe6ff, 0x0b1a3a, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(5, 10, 8);
    s.add(sun);

    // Shared target geometry.
    this.geo = {
      core: new THREE.IcosahedronGeometry(1, 1),
      ring: new THREE.TorusGeometry(1.45, 0.07, 8, 48),
      hit: new THREE.SphereGeometry(1.25, 12, 8),   // generous invisible hitbox
      decoy: new THREE.OctahedronGeometry(1.1, 0),
      spark: new THREE.TetrahedronGeometry(0.18, 0),
    };
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Half-size of the visible target plane, with a margin so orbs never sit under the HUD.
    this.halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * DEPTH;
    this.halfW = this.halfH * this.camera.aspect;
  }

  // ---------- run lifecycle ----------
  start() {
    this.clearTargets();
    this.running = true;
    this.t = 0;
    this.stageIdx = -1;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.shots = 0;
    this.hits = 0;
    this.reactions = [];
    this.fastestFlick = 0;
    this.spawnTimer = 0;
    this.lastClickPx = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.lastInput = this.clock;
  }

  abort() {
    this.running = false;
    this.clearTargets();
  }

  finish() {
    this.running = false;
    this.clearTargets();
    sfxEnd(this.clock);
    const rt = this.reactions.length ? Math.round(this.reactions.reduce((a, b) => a + b, 0) / this.reactions.length) : 0;
    this.hooks.onEnd({
      score: Math.max(0, Math.round(this.score)),
      acc: this.shots ? Math.round((this.hits / this.shots) * 100) : 0,
      rt,
      flick: this.fastestFlick ? Math.round(this.fastestFlick) : null,
      combo: this.bestCombo,
      hits: this.hits,
      shots: this.shots,
    });
  }

  get mult() {
    return Math.min(5, 1 + Math.floor(this.combo / 5));
  }

  // ---------- targets ----------
  clearTargets() {
    for (const t of this.targets) this.scene.remove(t.group);
    this.targets = [];
  }

  randomPoint(margin = 0.82, topMargin = 0.72) {
    return new THREE.Vector3(
      (Math.random() * 2 - 1) * this.halfW * margin,
      (Math.random() * 2 - 1) * this.halfH * topMargin - this.halfH * 0.05,
      -DEPTH,
    );
  }

  toScreen(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight };
  }

  spawn(kind, opts = {}) {
    const group = new THREE.Group();
    const decoy = kind === 'decoy';
    const color = decoy ? RED : (kind === 'track' ? WHITE : BLUE);
    const core = new THREE.Mesh(decoy ? this.geo.decoy : this.geo.core, new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.1, flatShading: true,
    }));
    const ring = new THREE.Mesh(this.geo.ring, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
    const hit = new THREE.Mesh(this.geo.hit, new THREE.MeshBasicMaterial({ visible: false }));
    group.add(core, ring, hit);
    const pos = opts.pos || this.randomPoint();
    group.position.copy(pos);
    const size = opts.size || 1;
    group.scale.setScalar(0.01);
    this.scene.add(group);
    const t = {
      kind, group, core, ring, hit, size, born: this.t, life: opts.life || 1.5, hp: opts.hp || 1,
      maxHp: opts.hp || 1, home: pos.clone(), phase: Math.random() * Math.PI * 2,
      amp: opts.amp || 0, speed: opts.speed || 0, flickFrom: opts.flickFrom || null,
    };
    hit.userData.target = t;
    this.targets.push(t);
    return t;
  }

  removeTarget(t) {
    this.scene.remove(t.group);
    this.targets = this.targets.filter(x => x !== t);
  }

  burst(pos, color, n = 14) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.geo.spark, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.copy(pos);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 8);
      this.scene.add(m);
      this.particles.push({ m, v, life: 0.55 });
    }
  }

  // ---------- input ----------
  shoot(px, py) {
    if (!this.running) return;
    this.lastInput = this.clock;
    this.shots++;
    const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.targets.map(t => t.hit), false);
    const prev = this.lastClickPx;
    this.lastClickPx = { x: px, y: py };
    if (!hits.length) {
      this.combo = 0;
      sfxMiss(this.clock);
      this.hooks.onPop('MISS', '#9fb3d9', px, py);
      return;
    }
    const t = hits[0].object.userData.target;
    if (t.kind === 'decoy') {
      this.combo = 0;
      this.score = Math.max(0, this.score - 300);
      this.hits++;          // you did hit what you aimed at; the penalty is the score
      sfxDecoy(this.clock);
      this.burst(t.group.position, RED, 10);
      this.removeTarget(t);
      this.hooks.onPop('-300 DECOY', '#ff4d6d', px, py);
      return;
    }
    this.hits++;
    this.combo++;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    sfxHit(this.combo, this.clock);
    const rtMs = (this.t - t.born) * 1000;
    let pts = 0;
    if (t.kind === 'react') {
      this.reactions.push(rtMs);
      pts = Math.max(150, 1100 - rtMs);
    } else if (t.kind === 'track') {
      t.hp--;
      pts = 120;
      if (t.hp <= 0) pts += 250;
    } else if (t.kind === 'flick') {
      this.reactions.push(rtMs);
      const from = t.flickFrom || prev;
      const dist = Math.hypot(px - from.x, py - from.y);
      const speed = dist / Math.max(0.05, rtMs / 1000);   // pixels per second
      this.fastestFlick = Math.max(this.fastestFlick, speed);
      pts = 300 + Math.min(900, speed * 0.45);
    }
    pts = Math.round(pts * this.mult);
    this.score += pts;
    this.hooks.onPop(`+${pts}`, t.kind === 'track' ? '#f4f8ff' : '#2fb8ff', px, py);
    if (t.kind !== 'track' || t.hp <= 0) {
      this.burst(t.group.position, t.kind === 'track' ? WHITE : BLUE);
      this.removeTarget(t);
    } else {
      t.group.scale.multiplyScalar(0.8);
      t.size *= 0.82;
    }
  }

  // ---------- per-frame ----------
  stageAt(t) {
    return STAGES.findIndex(s => t >= s.from && t < s.to);
  }

  update(dt) {
    this.clock += dt;
    const k = this.clock;

    // Ambient motion (also runs on the attract screen).
    for (const c of this.clouds.children) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 120) c.position.x = -120;
    }
    this.grid.position.z = (k * 6) % 5;
    this.camera.position.x = Math.sin(k * 0.21) * 0.25;
    this.camera.position.y = Math.sin(k * 0.17) * 0.15;
    this.camera.lookAt(0, 0, -DEPTH);

    for (const p of [...this.particles]) {
      p.life -= dt;
      p.m.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(0.9);
      p.m.material.opacity = Math.max(0, p.life / 0.55);
      p.m.rotation.x += dt * 8;
      if (p.life <= 0) {
        this.scene.remove(p.m);
        this.particles.splice(this.particles.indexOf(p), 1);
      }
    }

    if (this.running) this.updateRun(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateRun(dt) {
    this.t += dt;
    if (this.t >= RUN_SECONDS) return this.finish();

    // Player walked away mid-run: reset for the next person.
    if (this.clock - this.lastInput > 15) {
      this.abort();
      this.hooks.onIdle?.();
      return;
    }

    const si = this.stageAt(this.t);
    if (si !== this.stageIdx) {
      this.stageIdx = si;
      this.clearTargets();
      this.spawnTimer = 0.6;
      sfxStage(this.clock);
      this.hooks.onPop(STAGES[si].id, '#2fb8ff', null, null, STAGES[si].hint);
    }
    const stage = STAGES[si];
    const prog = (this.t - stage.from) / (stage.to - stage.from);   // 0..1 within the drill

    // Animate and expire targets.
    for (const t of [...this.targets]) {
      const age = this.t - t.born;
      const grow = Math.min(1, age / 0.12);
      if (t.kind === 'track') {
        const w = t.speed;
        t.group.position.set(
          t.home.x + Math.sin(this.t * w + t.phase) * t.amp * 1.4,
          t.home.y + Math.sin(this.t * w * 1.37 + t.phase * 2) * t.amp * 0.8,
          -DEPTH,
        );
      }
      t.group.scale.setScalar(t.size * grow);
      t.core.rotation.x += dt * 1.6;
      t.core.rotation.y += dt * 2.1;
      t.ring.rotation.z += dt * 1.2;
      // Ring shrinks to show the time left.
      const left = 1 - age / t.life;
      t.ring.scale.setScalar(0.75 + Math.max(0, left) * 0.5);
      if (age > t.life) {
        if (t.kind !== 'decoy') {
          this.combo = 0;
          sfxExpire(this.clock);
        }
        this.removeTarget(t);
        this.spawnTimer = Math.min(this.spawnTimer, 0.15);
      }
    }

    this.spawnTimer -= dt;
    const live = this.targets.filter(t => t.kind !== 'decoy').length;

    if (stage.id === 'REACT' && live === 0 && this.spawnTimer <= 0) {
      this.spawn('react', { life: 1.6 - prog * 0.6, size: 1.15 - prog * 0.35 });
      this.spawnTimer = 0.18 + Math.random() * 0.25;
    } else if (stage.id === 'TRACK' && live < 2 && this.spawnTimer <= 0) {
      const home = this.randomPoint(0.55, 0.45);
      this.spawn('track', { hp: 3, life: 4.5, size: 1.2, amp: 3 + prog * 3, speed: 1.2 + prog * 1.6, pos: home });
      this.spawnTimer = 0.25;
    } else if (stage.id === 'FLICK' && live === 0 && this.spawnTimer <= 0) {
      // Spawn far from where the player last clicked so every hit is a real flick.
      const from = this.lastClickPx;
      let pos, tries = 0;
      do {
        pos = this.randomPoint();
        tries++;
      } while (tries < 20 && Math.hypot(this.toScreen(pos).x - from.x, this.toScreen(pos).y - from.y) < window.innerWidth * 0.33);
      this.spawn('flick', { life: 1.5 - prog * 0.4, size: 0.95 - prog * 0.25, pos, flickFrom: { ...from } });
      if (Math.random() < 0.35) this.spawn('decoy', { life: 1.4, size: 1.0 });
      this.spawnTimer = 0.2;
    }

    this.hooks.onHud({
      score: Math.round(this.score),
      combo: this.mult,
      streak: this.combo,
      stage: stage.id,
      left: 1 - this.t / RUN_SECONDS
    });
  }

  // For the demo autopilot: the live, clickable targets in screen space.
  screenTargets() {
    return this.targets.map(t => ({ kind: t.kind, age: this.t - t.born, ...this.toScreen(t.group.position) }));
  }
}
