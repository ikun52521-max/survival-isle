// The island of Survival Isle: one ellipse of grass ringed by sand, a
// freshwater pond, clusters of pine and palm trees, boulders, berry bushes
// and driftwood. Everything is placed once from the seeded RNG, so the
// island never changes between runs.

import { clamp, dist } from './rng.js';

export const WORLD_W = 2600;
export const WORLD_H = 1900;

export function buildWorld(rng) {
  const cx = WORLD_W / 2;
  const cy = WORLD_H / 2;
  const rx = 1180;
  const ry = 830;

  const pond = { x: cx + 430, y: cy - 260, r: 165 };
  const spawn = { x: cx - 120, y: cy + 90 };

  const trees = [];
  const rocks = [];
  const bushes = [];
  const flowers = [];

  function onLand(x, y, margin) {
    const nx = (x - cx) / (rx - margin);
    const ny = (y - cy) / (ry - margin);
    if (nx * nx + ny * ny > 1) return false;
    if (dist(x, y, pond.x, pond.y) < pond.r + 55) return false;
    return true;
  }

  // Pine groves in the north-west, palms near the shore.
  const groves = [
    { x: cx - 620, y: cy - 420, r: 300, kind: 'pine', n: 26 },
    { x: cx - 150, y: cy - 520, r: 260, kind: 'pine', n: 20 },
    { x: cx + 620, y: cy + 380, r: 280, kind: 'pine', n: 18 },
    { x: cx - 700, y: cy + 420, r: 240, kind: 'palm', n: 12 },
    { x: cx + 760, y: cy - 120, r: 220, kind: 'palm', n: 10 },
    { x: cx + 180, y: cy + 480, r: 240, kind: 'palm', n: 12 },
  ];
  for (const g of groves) {
    for (let i = 0; i < g.n; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * g.r;
      const x = g.x + Math.cos(a) * d;
      const y = g.y + Math.sin(a) * d;
      if (!onLand(x, y, 90)) continue;
      if (dist(x, y, spawn.x, spawn.y) < 120) continue;
      trees.push({ x, y, kind: g.kind, size: rng.range(0.85, 1.35), hp: 3, sway: rng.range(0, Math.PI * 2) });
    }
  }
  // A few lone trees scattered elsewhere.
  for (let i = 0; i < 26; i++) {
    const x = rng.range(140, WORLD_W - 140);
    const y = rng.range(140, WORLD_H - 140);
    if (!onLand(x, y, 110)) continue;
    if (dist(x, y, spawn.x, spawn.y) < 150) continue;
    trees.push({ x, y, kind: rng.pick(['pine', 'pine', 'palm']), size: rng.range(0.8, 1.25), hp: 3, sway: rng.range(0, Math.PI * 2) });
  }

  for (let i = 0; i < 34; i++) {
    const x = rng.range(120, WORLD_W - 120);
    const y = rng.range(120, WORLD_H - 120);
    if (!onLand(x, y, 70)) continue;
    if (dist(x, y, spawn.x, spawn.y) < 130) continue;
    rocks.push({ x, y, size: rng.range(0.7, 1.5), hp: 3 });
  }

  for (let i = 0; i < 22; i++) {
    const x = rng.range(140, WORLD_W - 140);
    const y = rng.range(140, WORLD_H - 140);
    if (!onLand(x, y, 100)) continue;
    if (dist(x, y, spawn.x, spawn.y) < 140) continue;
    bushes.push({ x, y, size: rng.range(0.9, 1.3), berries: 3 });
  }

  for (let i = 0; i < 90; i++) {
    const x = rng.range(120, WORLD_W - 120);
    const y = rng.range(120, WORLD_H - 120);
    if (!onLand(x, y, 60)) continue;
    flowers.push({ x, y, hue: rng.pick(['#e8e36a', '#e87ab0', '#ffffff', '#ff9d5c']), size: rng.range(2, 4) });
  }

  // Driftwood on the beach: free wood for the first campfire.
  const driftwood = [];
  for (let i = 0; i < 6; i++) {
    const a = rng.range(0, Math.PI * 2);
    const x = cx + Math.cos(a) * (rx - rng.range(30, 80));
    const y = cy + Math.sin(a) * (ry - rng.range(30, 80));
    driftwood.push({ x, y, taken: false });
  }

  return { cx, cy, rx, ry, pond, spawn, trees, rocks, bushes, flowers, driftwood };
}

export function isWater(world, x, y) {
  return dist(x, y, world.pond.x, world.pond.y) < world.pond.r;
}

export function onIsland(world, x, y, margin = 40) {
  const nx = (x - world.cx) / (world.rx - margin);
  const ny = (y - world.cy) / (world.ry - margin);
  return nx * nx + ny * ny <= 1;
}

export function beachDepth(world, x, y) {
  // 0 = deep inland, 1 = at the waterline. Used to tint the sand.
  const nx = (x - world.cx) / world.rx;
  const ny = (y - world.cy) / world.ry;
  return clamp(Math.sqrt(nx * nx + ny * ny), 0, 1);
}
