import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/catalog.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/overlay.js';

// Recoge lo que llega al lienzo, incluidas las líneas que comparten una articulación.
function monitor() {
  const dots = [];
  const lines = [];
  const canvas = { width: 720, height: 720, getContext: () => context };
  const context = {
    canvas, globalAlpha: 1,
    clearRect() { dots.length = lines.length = 0; },
    beginPath() {}, fill() {}, stroke() {},
    moveTo(x, y) { this.start = [x, y]; },
    lineTo(x, y) { lines.push({ from: this.start, to: [x, y], alpha: this.globalAlpha }); },
    arc(x, y) { dots.push({ x, y, alpha: this.globalAlpha }); },
  };
  const overlay = new FormaOverlay(canvas, 'bench', false);
  return {
    overlay, lines,
    draw(frame, time, mirror = false) {
      overlay.draw(frame, time, mirror);
      return dots.find(dot => dot.y === 180);
    },
  };
}

function arm(x, visibility = 1) {
  const points = [];
  points[11] = { x: 0.4, y: 0.6, visibility: 1 };
  points[13] = { x: 0.35, y: 0.4, visibility: 1 };
  points[15] = { x, y: 0.25, visibility };
  return { width: 720, height: 720, points };
}

test('amortigua el temblor sin modificar las medidas originales', () => {
  const { draw } = monitor();
  draw(arm(0.5), 0);
  for (let i = 1; i <= 30; i++) {
    const raw = 0.5 + (i % 2 ? 0.01 : -0.01);
    const frame = arm(raw);
    assert.ok(Math.abs(draw(frame, i * 65).x - 360) < 4);
    assert.equal(frame.points[15].x, raw);
  }
});

test('interpola entre detecciones, mantiene unida la línea y sigue un gesto rápido', () => {
  const { draw, lines } = monitor();
  let x = draw(arm(0.5), 0).x;
  for (let t = 16; t <= 160; t += 16) {
    const frame = t % 64 === 0 ? arm(0.5 + t / 1000) : null;
    const wrist = draw(frame, t);
    if (t >= 64) assert.ok(wrist.x > x);
    assert.ok(lines.some(line => line.from[1] === 288 && line.to[0] === wrist.x));
    x = wrist.x;
  }
  assert.ok(x > 0.60 * 720 && x <= 0.628 * 720);
});

test('rechaza un salto aislado y acepta una nueva posición confirmada', () => {
  const { draw } = monitor();
  draw(arm(0.3), 0);
  assert.equal(draw(arm(0.85), 65).x, 216);
  assert.equal(draw(arm(0.3), 130).x, 216);
  assert.equal(draw(arm(0.85), 195).x, 216);
  draw(arm(0.84), 260);
  assert.ok(draw(null, 300).x > 0.8 * 720);
});

test('tolera oclusiones breves, desvanece el brazo perdido y corta la trayectoria anterior', () => {
  const { draw, lines } = monitor();
  draw(arm(0.4), 0);
  assert.equal(draw(arm(0.8, 0.2), 70).alpha, 1);
  const fading = draw({ width: 720, height: 720 }, 190);
  assert.ok(fading.alpha > 0 && fading.alpha < 1);
  assert.ok(lines.some(line => line.to[1] === 180 && line.alpha === fading.alpha));
  assert.equal(draw(null, 300), undefined);
  assert.ok(lines.length > 0 && lines.every(line => line.to[1] !== 180));
  draw(null, 335);
  assert.equal(lines.length, 0);
  assert.equal(draw(arm(0.8), 340).x, 576);
  assert.ok(lines.every(line => line.from[1] !== 180));
});

test('reinicia el dibujo al invertir la cámara, rotar, cancelar o saltar en el tiempo', () => {
  const { draw, overlay } = monitor();
  draw(arm(0.25), 0);
  assert.equal(draw(arm(0.25), 60, true).x, 540);
  assert.equal(draw({ ...arm(0.25), width: 1280 }, 120, true).x, 960);
  overlay.clear();
  assert.equal(draw(null, 130, true), undefined);
  assert.equal(draw(arm(0.25), 160).x, 180);
  assert.equal(draw(arm(0.75), 900).x, 540);
  assert.equal(draw(arm(0.5), 10).x, 360);
});
