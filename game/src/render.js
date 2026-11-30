// All canvas drawing for Survival Isle: the island, the pond, trees and
// rocks, the player, the creatures, the campfire light, the night itself,
// and the HUD — health, hunger and thirst bars, the day clock, the pack
// and the crafting bar — drawn in the same flat, warm art as the world.

import { clamp } from './rng.js';
import { beachDepth, isWater } from './world.js';
import { ITEM_NAMES, RECIPES, costText } from './craft.js';

const VIEW_W = 1280;
const VIEW_H = 800;

export function daylightFactor(timeOfDay) {
  // timeOfDay in hours 0..24. 1 = full day, 0 = deep night.
  // Day 06:00–18:00, dawn/dusk ramps of one hour each side.
  const t = timeOfDay;
  if (t >= 7 && t < 17) return 1;
  if (t >= 18 || t < 5) return 0;
  if (t >= 5 && t < 7) return (t - 5) / 2;
  return 1 - (t - 17) / 1; // 17:00–18:00 dusk
}

function skyTint(daylight) {
  // Returns the overlay colour + alpha for the time of day.
  if (daylight > 0.85) return null;
  const a = (0.85 - daylight) * 0.62;
  return `rgba(8, 12, 42, ${a.toFixed(3)})`;
}

export function drawGame(ctx, g) {
  const cam = g.camera;
  const dl = daylightFactor(g.timeOfDay);
  ctx.save();
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  // ---- ground: sea, sand ring, grass ----
  const sea = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
  sea.addColorStop(0, '#2f7fae');
  sea.addColorStop(1, '#256b96');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawIsland(ctx, g, cam, dl);

  // ---- world objects, sorted by y so nearer things overlap farther ones ----
  const drawables = [];
  for (const t of g.world.trees) drawables.push({ y: t.y, f: () => drawTree(ctx, t, cam, g.time) });
  for (const r of g.world.rocks) drawables.push({ y: r.y, f: () => drawRock(ctx, r, cam) });
  for (const b of g.world.bushes) drawables.push({ y: b.y, f: () => drawBush(ctx, b, cam) });
  for (const d of g.world.driftwood) if (!d.taken) drawables.push({ y: d.y, f: () => drawDriftwood(ctx, d, cam) });
  for (const s of g.structures) drawables.push({ y: s.y, f: () => drawStructure(ctx, s, cam, g.time) });
  for (const m of g.meats) drawables.push({ y: m.y, f: () => drawMeat(ctx, m, cam) });
  if (g.boat) drawables.push({ y: g.boat.y, f: () => drawBoat(ctx, g.boat, cam, g.time) });
  for (const c of g.creatures) drawables.push({ y: c.y, f: () => drawCreature(ctx, c, cam) });
  drawables.push({ y: g.player.y + 1, f: () => drawPlayer(ctx, g) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.f();

  // ---- swing arc ----
  if (g.player.swingT > 0) drawSwing(ctx, g);

  // ---- night: darkness, then light pools ----
  const tint = skyTint(dl);
  if (tint) {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawLights(ctx, g, cam, dl);
    drawStars(ctx, g, dl);
    drawMoon(ctx, g, dl);
  } else {
    drawSun(ctx, g);
  }

  // ---- weather: drifting cloud shadows by day, fireflies by night ----
  drawCloudShadows(ctx, g, dl);
  if (dl < 0.4) drawFireflies(ctx, g);

  ctx.restore();

  // ---- HUD (screen space) ----
  drawHud(ctx, g, dl);
  if (g.phase === 'title') drawTitle(ctx, g);
  if (g.phase === 'dead') drawEndScreen(ctx, g, false);
  if (g.phase === 'won') drawEndScreen(ctx, g, true);
  if (g.paused && g.phase === 'play') drawPaused(ctx);
}

function toScreen(cam, x, y) {
  return [x - cam.x, y - cam.y];
}

function drawIsland(ctx, g, cam, dl) {
  const w = g.world;
  // Sand ellipse, then grass ellipse, then pond — all in screen space.
  const [scx, scy] = toScreen(cam, w.cx, w.cy);
  ctx.fillStyle = '#e3cd8f';
  ctx.beginPath();
  ctx.ellipse(scx, scy, w.rx, w.ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sand speckle near the shore.
  ctx.fillStyle = 'rgba(190, 160, 100, 0.5)';
  for (const f of g.sandDots) {
    const [x, y] = toScreen(cam, f.x, f.y);
    if (x < -10 || x > VIEW_W + 10 || y < -10 || y > VIEW_H + 10) continue;
    ctx.fillRect(x, y, 3, 2);
  }

  const grass = ctx.createRadialGradient(scx, scy, 80, scx, scy, w.rx);
  grass.addColorStop(0, '#7fae4e');
  grass.addColorStop(0.75, '#6d9c42');
  grass.addColorStop(1, '#5d8a38');
  ctx.fillStyle = grass;
  ctx.beginPath();
  ctx.ellipse(scx, scy, w.rx - 55, w.ry - 45, 0, 0, Math.PI * 2);
  ctx.fill();

  // Grass tufts.
  ctx.strokeStyle = 'rgba(70, 110, 40, 0.55)';
  ctx.lineWidth = 2;
  for (const f of g.grassTufts) {
    const [x, y] = toScreen(cam, f.x, f.y);
    if (x < -10 || x > VIEW_W + 10 || y < -10 || y > VIEW_H + 10) continue;
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x - 5, y - 7);
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - 8);
    ctx.moveTo(x + 4, y);
    ctx.lineTo(x + 5, y - 7);
    ctx.stroke();
  }

  // Flowers.
  for (const f of w.flowers) {
    const [x, y] = toScreen(cam, f.x, f.y);
    if (x < -6 || x > VIEW_W + 6 || y < -6 || y > VIEW_H + 6) continue;
    ctx.fillStyle = f.hue;
    ctx.beginPath();
    ctx.arc(x, y, f.size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pond.
  const [px, py] = toScreen(cam, w.pond.x, w.pond.y);
  const pondGrad = ctx.createRadialGradient(px, py, 10, px, py, w.pond.r);
  pondGrad.addColorStop(0, '#5fb3d9');
  pondGrad.addColorStop(1, '#3a8ab5');
  ctx.fillStyle = pondGrad;
  ctx.beginPath();
  ctx.ellipse(px, py, w.pond.r, w.pond.r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(px, py, w.pond.r - 8, (w.pond.r - 8) * 0.78, 0, 0.4, Math.PI * 0.9);
  ctx.stroke();
  // Reeds at the pond edge.
  ctx.strokeStyle = '#4d7a35';
  ctx.lineWidth = 3;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = px + Math.cos(a) * w.pond.r * 0.98;
    const y = py + Math.sin(a) * w.pond.r * 0.76;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (i % 2 ? 3 : -3), y - 16);
    ctx.stroke();
  }
  void beachDepth;
  void isWater;
  void dl;
}

function drawTree(ctx, t, cam, time) {
  const [x, y] = toScreen(cam, t.x, t.y);
  if (x < -90 || x > VIEW_W + 90 || y < -140 || y > VIEW_H + 90) return;
  const sway = Math.sin(time * 0.9 + t.sway) * 2.5;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 6, y + 4, 26 * t.size, 9 * t.size, 0, 0, Math.PI * 2);
  ctx.fill();
  // Trunk.
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(x - 5 * t.size, y - 26 * t.size, 10 * t.size, 28 * t.size);
  if (t.kind === 'pine') {
    ctx.fillStyle = '#2f6b34';
    for (let i = 0; i < 3; i++) {
      const wdt = (52 - i * 13) * t.size;
      const top = y - (30 + i * 26) * t.size;
      ctx.beginPath();
      ctx.moveTo(x + sway * (i + 1) * 0.4 - wdt / 2, top + 30 * t.size);
      ctx.lineTo(x + sway * (i + 1) * 0.4, top);
      ctx.lineTo(x + sway * (i + 1) * 0.4 + wdt / 2, top + 30 * t.size);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#3a7d3f';
    ctx.beginPath();
    ctx.moveTo(x + sway * 1.2 - 13 * t.size, y - 46 * t.size);
    ctx.lineTo(x + sway * 1.2, y - 78 * t.size);
    ctx.lineTo(x + sway * 1.2 + 13 * t.size, y - 46 * t.size);
    ctx.closePath();
    ctx.fill();
  } else {
    // Palm: curved trunk, five fronds.
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 9 * t.size;
    ctx.beginPath();
    ctx.moveTo(x, y + 2);
    ctx.quadraticCurveTo(x + 12 * t.size, y - 40 * t.size, x + 26 * t.size, y - 62 * t.size);
    ctx.stroke();
    const topX = x + 26 * t.size;
    const topY = y - 62 * t.size;
    ctx.strokeStyle = '#3f8f3a';
    ctx.lineWidth = 6 * t.size;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(a) * 34 * t.size,
        topY + Math.sin(a) * 30 * t.size - 6,
        topX + Math.cos(a) * 52 * t.size,
        topY + Math.sin(a) * 44 * t.size + 14,
      );
      ctx.stroke();
    }
    ctx.fillStyle = '#8a5a2e';
    ctx.beginPath();
    ctx.arc(topX - 6, topY + 4, 6 * t.size, 0, Math.PI * 2);
    ctx.arc(topX + 6, topY + 6, 5 * t.size, 0, Math.PI * 2);
    ctx.fill();
  }
  // Chop marks when hurt.
  if (t.hp < 3) {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(x - 8, y - 18, 4, 10);
    ctx.fillRect(x + 3, y - 14, 4, 8);
  }
}

function drawRock(ctx, r, cam) {
  const [x, y] = toScreen(cam, r.x, r.y);
  if (x < -60 || x > VIEW_W + 60 || y < -60 || y > VIEW_H + 60) return;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 5, 26 * r.size, 9 * r.size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8d8d94';
  ctx.beginPath();
  ctx.moveTo(x - 24 * r.size, y + 4);
  ctx.lineTo(x - 12 * r.size, y - 22 * r.size);
  ctx.lineTo(x + 10 * r.size, y - 26 * r.size);
  ctx.lineTo(x + 26 * r.size, y + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a9a9b0';
  ctx.beginPath();
  ctx.moveTo(x - 12 * r.size, y - 22 * r.size);
  ctx.lineTo(x + 10 * r.size, y - 26 * r.size);
  ctx.lineTo(x + 4 * r.size, y - 6 * r.size);
  ctx.closePath();
  ctx.fill();
  if (r.hp < 3) {
    ctx.strokeStyle = '#e8dcc0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 6, y - 14);
    ctx.lineTo(x + 2, y - 4);
    ctx.moveTo(x + 8, y - 18);
    ctx.lineTo(x + 4, y - 8);
    ctx.stroke();
  }
}

function drawBush(ctx, b, cam) {
  const [x, y] = toScreen(cam, b.x, b.y);
  if (x < -50 || x > VIEW_W + 50 || y < -50 || y > VIEW_H + 50) return;
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.ellipse(x, y + 4, 24 * b.size, 8 * b.size, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f7d33';
  ctx.beginPath();
  ctx.arc(x - 12 * b.size, y - 6, 13 * b.size, 0, Math.PI * 2);
  ctx.arc(x + 10 * b.size, y - 8, 14 * b.size, 0, Math.PI * 2);
  ctx.arc(x, y - 16, 15 * b.size, 0, Math.PI * 2);
  ctx.fill();
  if (b.berries > 0) {
    ctx.fillStyle = '#d63a4e';
    for (let i = 0; i < b.berries; i++) {
      const bx = x - 12 + i * 11;
      const by = y - 14 + (i % 2) * 8;
      ctx.beginPath();
      ctx.arc(bx, by, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawDriftwood(ctx, d, cam) {
  const [x, y] = toScreen(cam, d.x, d.y);
  if (x < -40 || x > VIEW_W + 40 || y < -40 || y > VIEW_H + 40) return;
  ctx.strokeStyle = '#8a6a42';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 18, y + 4);
  ctx.lineTo(x + 18, y - 6);
  ctx.stroke();
  ctx.strokeStyle = '#a5825a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 8, y - 2);
  ctx.lineTo(x + 6, y - 10);
  ctx.stroke();
}

function drawStructure(ctx, s, cam, time) {
  const [x, y] = toScreen(cam, s.x, s.y);
  if (x < -120 || x > VIEW_W + 120 || y < -120 || y > VIEW_H + 120) return;
  if (s.kind === 'campfire') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 8, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7d7d84';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 24, y + Math.sin(a) * 8, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 18, y - 4);
    ctx.lineTo(x + 18, y - 12);
    ctx.moveTo(x + 18, y - 4);
    ctx.lineTo(x - 18, y - 12);
    ctx.stroke();
    if (s.lit) {
      const flick = Math.sin(time * 9 + s.x) * 3 + Math.sin(time * 13) * 2;
      ctx.fillStyle = '#ff9d2e';
      ctx.beginPath();
      ctx.moveTo(x - 12, y - 8);
      ctx.quadraticCurveTo(x - 14, y - 30 - flick, x, y - 42 - flick);
      ctx.quadraticCurveTo(x + 14, y - 30 - flick, x + 12, y - 8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(x - 7, y - 8);
      ctx.quadraticCurveTo(x - 8, y - 24 - flick, x, y - 32 - flick);
      ctx.quadraticCurveTo(x + 8, y - 24 - flick, x + 7, y - 8);
      ctx.closePath();
      ctx.fill();
    }
  } else if (s.kind === 'shelter') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 52, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a6a42';
    ctx.beginPath();
    ctx.moveTo(x - 46, y + 8);
    ctx.lineTo(x, y - 52);
    ctx.lineTo(x + 46, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#a5825a';
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 8);
    ctx.lineTo(x, y - 38);
    ctx.lineTo(x + 34, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4020';
    ctx.beginPath();
    ctx.moveTo(x - 14, y + 8);
    ctx.lineTo(x, y - 22);
    ctx.lineTo(x + 14, y + 8);
    ctx.closePath();
    ctx.fill();
  } else if (s.kind === 'beacon') {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 10, 44, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6d6d74';
    ctx.beginPath();
    ctx.moveTo(x - 30, y + 8);
    ctx.lineTo(x - 18, y - 18);
    ctx.lineTo(x + 18, y - 18);
    ctx.lineTo(x + 30, y + 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 16, y - 16);
      ctx.lineTo(x - i * 8, y - 44);
      ctx.stroke();
    }
    if (s.lit) {
      const flick = Math.sin(time * 8) * 4;
      ctx.fillStyle = '#ff8c1a';
      ctx.beginPath();
      ctx.moveTo(x - 16, y - 40);
      ctx.quadraticCurveTo(x - 20, y - 78 - flick, x, y - 96 - flick);
      ctx.quadraticCurveTo(x + 20, y - 78 - flick, x + 16, y - 40);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 40);
      ctx.quadraticCurveTo(x - 10, y - 64 - flick, x, y - 76 - flick);
      ctx.quadraticCurveTo(x + 10, y - 64 - flick, x + 9, y - 40);
      ctx.closePath();
      ctx.fill();
      // Smoke column.
      ctx.fillStyle = 'rgba(200,200,200,0.35)';
      for (let i = 0; i < 4; i++) {
        const sy = y - 110 - i * 26 - ((time * 12 + i * 30) % 26);
        const sx = x + Math.sin(time + i * 2) * 8 + i * 3;
        ctx.beginPath();
        ctx.arc(sx, sy, 9 + i * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawBoat(ctx, boat, cam, time) {
  const [x, y] = toScreen(cam, boat.x, boat.y);
  if (x < -120 || x > VIEW_W + 120 || y < -80 || y > VIEW_H + 80) return;
  const bob = Math.sin(time * 1.4) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  // Hull.
  ctx.fillStyle = '#8a5a2e';
  ctx.beginPath();
  ctx.moveTo(-52, 0);
  ctx.quadraticCurveTo(0, 26, 52, 0);
  ctx.lineTo(40, -14);
  ctx.lineTo(-40, -14);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a5713d';
  ctx.fillRect(-40, -14, 80, 6);
  // Mast + sail.
  ctx.strokeStyle = '#6d4520';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.lineTo(0, -72);
  ctx.stroke();
  ctx.fillStyle = '#f2e6c8';
  ctx.beginPath();
  ctx.moveTo(0, -70);
  ctx.quadraticCurveTo(34, -48, 2, -22);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d63a4e';
  ctx.beginPath();
  ctx.moveTo(0, -70);
  ctx.lineTo(14, -64);
  ctx.lineTo(0, -58);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMeat(ctx, m, cam) {
  const [x, y] = toScreen(cam, m.x, m.y);
  if (x < -30 || x > VIEW_W + 30 || y < -30 || y > VIEW_H + 30) return;
  const bob = Math.sin(m.t * 4) * 2;
  ctx.fillStyle = '#c25a5a';
  ctx.beginPath();
  ctx.ellipse(x, y + bob, 13, 9, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 10, y + bob - 4);
  ctx.lineTo(x + 18, y + bob - 10);
  ctx.stroke();
}

function drawCreature(ctx, c, cam) {
  const [x, y] = toScreen(cam, c.x, c.y);
  if (x < -80 || x > VIEW_W + 80 || y < -80 || y > VIEW_H + 80) return;
  const alpha = c.dead ? clamp(1 - c.deathT * 1.4, 0, 1) : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (c.dead) {
    ctx.translate(x, y);
    ctx.rotate(1.35);
  } else {
    ctx.translate(x, y);
  }
  if (c.kind === 'wraith') {
    // Pale drifting wraith with a tattered cloak and hollow eyes.
    const hover = c.dead ? 0 : Math.sin(c.x * 0.05 + c.y * 0.05) * 3;
    ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#cfd6e8';
    ctx.beginPath();
    ctx.moveTo(0, -34 + hover);
    ctx.quadraticCurveTo(20, -20 + hover, 16, 6 + hover);
    ctx.lineTo(8, -2 + hover);
    ctx.lineTo(0, 8 + hover);
    ctx.lineTo(-8, -2 + hover);
    ctx.lineTo(-16, 6 + hover);
    ctx.quadraticCurveTo(-20, -20 + hover, 0, -34 + hover);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1a1a2e';
    ctx.beginPath();
    ctx.arc(-6, -20 + hover, 3.4, 0, Math.PI * 2);
    ctx.arc(6, -20 + hover, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7ef0ff';
    ctx.beginPath();
    ctx.arc(-6, -20 + hover, 1.4, 0, Math.PI * 2);
    ctx.arc(6, -20 + hover, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Grey wolf, facing left or right by its travel direction.
    const dir = Math.cos(c.face ?? 0) >= 0 ? 1 : -1;
    ctx.scale(dir, 1);
    ctx.fillStyle = c.flash > 0 ? '#ffffff' : '#6f6f78';
    // Tail.
    ctx.beginPath();
    ctx.moveTo(-20, -4);
    ctx.quadraticCurveTo(-34, -12, -30, 2);
    ctx.quadraticCurveTo(-24, 2, -20, 2);
    ctx.closePath();
    ctx.fill();
    // Body.
    ctx.beginPath();
    ctx.ellipse(0, -4, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head + snout + ears.
    ctx.beginPath();
    ctx.arc(20, -12, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(12, -22);
    ctx.lineTo(16, -30);
    ctx.lineTo(21, -21);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(22, -22);
    ctx.lineTo(27, -30);
    ctx.lineTo(30, -20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#565660';
    ctx.beginPath();
    ctx.ellipse(30, -9, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Legs (simple trot).
    const trot = c.state === 'chase' ? Math.sin(c.x * 0.35) * 4 : 0;
    ctx.strokeStyle = '#5a5a62';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (const [lx, off] of [[-14, trot], [-4, -trot], [8, -trot], [16, trot]]) {
      ctx.beginPath();
      ctx.moveTo(lx, 4);
      ctx.lineTo(lx + off, 12);
      ctx.stroke();
    }
    // Eye.
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath();
    ctx.arc(23, -14, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Health bar when hurt.
  if (!c.dead && c.hp < c.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 20, y - 46, 40, 6);
    ctx.fillStyle = '#e5484d';
    ctx.fillRect(x - 19, y - 45, 38 * (c.hp / c.maxHp), 4);
  }
}

function drawPlayer(ctx, g) {
  const p = g.player;
  const cam = g.camera;
  const [x, y] = toScreen(cam, p.x, p.y);
  ctx.save();
  ctx.translate(x, y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 18, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Facing: flip the sprite by horizontal look direction.
  const dir = Math.cos(p.face) >= 0 ? 1 : -1;
  ctx.scale(dir, 1);
  const bob = p.moving ? Math.sin(g.time * 12) * 2 : 0;
  // Legs.
  ctx.strokeStyle = '#4a3220';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  const step = p.moving ? Math.sin(g.time * 12) * 5 : 0;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(-4 + step, 12);
  ctx.moveTo(5, 0);
  ctx.lineTo(5 - step, 12);
  ctx.stroke();
  // Body: teal tunic.
  ctx.fillStyle = '#2e8b74';
  ctx.beginPath();
  ctx.roundRect(-11, -22 + bob * 0.4, 22, 24, 6);
  ctx.fill();
  // Belt + satchel.
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-11, -6 + bob * 0.4, 22, 4);
  ctx.fillStyle = '#a5825a';
  ctx.fillRect(-16, -12 + bob * 0.4, 7, 10);
  // Head.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(1, -30 + bob * 0.4, 10, 0, Math.PI * 2);
  ctx.fill();
  // Hair + headband.
  ctx.fillStyle = '#5d3a1a';
  ctx.beginPath();
  ctx.arc(1, -33 + bob * 0.4, 10, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d63a4e';
  ctx.fillRect(-9, -34 + bob * 0.4, 20, 3);
  // Eye.
  ctx.fillStyle = '#1a1a1a';
  ctx.beginPath();
  ctx.arc(6, -30 + bob * 0.4, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // Tool in hand: spear when owned, else the axe.
  const toolA = -0.7 + (p.swingT > 0 ? -p.swingT * 4 : 0);
  ctx.save();
  ctx.translate(12, -12 + bob * 0.4);
  ctx.rotate(toolA);
  if (p.hasSpear) {
    ctx.strokeStyle = '#8a6a42';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(0, -26);
    ctx.stroke();
    ctx.fillStyle = '#c8c8d0';
    ctx.beginPath();
    ctx.moveTo(0, -36);
    ctx.lineTo(-5, -24);
    ctx.lineTo(5, -24);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.strokeStyle = '#8a6a42';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.fillStyle = '#9a9aa2';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(12, -10);
    ctx.lineTo(12, -4);
    ctx.lineTo(0, -6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Torch glow in the off hand.
  if (p.hasTorch) {
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath();
    ctx.arc(-14, -8 + bob * 0.4, 5 + Math.sin(g.time * 9) * 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(-14, -8 + bob * 0.4, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSwing(ctx, g) {
  const p = g.player;
  const cam = g.camera;
  const [x, y] = toScreen(cam, p.x, p.y);
  const prog = 1 - p.swingT / 0.28;
  ctx.save();
  ctx.translate(x, y - 12);
  ctx.rotate(p.face - 1.1 + prog * 2.2);
  ctx.strokeStyle = `rgba(255, 240, 180, ${0.85 * (1 - prog)})`;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 52, -0.5, 0.5);
  ctx.stroke();
  ctx.restore();
}

function drawLights(ctx, g, cam, dl) {
  // Cut warm pools of light out of the night with destination-out.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const lights = [];
  lights.push({ x: g.player.x, y: g.player.y, r: g.player.hasTorch ? 170 : 120 });
  for (const s of g.structures) {
    if (s.lit) lights.push({ x: s.x, y: s.y, r: s.kind === 'beacon' ? 320 : 230 });
  }
  for (const L of lights) {
    const [x, y] = toScreen(cam, L.x, L.y);
    const grad = ctx.createRadialGradient(x, y, 10, x, y, L.r);
    grad.addColorStop(0, 'rgba(0,0,0,0.75)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.3)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, L.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Warm tint inside the lit pools.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (g.player.hasTorch) {
    const [tx, ty] = toScreen(cam, g.player.x, g.player.y);
    const tgrad = ctx.createRadialGradient(tx, ty, 4, tx, ty, 200);
    tgrad.addColorStop(0, 'rgba(255, 170, 60, 0.2)');
    tgrad.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = tgrad;
    ctx.beginPath();
    ctx.arc(tx, ty, 200, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of g.structures) {
    if (!s.lit) continue;
    const [x, y] = toScreen(cam, s.x, s.y);
    const grad = ctx.createRadialGradient(x, y, 4, x, y, s.kind === 'beacon' ? 320 : 240);
    grad.addColorStop(0, 'rgba(255, 170, 60, 0.35)');
    grad.addColorStop(1, 'rgba(255, 170, 60, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, s.kind === 'beacon' ? 320 : 240, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  void dl;
}

function drawStars(ctx, g, dl) {
  if (dl > 0.25) return;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const s of g.stars) {
    const tw = 0.5 + 0.5 * Math.sin(g.time * 2 + s.p);
    ctx.globalAlpha = tw * (0.25 - dl) * 3;
    ctx.fillRect(s.x, s.y, 2, 2);
  }
  ctx.restore();
}

function drawMoon(ctx, g, dl) {
  if (dl > 0.3) return;
  const mx = VIEW_W - 160;
  const my = 268;
  ctx.save();
  ctx.globalAlpha = clamp((0.3 - dl) * 3, 0, 1);
  ctx.fillStyle = '#f4ead0';
  ctx.beginPath();
  ctx.arc(mx, my, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ddd2b2';
  ctx.beginPath();
  ctx.arc(mx - 10, my - 8, 7, 0, Math.PI * 2);
  ctx.arc(mx + 12, my + 10, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSun(ctx, g) {
  const t = g.timeOfDay;
  if (t < 6 || t > 18.5) return;
  const prog = (t - 6) / 12;
  const sx = 120 + prog * (VIEW_W - 240);
  const sy = 150 - Math.sin(prog * Math.PI) * 80;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 214, 90, 0.25)';
  ctx.beginPath();
  ctx.arc(sx, sy, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd65a';
  ctx.beginPath();
  ctx.arc(sx, sy, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCloudShadows(ctx, g, dl) {
  if (dl < 0.5) return;
  ctx.save();
  ctx.fillStyle = 'rgba(20, 40, 20, 0.06)';
  for (const c of g.clouds) {
    const cx = ((c.x + g.time * c.speed) % (VIEW_W + 500)) - 250;
    ctx.beginPath();
    ctx.ellipse(cx, c.y, c.r, c.r * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFireflies(ctx, g) {
  ctx.save();
  for (const f of g.fireflies) {
    const x = ((f.x + Math.sin(g.time * 0.7 + f.p) * 30) % VIEW_W + VIEW_W) % VIEW_W;
    const y = f.y + Math.cos(g.time * 0.9 + f.p) * 14;
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(g.time * 1.6 + f.p));
    ctx.fillStyle = `rgba(190, 255, 120, ${tw.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------------- HUD ----------------

function bar(ctx, x, y, w, h, frac, fill, label, icon) {
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.beginPath();
  ctx.roundRect(x - 26, y - 4, w + 52, h + 8, 9);
  ctx.fill();
  ctx.font = '16px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, x - 22, y + h / 2 + 1);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), h, 5);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
}

function drawHud(ctx, g, dl) {
  const p = g.player;
  // Top-left vitals.
  bar(ctx, 52, 20, 210, 16, p.hp / 100, '#e5484d', `HP ${Math.ceil(p.hp)}`, '❤');
  bar(ctx, 52, 48, 210, 16, p.hunger / 100, '#f08c1e', `Food ${Math.ceil(p.hunger)}`, '🍖');
  bar(ctx, 52, 76, 210, 16, p.thirst / 100, '#3a9bdc', `Water ${Math.ceil(p.thirst)}`, '💧');

  // Top-center: day + clock.
  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.beginPath();
  ctx.roundRect(VIEW_W / 2 - 150, 14, 300, 44, 12);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hh = Math.floor(g.timeOfDay);
  const mm = Math.floor((g.timeOfDay - hh) * 60);
  const clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const sunMoon = dl > 0.6 ? '☀' : dl > 0.25 ? '🌤' : '☾';
  ctx.fillText(`Day ${g.day}   ${clock} ${sunMoon}`, VIEW_W / 2, 36);
  ctx.restore();

  // Objective line under the clock.
  ctx.save();
  ctx.font = '15px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  ctx.fillText(g.objective, VIEW_W / 2, 78);
  ctx.restore();

  // Toasts.
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px sans-serif';
  let ty = 108;
  for (const t of g.toasts) {
    ctx.globalAlpha = clamp(t.life / 0.6, 0, 1);
    ctx.fillStyle = 'rgba(10,14,20,0.6)';
    const wdt = ctx.measureText(t.text).width + 24;
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - wdt / 2, ty - 15, wdt, 28, 9);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(t.text, VIEW_W / 2, ty);
    ty += 34;
  }
  ctx.restore();

  // Bottom-left: inventory.
  const inv = p.inv;
  const items = [
    ['wood', '🪵'],
    ['stone', '🪨'],
    ['berry', '🫐'],
    ['meat', '🥩'],
    ['cooked', '🍗'],
    ['fish', '🐟'],
  ];
  ctx.save();
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  const invW = 46 * items.length + 16;
  ctx.beginPath();
  ctx.roundRect(16, VIEW_H - 66, invW, 50, 12);
  ctx.fill();
  ctx.font = '20px sans-serif';
  ctx.textAlign = 'center';
  items.forEach(([key, icon], i) => {
    const x = 16 + 24 + i * 46;
    ctx.fillText(icon, x, VIEW_H - 48);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(String(inv[key] ?? 0), x, VIEW_H - 26);
    ctx.font = '20px sans-serif';
  });
  ctx.restore();

  // Bottom-right: crafting bar.
  ctx.save();
  const cw = 300;
  const ch = 26 + RECIPES.length * 30;
  const cx0 = VIEW_W - cw - 16;
  const cy0 = VIEW_H - ch - 16;
  ctx.fillStyle = 'rgba(10, 14, 20, 0.62)';
  ctx.beginPath();
  ctx.roundRect(cx0, cy0, cw, ch, 12);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CRAFT  (click or press 1–5)', cx0 + 12, cy0 + 18);
  RECIPES.forEach((r, i) => {
    const y = cy0 + 34 + i * 30;
    const afford = g.canAffordRecipe(r);
    ctx.fillStyle = afford ? '#ffffff' : 'rgba(255,255,255,0.45)';
    ctx.font = '14px sans-serif';
    ctx.fillText(`[${r.key}] ${r.name}`, cx0 + 12, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = afford ? '#9be15d' : 'rgba(255,255,255,0.4)';
    ctx.fillText(costText(r.cost), cx0 + cw - 12, y);
    ctx.textAlign = 'left';
  });
  ctx.restore();

  // Context hint near the player.
  if (g.hint) {
    ctx.save();
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 5;
    ctx.fillText(g.hint, VIEW_W / 2, VIEW_H - 96);
    ctx.restore();
  }

  // Controls footnote removed: the controls line lives in the page caption
  // under the canvas, so it never collides with the crafting panel.
}

function drawTitle(ctx, g) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 24, 0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 72px sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.fillText('SURVIVAL ISLE', VIEW_W / 2, 250);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.font = '24px sans-serif';
  ctx.fillText('Shipwrecked. Five days. One signal fire.', VIEW_W / 2, 300);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#d8e6c8';
  ctx.fillText('Gather wood, stone and berries. Build a campfire before dark.', VIEW_W / 2, 336);
  ctx.fillText('Wolves hunt by day — pale wraiths rise at night.', VIEW_W / 2, 364);
  ctx.fillText('Raise the Rescue Beacon and live to see the dawn of Day 5.', VIEW_W / 2, 392);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 22px sans-serif';
  const pulse = 0.6 + 0.4 * Math.sin(g.time * 3);
  ctx.globalAlpha = pulse;
  ctx.fillText('Click or press Enter to begin', VIEW_W / 2, 470);
  ctx.restore();
}

function drawEndScreen(ctx, g, won) {
  ctx.save();
  ctx.fillStyle = won ? 'rgba(10, 30, 20, 0.55)' : 'rgba(30, 8, 10, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#ffe9a8' : '#ff9d9d';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(won ? 'RESCUED!' : 'THE ISLE CLAIMS YOU', VIEW_W / 2, 300);
  ctx.fillStyle = '#fff';
  ctx.font = '22px sans-serif';
  if (won) {
    ctx.fillText(`You survived ${g.day} days and lit the beacon — the boat came at dawn.`, VIEW_W / 2, 350);
  } else {
    ctx.fillText(`You survived ${g.day - 1} day${g.day - 1 === 1 ? '' : 's'} on the isle.`, VIEW_W / 2, 350);
  }
  ctx.font = '17px sans-serif';
  ctx.fillStyle = '#d8e6c8';
  ctx.fillText(
    `Wood ${g.stats.wood} · Stone ${g.stats.stone} · Berries ${g.stats.berries} · Creatures driven off ${g.stats.kills}`,
    VIEW_W / 2,
    392,
  );
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Press R to play again', VIEW_W / 2, 450);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 24, 0.5)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
  ctx.font = '18px sans-serif';
  ctx.fillText('Press P to continue', VIEW_W / 2, VIEW_H / 2 + 40);
  ctx.restore();
}

export { VIEW_W, VIEW_H };
export { ITEM_NAMES };
