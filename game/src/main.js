// Survival Isle — bootstrap: build the game on the page's canvas, apply a
// deterministic screenshot scene when ?shot= is given, and run the loop.

import { Game } from './game.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(window.location.search);
const game = new Game(canvas, params);
window.__game = game;

const shot = params.get('shot');
if (shot) {
  // Screenshot mode: the canvas fills the window pixel for pixel.
  document.querySelector('.caption')?.remove();
  document.querySelector('.stage').style.padding = '0';
  canvas.style.width = '1280px';
  canvas.style.height = '800px';
  game.setupShot(shot);
} else {
  game.phase = 'title';
}
game.startLoop();
