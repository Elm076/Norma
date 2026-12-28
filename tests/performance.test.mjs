import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/poses.js';
import '../www/demo.js';

const { calculate, profile, position, summarize, estimateMax, gravity } = FormaPerformance;
const { Analyzer } = FormaMotion;
const close = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' ≠ ' + expected);

function trajectory(ax, ay) {
  return Array.from({ length: 19 }, (_, i) => {
    const t = i * 0.06 + (i % 3) * 0.006;
    return { t: t + 42, x: 220 + 500 * ax * t ** 2 / 2, y: 120 + 500 * ay * t ** 2 / 2, scale: 1 / 500 };
  });
}

function demo(id, kg, fps, transform = x => x) {
  const coach = new Analyzer(id, 0, kg);
  for (let t = 0; t < FormaDemo.duration; t += 1000 / fps) {
    coach.update(transform(FormaDemo.frame(id, 0, t), t), t);
  }
  return coach.reps;
}

test('la fuerza usa la aceleración vertical con signo y la aceleración mostrada es la magnitud 2D', () => {
  for (const [ax, ay] of [[0, 0], [1.2, 1.6], [0, -1.6], [-1, 0]]) {
    const result = calculate(trajectory(ax, ay), profile('bench', 50));
    for (const key of ['mean', 'max']) {
      close(result.force[key], 50 * (gravity + ay));
      close(result.acceleration[key], Math.hypot(ax, ay));
    }
  }
});

test('la escala procede de segmentos proyectados y la posición conserva el desplazamiento global', () => {
  const model = profile('squat', 40);
  const points = trajectory(0, 0.4).map(({ t, y }) => {
    const f = FormaDemo.frame('squat', 0, 0);
    const origin = f.world[23];
    const moved = {
      ...f, timestamp: 1000 * t, height: 1280,
      points: f.points.map(p => ({ ...p, y: (720 * p.y + 280 - y / 500 * 720 / 2.2) / 1280 })),
      world: f.world.map(p => ({ ...p, x: p.x - origin.x, y: p.y - origin.y })),
    };
    return position(moved, 123, 0, model);
  });
  const result = calculate(points, model);
  close(result.acceleration.max, 0.4);
  close(result.force.mean, 40 * (gravity + 0.4));
});

test('masa, lastre, asistencia y transmisión se tratan por separado', () => {
  const path = trajectory(0, -1);
  const suspended = profile('pullup', 15, 70);
  assert.equal(suspended.mass, 85);
  close(calculate(path, suspended).force.mean, 85 * (gravity - 1));
  for (const model of [profile('pullup', 15), profile('bench', 0), profile('pushup', 5),
    profile('press', 150), profile('pushdown', 20), profile('2C37EC5E', 15, 70), profile('56808FD2', 20)]) {
    const result = calculate(path, model);
    assert.equal(result.force, undefined);
    close(result.acceleration.max, 1);
  }
  // La carga sube cuando el agarre de la polea baja.
  close(calculate(path, profile('pushdown', 20, 0, 1)).force.mean, 20 * (gravity + 1));
  close(calculate(path, profile('pushdown', 20, 0, 0.5)).force.mean, 10 * (gravity + 0.5));
  const arc = path.map(p => ({ ...p, x: p.x + 150 * Math.sin(Math.PI * (p.t - 42) / 1.08) }));
  assert.equal(calculate(arc, profile('pushdown', 20, 0, 1)).force, undefined);
});

test('se omiten lecturas dudosas y nunca se publica un pico al perder la escala o el seguimiento', () => {
  const path = trajectory(0, 0.5);
  for (const bad of [[], path.slice(0, 5), path.map(p => ({ ...p, scale: null })),
    path.map((p, i) => ({ ...p, scale: i % 3 === 0 ? 0.001 : i % 3 === 1 ? 0.01 : 0.02 })),
    path.map((p, i) => i > 14 ? null : p), path.filter((_, i) => i < 6 || i > 10),
    path.map((p, i) => i === 6 ? { ...p, t: path[5].t } : p),
    path.map((p, i) => i === 4 ? { ...p, y: p.y + 50 } : p)]) {
    const result = calculate(bad, profile('bench', 40));
    assert.ok(result.reason);
    assert.equal(result.acceleration, undefined);
    assert.equal(result.force, undefined);
  }
  const reps = demo('curl', 30, 15, (frame, time) => time < 4200 ? { ...frame, world: undefined } : frame);
  assert.equal(reps.length, 3);
  assert.equal(reps[0].performance.force, undefined);
  assert.equal(summarize(reps).force.count, 2);
});

test('por serie se pondera por tiempo válido y se conserva el pico de cada métrica', () => {
  const stats = summarize([
    { duration: 2, performance: { span: 1, acceleration: { mean: 1, max: 4 } } },
    { duration: 4, performance: { span: 3, acceleration: { mean: 3, max: 3.2 }, force: { mean: 110, max: 125 } } },
    { duration: 3, performance: { reason: 'Sin escala' } },
  ]);
  assert.deepEqual(stats.acceleration, { count: 2, mean: 2.5, max: 4 });
  assert.deepEqual(stats.force, { count: 1, mean: 110, max: 125 });
  assert.equal(stats.duration, 9);
  assert.equal(stats.tempo, 3);
  assert.equal(summarize([]).tempo, null);
});

test('cada ejercicio con análisis declara su modelo y conserva resultados al cambiar los fps', () => {
  for (const [id, details] of Object.entries(FormaExercises)) {
    if (details.observe) continue;
    const model = profile(id, 10, 70, 1);
    assert.ok(['free','system','machine','pulley','assisted','partial','band'].includes(model.load), id);
    assert.ok(model.label, id);
  }
  for (const id of ['squat','bench','curl','deadlift','lateral','extension','legCurl','adduction','pullup']) {
    const normal = summarize(demo(id, 40, 15));
    const fast = summarize(demo(id, 80, 30));
    assert.equal(normal.acceleration.count, 3);
    close(normal.acceleration.max, fast.acceleration.max, 0.1);
    if (profile(id, 40).force) close(fast.force.max, 2 * normal.force.max, 5);
  }
});

test('el 1RM usa Epley con RIR explícito, incluido cero, sin sustituir el peso por los newtons', () => {
  assert.equal(estimateMax(100, 1, 0), 100);
  close(estimateMax(60, 3, 2), 70);
  close(estimateMax(75, 4, 2), estimateMax(75, 6, 0));
  close(estimateMax(75, 4, 2), 90);
  assert.equal(estimateMax(0, 5, 1), null);
  assert.equal(estimateMax(80, 0, 1), null);
  for (const rir of [null, undefined, '', -1, 11, NaN, 0.5]) assert.equal(estimateMax(100, 3, rir), null);
});
