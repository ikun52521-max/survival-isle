// The creatures of Survival Isle: grey wolves that hunt by day and night,
// and pale night-wraiths that rise after dark. Both chase the player when
// close, strike on contact, and can be driven off or killed with the axe
// or the spear. A kill leaves raw meat behind.

import { angleTo, clamp, dist } from './rng.js';
import { isWater, onIsland } from './world.js';

export function makeCreature(kind, x, y, rng) {
  const base = {
    kind,
    x,
    y,
    hp: kind === 'wraith' ? 30 : 25,
    maxHp: kind === 'wraith' ? 30 : 25,
    speed: kind === 'wraith' ? 118 : 96,
    damage: kind === 'wraith' ? 12 : 8,
    radius: kind === 'wraith' ? 20 : 18,
    state: 'wander',
    wanderA: rng.range(0, Math.PI * 2),
    wanderT: rng.range(1, 3),
    attackCd: 0,
    flash: 0,
    dead: false,
    deathT: 0,
    howlT: rng.range(4, 14),
  };
  return base;
}

export function spawnCreatures(world, day, isNight, rng, list) {
  const wantWolves = Math.min(2 + day, 6);
  const wantWraiths = isNight ? Math.min(1 + day, 5) : 0;
  const wolves = list.filter((c) => c.kind === 'wolf' && !c.dead).length;
  const wraiths = list.filter((c) => c.kind === 'wraith' && !c.dead).length;
  for (let i = wolves; i < wantWolves; i++) {
    const p = farPoint(world, rng);
    list.push(makeCreature('wolf', p.x, p.y, rng));
  }
  for (let i = wraiths; i < wantWraiths; i++) {
    const p = farPoint(world, rng);
    list.push(makeCreature('wraith', p.x, p.y, rng));
  }
}

function farPoint(world, rng) {
  for (let tries = 0; tries < 40; tries++) {
    const x = rng.range(160, 2440);
    const y = rng.range(160, 1740);
    if (!onIsland(world, x, y, 130)) continue;
    if (isWater(world, x, y)) continue;
    return { x, y };
  }
  return { x: world.cx + 500, y: world.cy };
}

export function updateCreatures(list, dt, player, world, hasTorch, structures, rng, events) {
  const px = player.x;
  const py = player.y;
  for (const c of list) {
    if (c.dead) {
      c.deathT += dt;
      continue;
    }
    if (c.flash > 0) c.flash -= dt;
    if (c.attackCd > 0) c.attackCd -= dt;
    c.howlT -= dt;
    if (c.howlT <= 0) {
      c.howlT = rng.range(9, 20);
      if (dist(c.x, c.y, px, py) < 700) events.push({ type: 'howl', kind: c.kind });
    }

    const d = dist(c.x, c.y, px, py);
    const torchScare = hasTorch && c.kind === 'wolf' && d < 150;
    const nearFire = structures.some(
      (s) => (s.kind === 'campfire' || s.kind === 'beacon') && s.lit && dist(c.x, c.y, s.x, s.y) < 170,
    );
    const aggroRange = c.kind === 'wraith' ? 420 : 300;

    if (!torchScare && !nearFire && d < aggroRange) {
      c.state = 'chase';
    } else if (d > aggroRange + 140) {
      c.state = 'wander';
    }

    let mx = 0;
    let my = 0;
    if (c.state === 'chase') {
      const a = angleTo(c.x, c.y, px, py);
      const sp = c.speed * (c.kind === 'wraith' ? 1 : 1);
      mx = Math.cos(a) * sp;
      my = Math.sin(a) * sp;
      c.face = a;
      if (d < c.radius + player.radius + 6 && c.attackCd <= 0) {
        c.attackCd = 1.1;
        events.push({ type: 'bite', damage: c.damage, from: c });
      }
    } else {
      c.wanderT -= dt;
      if (c.wanderT <= 0) {
        c.wanderT = rng.range(2, 5);
        c.wanderA = rng.range(0, Math.PI * 2);
      }
      mx = Math.cos(c.wanderA) * c.speed * 0.32;
      my = Math.sin(c.wanderA) * c.speed * 0.32;
      c.face = c.wanderA;
    }

    let nx = c.x + mx * dt;
    let ny = c.y + my * dt;
    if (!onIsland(world, nx, ny, 60) || isWater(world, nx, ny)) {
      // Slide along the shore instead of walking into the sea.
      if (onIsland(world, c.x + mx * dt, c.y, 60) && !isWater(world, c.x + mx * dt, c.y)) ny = c.y;
      else if (onIsland(world, c.x, c.y + my * dt, 60) && !isWater(world, c.x, c.y + my * dt)) nx = c.x;
      else {
        nx = c.x;
        ny = c.y;
        c.wanderA += Math.PI / 2;
      }
    }
    c.x = clamp(nx, 40, 2560);
    c.y = clamp(ny, 40, 1860);
  }
}

// The player's swing: hurt every creature inside the arc in front of them.
export function swingAt(list, px, py, face, reach, damage, events) {
  let hits = 0;
  for (const c of list) {
    if (c.dead) continue;
    const d = dist(px, py, c.x, c.y);
    if (d > reach + c.radius) continue;
    const a = angleTo(px, py, c.x, c.y);
    let diff = a - face;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.1) continue;
    c.hp -= damage;
    c.flash = 0.18;
    // Knock the creature back a little.
    c.x += Math.cos(a) * 26;
    c.y += Math.sin(a) * 26;
    hits++;
    events.push({ type: 'hit', kind: c.kind });
    if (c.hp <= 0) {
      c.dead = true;
      c.deathT = 0;
      events.push({ type: 'kill', kind: c.kind, x: c.x, y: c.y });
    }
  }
  return hits;
}
