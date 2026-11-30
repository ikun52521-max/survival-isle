// Survival Isle — the game itself: state, the loop, input, gathering,
// crafting, hunger and thirst, the day-night cycle, the creatures, and the
// win and lose conditions. Rendering lives in render.js; the island in
// world.js; the creatures in creatures.js.

import { makeRng, clamp, dist, angleTo } from './rng.js';
import { buildWorld, isWater, onIsland, WORLD_W, WORLD_H } from './world.js';
import { makeCreature, spawnCreatures, updateCreatures, swingAt } from './creatures.js';
import { RECIPES, canAfford, payCost, emptyInventory } from './craft.js';
import { drawGame, daylightFactor, VIEW_W, VIEW_H } from './render.js';
import { Sfx } from './audio.js';

const DAY_SECONDS = 90; // one full day/night in real seconds
const SEED = 20261130;

export class Game {
  constructor(canvas, params = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.rng = makeRng(SEED);
    this.sfx = new Sfx();
    this.params = params;
    this.reset();
    this.bindInput();
    this.lastT = 0;
    this.raf = 0;
  }

  reset() {
    const rng = this.rng;
    this.world = buildWorld(rng);
    this.day = 1;
    this.timeOfDay = 8.0; // 08:00 on day one
    this.time = 0;
    this.phase = 'title'; // title | play | dead | won
    this.paused = false;
    this.player = {
      x: this.world.spawn.x,
      y: this.world.spawn.y,
      radius: 16,
      face: -Math.PI / 2,
      hp: 100,
      hunger: 100,
      thirst: 100,
      inv: emptyInventory(),
      hasTorch: false,
      hasSpear: false,
      swingT: 0,
      swingCd: 0,
      moving: false,
      gatherT: 0,
      fishCd: 0,
    };
    this.creatures = [];
    this.structures = [];
    this.meats = [];
    this.toasts = [];
    this.hint = '';
    this.objective = 'Gather wood & stone — build a campfire before dark (press 1)';
    this.boat = null;
    this.stats = { wood: 0, stone: 0, berries: 0, kills: 0 };
    this.keys = {};
    this.mouse = { x: 0, y: 0 };
    this.coldWarned = false;
    this.dawnWarned = false;
    this.camera = { x: 0, y: 0 };

    // Decorative scatter, seeded so it never moves between runs.
    this.sandDots = [];
    for (let i = 0; i < 260; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.86, 1.0);
      this.sandDots.push({
        x: this.world.cx + Math.cos(a) * this.world.rx * d,
        y: this.world.cy + Math.sin(a) * this.world.ry * d,
      });
    }
    this.grassTufts = [];
    for (let i = 0; i < 320; i++) {
      this.grassTufts.push({ x: rng.range(160, 2440), y: rng.range(160, 1740) });
    }
    this.stars = [];
    for (let i = 0; i < 110; i++) {
      this.stars.push({ x: rng.range(0, VIEW_W), y: rng.range(0, 420), p: rng.range(0, Math.PI * 2) });
    }
    this.clouds = [];
    for (let i = 0; i < 5; i++) {
      this.clouds.push({ x: rng.range(0, VIEW_W), y: rng.range(60, 420), r: rng.range(90, 190), speed: rng.range(6, 14) });
    }
    this.fireflies = [];
    for (let i = 0; i < 26; i++) {
      this.fireflies.push({ x: rng.range(0, VIEW_W), y: rng.range(300, 780), p: rng.range(0, Math.PI * 2) });
    }

    spawnCreatures(this.world, this.day, false, rng, this.creatures);
    this.updateCamera();
  }

  start() {
    if (this.phase === 'title') {
      this.phase = 'play';
      this.toast('Survive 5 days. Light the beacon. Get home.');
      this.sfx.ensure();
    }
  }

  startLoop() {
    const step = (t) => {
      const dt = clamp((t - this.lastT) / 1000 || 0.016, 0, 0.05);
      this.lastT = t;
      this.update(dt);
      drawGame(this.ctx, this);
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  // ---------------- input ----------------

  bindInput() {
    const c = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (e.repeat) return;
      this.keys[e.key.toLowerCase()] = true;
      this.sfx.ensure();
      if (e.key === 'Enter' && this.phase === 'title') this.start();
      if ((e.key === 'r' || e.key === 'R') && (this.phase === 'dead' || this.phase === 'won')) this.reset();
      if ((e.key === 'p' || e.key === 'P') && this.phase === 'play') this.paused = !this.paused;
      if (e.key === 'm' || e.key === 'M') this.toast(this.sfx.toggleMute() ? 'Sound off' : 'Sound on');
      if (this.phase !== 'play' || this.paused) return;
      if (e.key === ' ') this.swing();
      if (e.key === 'e' || e.key === 'E') this.gather();
      if (e.key === 'f' || e.key === 'F') this.drink();
      if (e.key === 'q' || e.key === 'Q') this.eat();
      if (e.key === 'c' || e.key === 'C') this.cook();
      const recipe = RECIPES.find((r) => r.key === e.key);
      if (recipe) this.craft(recipe.id);
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false;
    });
    c.addEventListener('mousemove', (e) => {
      const rect = c.getBoundingClientRect();
      this.mouse.x = ((e.clientX - rect.left) / rect.width) * VIEW_W;
      this.mouse.y = ((e.clientY - rect.top) / rect.height) * VIEW_H;
    });
    c.addEventListener('click', (e) => {
      const rect = c.getBoundingClientRect();
      const mx = ((e.clientX - rect.left) / rect.width) * VIEW_W;
      const my = ((e.clientY - rect.top) / rect.height) * VIEW_H;
      this.sfx.ensure();
      if (this.phase === 'title') {
        this.start();
        return;
      }
      if (this.phase !== 'play' || this.paused) return;
      // Craft bar clicks (bottom-right panel).
      const cw = 300;
      const ch = 26 + RECIPES.length * 30;
      const cx0 = VIEW_W - cw - 16;
      const cy0 = VIEW_H - ch - 16;
      if (mx >= cx0 && mx <= cx0 + cw && my >= cy0 && my <= cy0 + ch) {
        const idx = Math.floor((my - (cy0 + 26)) / 30);
        if (idx >= 0 && idx < RECIPES.length) this.craft(RECIPES[idx].id);
        return;
      }
      // Click in the world: face it, then swing or gather.
      const wx = mx + this.camera.x;
      const wy = my + this.camera.y;
      this.player.face = angleTo(this.player.x, this.player.y, wx, wy);
      const nearCreature = this.creatures.some(
        (cr) => !cr.dead && dist(this.player.x, this.player.y, cr.x, cr.y) < 150,
      );
      if (nearCreature) this.swing();
      else this.gather();
    });
  }

  // ---------------- actions ----------------

  swing() {
    const p = this.player;
    if (p.swingCd > 0 || this.phase !== 'play') return;
    p.swingCd = 0.35;
    p.swingT = 0.28;
    const events = [];
    const reach = p.hasSpear ? 120 : 95;
    const damage = p.hasSpear ? 20 : 10;
    const hits = swingAt(this.creatures, p.x, p.y, p.face, reach, damage, events);
    for (const ev of events) {
      if (ev.type === 'hit') this.sfx.hit();
      if (ev.type === 'kill') {
        this.stats.kills++;
        this.meats.push({ x: ev.x, y: ev.y, t: 0 });
        this.toast(ev.kind === 'wraith' ? 'Wraith banished!' : 'Wolf driven off — meat dropped');
      }
    }
    if (hits === 0) this.sfx.tone?.(160, 0.06, 'sine', 0.03);
  }

  nearestGatherable() {
    const p = this.player;
    const w = this.world;
    let best = null;
    let bestD = 95;
    const consider = (x, y, kind, ref) => {
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) {
        bestD = d;
        best = { kind, ref, x, y };
      }
    };
    for (const t of w.trees) consider(t.x, t.y, 'tree', t);
    for (const r of w.rocks) consider(r.x, r.y, 'rock', r);
    for (const b of w.bushes) if (b.berries > 0) consider(b.x, b.y, 'bush', b);
    for (const d of w.driftwood) if (!d.taken) consider(d.x, d.y, 'driftwood', d);
    if (dist(p.x, p.y, w.pond.x, w.pond.y) < w.pond.r + 55) {
      const d = dist(p.x, p.y, w.pond.x, w.pond.y) - w.pond.r;
      if (d < 70 && d > -20) best = { kind: 'pond', ref: null, x: w.pond.x, y: w.pond.y };
    }
    return best;
  }

  gather() {
    const p = this.player;
    if (p.gatherT > 0) return;
    const target = this.nearestGatherable();
    if (!target) return;
    p.gatherT = 0.45;
    p.swingT = 0.2;
    if (target.kind === 'tree') {
      const t = target.ref;
      t.hp -= 1;
      p.inv.wood += 1;
      this.stats.wood += 1;
      this.sfx.chop();
      this.toast('+1 Wood');
      if (t.hp <= 0) {
        p.inv.wood += 2;
        this.stats.wood += 2;
        this.world.trees.splice(this.world.trees.indexOf(t), 1);
        this.toast('Tree felled! +3 Wood');
      }
    } else if (target.kind === 'rock') {
      const r = target.ref;
      r.hp -= 1;
      p.inv.stone += 1;
      this.stats.stone += 1;
      this.sfx.chop();
      this.toast('+1 Stone');
      if (r.hp <= 0) {
        p.inv.stone += 2;
        this.stats.stone += 2;
        this.world.rocks.splice(this.world.rocks.indexOf(r), 1);
        this.toast('Boulder broken! +3 Stone');
      }
    } else if (target.kind === 'bush') {
      const b = target.ref;
      const n = b.berries;
      b.berries = 0;
      b.regrow = 60;
      p.inv.berry += n;
      this.stats.berries += n;
      this.sfx.pickup();
      this.toast(`+${n} Berries`);
    } else if (target.kind === 'driftwood') {
      target.ref.taken = true;
      p.inv.wood += 3;
      this.stats.wood += 3;
      this.sfx.pickup();
      this.toast('+3 Driftwood');
    } else if (target.kind === 'pond') {
      if (p.fishCd > 0) {
        this.toast('The fish are wary… wait a moment');
        return;
      }
      p.fishCd = 6;
      p.inv.fish += 1;
      this.sfx.pickup();
      this.toast('+1 Fish');
    }
  }

  drink() {
    const p = this.player;
    const w = this.world;
    if (dist(p.x, p.y, w.pond.x, w.pond.y) < w.pond.r + 45) {
      p.thirst = clamp(p.thirst + 45, 0, 100);
      this.sfx.eat();
      this.toast('You drink from the pond. +45 Water');
    } else {
      this.toast('No water here — find the pond');
    }
  }

  eat() {
    const p = this.player;
    if (p.inv.cooked > 0) {
      p.inv.cooked -= 1;
      p.hunger = clamp(p.hunger + 45, 0, 100);
      p.hp = clamp(p.hp + 8, 0, 100);
      this.sfx.eat();
      this.toast('Ate cooked meat. +45 Food, +8 HP');
    } else if (p.inv.fish > 0) {
      p.inv.fish -= 1;
      p.hunger = clamp(p.hunger + 16, 0, 100);
      this.sfx.eat();
      this.toast('Ate raw fish. +16 Food');
    } else if (p.inv.berry > 0) {
      p.inv.berry -= 1;
      p.hunger = clamp(p.hunger + 22, 0, 100);
      this.sfx.eat();
      this.toast('Ate berries. +22 Food');
    } else {
      this.toast('Nothing to eat — pick berries or hunt');
    }
  }

  cook() {
    const p = this.player;
    const nearFire = this.structures.some(
      (s) => s.kind === 'campfire' && s.lit && dist(p.x, p.y, s.x, s.y) < 130,
    );
    if (!nearFire) {
      this.toast('Cooking needs a lit campfire nearby');
      return;
    }
    if (p.inv.meat <= 0) {
      this.toast('No raw meat to cook');
      return;
    }
    const n = p.inv.meat;
    p.inv.meat = 0;
    p.inv.cooked += n;
    this.sfx.craft();
    this.toast(`Cooked ${n} meat over the fire`);
  }

  craft(id) {
    const p = this.player;
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return;
    if (id === 'torch' && p.hasTorch) {
      this.toast('You already carry a torch');
      return;
    }
    if (id === 'spear' && p.hasSpear) {
      this.toast('You already carry a spear');
      return;
    }
    if (id === 'beacon' && this.structures.some((s) => s.kind === 'beacon')) {
      this.toast('The beacon already stands');
      return;
    }
    if (!canAfford(p.inv, recipe.cost)) {
      this.toast(`Need ${this.costText(recipe)} for ${recipe.name}`);
      return;
    }
    payCost(p.inv, recipe.cost);
    this.sfx.craft();
    if (id === 'torch') {
      p.hasTorch = true;
      this.toast('Torch crafted — wolves keep their distance');
    } else if (id === 'spear') {
      p.hasSpear = true;
      this.toast('Spear crafted — reach and damage doubled');
    } else {
      const a = p.face;
      const x = p.x + Math.cos(a) * 70;
      const y = p.y + Math.sin(a) * 70;
      const placed = { kind: id, x: clamp(x, 90, WORLD_W - 90), y: clamp(y, 90, WORLD_H - 90), lit: id !== 'shelter' };
      this.structures.push(placed);
      this.toast(
        id === 'campfire'
          ? 'Campfire lit — warmth, light, and a place to cook'
          : id === 'shelter'
            ? 'Shelter built — rest here through the night'
            : 'Rescue Beacon lit! Survive until the dawn of Day 5!',
      );
      if (id === 'beacon') this.objective = 'The beacon burns! Survive until the dawn of Day 5';
    }
    this.updateObjective();
  }

  costText(recipe) {
    return Object.entries(recipe.cost)
      .map(([item, n]) => `${n} ${item}`)
      .join(' + ');
  }

  canAffordRecipe(recipe) {
    return canAfford(this.player.inv, recipe.cost);
  }

  toast(text) {
    this.toasts.push({ text, life: 3.2 });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  updateObjective() {
    if (this.structures.some((s) => s.kind === 'beacon')) {
      this.objective = 'The beacon burns! Survive until the dawn of Day 5';
    } else if (this.structures.some((s) => s.kind === 'campfire')) {
      this.objective = 'Raise the Rescue Beacon (5) — then survive to the dawn of Day 5';
    } else {
      this.objective = 'Gather wood & stone — build a campfire before dark (press 1)';
    }
  }

  // ---------------- update ----------------

  update(dt) {
    this.time += dt;
    for (const t of this.toasts) t.life -= dt;
    this.toasts = this.toasts.filter((t) => t.life > 0);

    if (this.phase !== 'play' || this.paused) return;

    const p = this.player;
    if (p.swingT > 0) p.swingT -= dt;
    if (p.swingCd > 0) p.swingCd -= dt;
    if (p.gatherT > 0) p.gatherT -= dt;
    if (p.fishCd > 0) p.fishCd -= dt;

    // Movement.
    let mx = 0;
    let my = 0;
    if (this.keys['w'] || this.keys['arrowup']) my -= 1;
    if (this.keys['s'] || this.keys['arrowdown']) my += 1;
    if (this.keys['a'] || this.keys['arrowleft']) mx -= 1;
    if (this.keys['d'] || this.keys['arrowright']) mx += 1;
    p.moving = mx !== 0 || my !== 0;
    if (p.moving) {
      const len = Math.hypot(mx, my);
      const speed = 205;
      let nx = p.x + (mx / len) * speed * dt;
      let ny = p.y + (my / len) * speed * dt;
      p.face = Math.atan2(my, mx);
      // Solid trees and rocks push the player out.
      for (const t of this.world.trees) {
        const d = dist(nx, ny, t.x, t.y);
        if (d < 26) {
          const a = angleTo(t.x, t.y, nx, ny);
          nx = t.x + Math.cos(a) * 26;
          ny = t.y + Math.sin(a) * 26;
        }
      }
      for (const r of this.world.rocks) {
        const d = dist(nx, ny, r.x, r.y);
        if (d < 30 * r.size) {
          const a = angleTo(r.x, r.y, nx, ny);
          nx = r.x + Math.cos(a) * 30 * r.size;
          ny = r.y + Math.sin(a) * 30 * r.size;
        }
      }
      if (onIsland(this.world, nx, ny, 55) && !isWater(this.world, nx, ny)) {
        p.x = nx;
        p.y = ny;
      } else if (onIsland(this.world, nx, p.y, 55) && !isWater(this.world, nx, p.y)) {
        p.x = nx;
      } else if (onIsland(this.world, p.x, ny, 55) && !isWater(this.world, p.x, ny)) {
        p.y = ny;
      }
    }

    // Pick up dropped meat by walking over it.
    for (let i = this.meats.length - 1; i >= 0; i--) {
      const m = this.meats[i];
      m.t += dt;
      if (dist(p.x, p.y, m.x, m.y) < 34) {
        p.inv.meat += 2;
        this.sfx.pickup();
        this.toast('+2 Raw Meat — cook it at a campfire (C)');
        this.meats.splice(i, 1);
      } else if (m.t > 60) {
        this.meats.splice(i, 1);
      }
    }

    // Berry bushes regrow.
    for (const b of this.world.bushes) {
      if (b.berries === 0 && b.regrow !== undefined) {
        b.regrow -= dt;
        if (b.regrow <= 0) {
          b.berries = 3;
          b.regrow = undefined;
        }
      }
    }

    // Clock.
    const prevTime = this.timeOfDay;
    this.timeOfDay += (24 / DAY_SECONDS) * dt;
    if (this.timeOfDay >= 24) {
      this.timeOfDay -= 24;
      this.day += 1;
      this.onDawn();
    }
    const dl = daylightFactor(this.timeOfDay);
    const isNight = dl < 0.25;

    // Hunger and thirst drain; starving or parched costs health.
    p.hunger = clamp(p.hunger - (100 / 240) * dt, 0, 100);
    p.thirst = clamp(p.thirst - (100 / 180) * dt, 0, 100);
    if (p.hunger <= 0) p.hp -= 2 * dt;
    if (p.thirst <= 0) p.hp -= 2.5 * dt;

    // Cold at night unless warmed by fire, torch or shelter.
    const nearFire = this.structures.some(
      (s) => (s.kind === 'campfire' || s.kind === 'beacon') && s.lit && dist(p.x, p.y, s.x, s.y) < 190,
    );
    const nearShelter = this.structures.some((s) => s.kind === 'shelter' && dist(p.x, p.y, s.x, s.y) < 150);
    if (isNight) {
      if (nearShelter) {
        p.hp = clamp(p.hp + 2.2 * dt, 0, 100);
      } else if (!nearFire && !p.hasTorch) {
        p.hp -= 1.4 * dt;
        if (!this.coldWarned) {
          this.coldWarned = true;
          this.toast('Freezing! Get to a fire, a shelter, or carry a torch');
        }
      }
    } else {
      this.coldWarned = false;
      if (nearFire) p.hp = clamp(p.hp + 0.8 * dt, 0, 100);
    }

    // Creatures: spawn the night's wraiths at dusk, hunt, bite.
    if (prevTime < 18 && this.timeOfDay >= 18) {
      this.toast('Night falls — the wraiths are rising…');
      spawnCreatures(this.world, this.day, true, this.rng, this.creatures);
    }
    const events = [];
    updateCreatures(this.creatures, dt, p, this.world, p.hasTorch, this.structures, this.rng, events);
    for (const ev of events) {
      if (ev.type === 'bite') {
        p.hp -= ev.damage;
        this.sfx.hurt();
        this.toast(ev.from.kind === 'wraith' ? 'A wraith claws you! −12 HP' : 'Bitten by a wolf! −8 HP');
      } else if (ev.type === 'howl') {
        this.sfx.howl();
      }
    }
    // Prune long-dead creatures.
    this.creatures = this.creatures.filter((c) => !c.dead || c.deathT < 1.2);

    // Context hint.
    this.hint = this.computeHint();

    // Death.
    if (p.hp <= 0) {
      p.hp = 0;
      this.phase = 'dead';
      this.sfx.lose();
    }

    this.updateCamera();
  }

  onDawn() {
    const beaconLit = this.structures.some((s) => s.kind === 'beacon' && s.lit);
    if (this.day >= 5 && beaconLit) {
      this.phase = 'won';
      // A rescue boat beaches itself at dawn.
      this.boat = { x: this.world.cx + this.world.rx - 130, y: this.world.cy + 60 };
      this.sfx.win();
      return;
    }
    if (this.day >= 5) {
      this.toast('Day 5 — the beacon is still unlit. Build it (5)!');
    } else {
      this.toast(`Day ${this.day} dawns — ${5 - this.day} day${5 - this.day === 1 ? '' : 's'} to survive`);
    }
    spawnCreatures(this.world, this.day, false, this.rng, this.creatures);
  }

  computeHint() {
    const p = this.player;
    if (this.phase !== 'play') return '';
    const target = this.nearestGatherable();
    if (target) {
      if (target.kind === 'tree') return 'E — Chop wood';
      if (target.kind === 'rock') return 'E — Mine stone';
      if (target.kind === 'bush') return 'E — Pick berries';
      if (target.kind === 'driftwood') return 'E — Gather driftwood';
      if (target.kind === 'pond') return 'E — Fish   ·   F — Drink';
    }
    const nearFire = this.structures.some(
      (s) => s.kind === 'campfire' && s.lit && dist(p.x, p.y, s.x, s.y) < 130,
    );
    if (nearFire && p.inv.meat > 0) return 'C — Cook your meat';
    const nearCreature = this.creatures.some(
      (c) => !c.dead && dist(p.x, p.y, c.x, c.y) < 200,
    );
    if (nearCreature) return 'Space — Attack!';
    return '';
  }

  updateCamera() {
    const p = this.player;
    this.camera.x = clamp(p.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
    this.camera.y = clamp(p.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
  }

  // ---------------- deterministic screenshot scenes ----------------
  // ?shot=start|gather|night|rescue — each one sets the whole state by hand
  // so the screenshot is the same on every run.

  setupShot(name) {
    this.reset();
    this.phase = 'play';
    const p = this.player;
    const w = this.world;
    if (name === 'start') {
      this.day = 1;
      this.timeOfDay = 9.0;
      p.x = w.spawn.x;
      p.y = w.spawn.y;
      p.face = -Math.PI / 2;
      this.creatures = [makeCreature('wolf', w.spawn.x + 330, w.spawn.y - 120, this.rng)];
      this.updateCamera();
    } else if (name === 'gather') {
      this.day = 2;
      this.timeOfDay = 15.5;
      p.x = w.spawn.x;
      p.y = w.spawn.y;
      p.face = 0.4;
      p.inv = { wood: 12, stone: 8, berry: 6, meat: 2, cooked: 1, fish: 1 };
      p.swingT = 0.16;
      this.structures = [
        { kind: 'campfire', x: p.x + 150, y: p.y + 60, lit: true },
        { kind: 'shelter', x: p.x - 190, y: p.y + 90, lit: false },
      ];
      // A tree right in front of the axe, and a wolf watching from the east.
      this.creatures = [makeCreature('wolf', p.x + 420, p.y - 60, this.rng)];
      this.creatures[0].face = Math.PI;
      this.toast('Campfire lit — warmth, light, and a place to cook');
      this.updateObjective();
      this.updateCamera();
    } else if (name === 'night') {
      this.day = 3;
      this.timeOfDay = 23.0;
      p.x = w.spawn.x;
      p.y = w.spawn.y;
      p.face = -2.2;
      p.hasTorch = true;
      p.hasSpear = true;
      p.hp = 72;
      p.hunger = 64;
      p.thirst = 58;
      p.inv = { wood: 9, stone: 6, berry: 4, meat: 3, cooked: 2, fish: 0 };
      this.structures = [
        { kind: 'campfire', x: p.x + 130, y: p.y + 70, lit: true },
        { kind: 'shelter', x: p.x - 180, y: p.y + 80, lit: false },
        { kind: 'beacon', x: p.x + 300, y: p.y - 190, lit: false },
      ];
      this.creatures = [
        makeCreature('wraith', p.x + 260, p.y - 140, this.rng),
        makeCreature('wraith', p.x - 260, p.y - 190, this.rng),
        makeCreature('wolf', p.x + 380, p.y + 120, this.rng),
      ];
      for (const c of this.creatures) c.state = 'chase';
      this.toast('Night falls — the wraiths are rising…');
      this.objective = 'The beacon stands unlit — survive the night, then light it';
      this.updateCamera();
    } else if (name === 'rescue') {
      this.day = 5;
      this.timeOfDay = 6.4;
      // Down on the south-east shore, where the rescue boat can beach.
      p.x = 2050;
      p.y = 1150;
      p.face = 0.9;
      p.hasTorch = true;
      p.hasSpear = true;
      p.inv = { wood: 4, stone: 2, berry: 3, meat: 0, cooked: 2, fish: 1 };
      this.stats = { wood: 41, stone: 26, berries: 14, kills: 4 };
      this.structures = [
        { kind: 'campfire', x: p.x + 140, y: p.y + 80, lit: true },
        { kind: 'shelter', x: p.x - 170, y: p.y + 130, lit: false },
        { kind: 'beacon', x: p.x - 160, y: p.y - 140, lit: true },
      ];
      this.boat = { x: 2380, y: 1280 };
      this.phase = 'won';
      this.updateObjective();
      this.updateCamera();
    }
  }
}
