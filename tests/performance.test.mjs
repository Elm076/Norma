import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/catalog.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/poses.js';
import '../www/demo.js';

const { calculate, profile, position, analyzeRep, summarize, estimateMax, gravity } = FormaPerformance;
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

// La concéntrica dura 1 s y la excéntrica 1,6 s. Ambas llegan al giro a velocidad cero.
function cycle(eccentricFirst, eccentricAcceleration, pauseMs = 0) {
  const turn = eccentricFirst ? 1600 : 1000;
  const frames = [];
  for (let time = 0; time <= 2600 + pauseMs; time += 50) {
    const offset = time <= turn ? time - turn : Math.max(0, time - turn - pauseMs);
    const eccentric = (offset < 0) === eccentricFirst;
    const acceleration = (eccentricFirst ? 1 : -1) * (eccentric ? eccentricAcceleration : 1);
    frames.push({
      time, progress: 1 - Math.abs(offset) / (eccentric ? 1600 : 1000),
      point: { t: time / 1000, x: 0, y: 500 * acceleration * (offset / 1000) ** 2 / 2, scale: 1 / 500 },
    });
  }
  return frames;
}

test('el esfuerzo se asigna según la posición inicial, también en tirones hacia abajo', () => {
  for (const id of ['squat', 'bench', 'press', 'deadlift', 'curl', 'pullup', 'pulldown', 'pushdown', 'extension']) {
    const coach = new Analyzer(id, 0, 40);
    const eccentricFirst = ['squat', 'bench', 'press', 'deadlift'].includes(id);
    const labels = new Set();
    // Acelera la ida y ralentiza la vuelta para distinguir los tiempos registrados.
    for (let t = 0; t < 4200; t += 50) {
      const sourceTime = t <= 1500 ? t * 1.4 : 2100 + (t - 1500) * 2100 / 2700;
      const state = coach.update(FormaDemo.frame(id, 0, sourceTime), t);
      if (state.moving) labels.add(state.phase);
    }
    const expected = ['Fase concéntrica', 'Fase excéntrica'];
    assert.deepEqual([...labels], eccentricFirst ? expected.reverse() : expected, id);
    const { concentric, eccentric } = coach.reps[0].performance;
    assert.ok(concentric.speed.mean > 0 && eccentric.speed.mean > 0, id);
    const ratio = concentric.duration / eccentric.duration;
    assert.ok(eccentricFirst ? ratio > 1.5 : ratio < 1 / 1.5, id);
  }
});

test('el retardo al confirmar el inicio no recorta sistemáticamente la primera fase', () => {
  for (const id of ['squat', 'bench', 'curl', 'pullup']) {
    const { concentric, eccentric, pause } = demo(id, 30, 30)[0].performance;
    close(concentric.duration, eccentric.duration, 0.12);
    assert.equal(pause, 0);
  }
});

test('cambiar solo la excéntrica no altera ni las medias ni los picos concéntricos en ningún orden', () => {
  for (const first of [true, false]) {
    const model = profile(first ? 'squat' : 'curl', 40);
    const slow = analyzeRep(cycle(first, 0.1), model, first);
    const fast = analyzeRep(cycle(first, 1.6), model, first);
    assert.deepEqual(slow.concentric, fast.concentric);
    assert.equal(fast.concentric.duration, 1);
    assert.equal(fast.eccentric.duration, 1.6);
    assert.ok(fast.eccentric.speed.mean > slow.eccentric.speed.mean);
    assert.equal(fast.eccentric.acceleration, undefined);
    assert.equal(fast.eccentric.force, undefined);
    for (const key of ['mean', 'max']) {
      close(fast.concentric.acceleration[key], 1);
      close(fast.concentric.force[key], 40 * (gravity + (first ? 1 : -1)));
    }
  }
});

test('la pausa en el giro y los fallos de escala o saltos de la excéntrica quedan fuera del ajuste concéntrico', () => {
  const model = profile('bench', 50);
  const frames = cycle(true, 0.1, 600);
  const clean = analyzeRep(frames, model, true);
  assert.equal(clean.pause, 0.6);
  assert.equal(clean.concentric.duration, 1);
  assert.equal(clean.eccentric.duration, 1.6);
  for (const f of frames) {
    if (f.time < 2200) f.point.scale = null;
    if (f.time === 700) f.progress = 1.2;
    if (f.time === 2100) f.point.y += 500;
  }
  const altered = analyzeRep(frames, model, true);
  assert.deepEqual(altered.concentric, clean.concentric);
  assert.equal(altered.eccentric.speed, undefined);
  assert.ok(altered.eccentric.reason);
  assert.equal(summarize([{ duration: 3.2, performance: altered }]).pause, 0.6);
});

test('una concéntrica sin escala conserva su tiempo y nunca toma muestras de la excéntrica', () => {
  const frames = cycle(false, 1.1);
  for (const f of frames) if (f.time < 1000) f.point.scale = null;
  const result = analyzeRep(frames, profile('curl', 20), false);
  assert.equal(result.concentric.duration, 1);
  assert.ok(result.concentric.reason);
  assert.ok(result.eccentric.speed.mean > 0);
  assert.equal(result.concentric.acceleration, undefined);
  assert.equal(result.concentric.force, undefined);
  const stats = summarize([{ performance: result, duration: 2.6 }]);
  assert.equal(stats.concentric.force, undefined);
  assert.equal(stats.concentric.acceleration, undefined);
  assert.equal(stats.eccentric.speed.count, 1);
});

test('si se pierde el giro, el conteo se conserva y ambas fases quedan sin estimación', () => {
  const frames = cycle(true, 0.3).filter(f => f.time < 1500 || f.time > 1700);
  const performance = analyzeRep(frames, profile('squat', 40), true);
  assert.match(performance.reason, /giro/);
  const stats = summarize([{ performance, duration: 2.6 }]);
  assert.equal(stats.count, 1);
  assert.equal(stats.concentric.count, 0);
  assert.equal(stats.eccentric.count, 0);
  assert.equal(stats.concentric.acceleration, undefined);
  assert.equal(stats.concentric.force, undefined);
});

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
  assert.equal(reps[0].performance.concentric.force, undefined);
  assert.equal(summarize(reps).concentric.force.count, 2);
});

test('por serie se pondera por tiempo válido y se conserva el pico de cada métrica', () => {
  const stats = summarize([
    { duration: 2, performance: {
      concentric: { duration: 1, span: 1, acceleration: { mean: 1, max: 4 } },
      eccentric: { duration: 1, span: 0.5, speed: { mean: 1, max: 1.1 } },
    } },
    { duration: 4, performance: {
      concentric: { duration: 3, span: 3, acceleration: { mean: 3, max: 3.2 }, force: { mean: 110, max: 125 } },
      eccentric: { duration: 1, span: 0.5, speed: { mean: 0.5, max: 0.8 } },
    } },
    { duration: 3, performance: { reason: 'Cambio de sentido poco claro' } },
  ]);
  assert.deepEqual(stats.concentric.acceleration, { count: 2, mean: 2.5, max: 4 });
  assert.deepEqual(stats.concentric.force, { count: 1, mean: 110, max: 125 });
  assert.deepEqual(stats.eccentric.speed, { count: 2, mean: 0.75, max: 1.1 });
  assert.equal(stats.concentric.tempo, 2);
  assert.equal(stats.eccentric.tempo, 1);
  assert.equal(stats.duration, 9);
  assert.equal(stats.tempo, 3);
  assert.equal(summarize([]).tempo, null);
});

test('cada ejercicio con análisis declara su modelo y conserva resultados al cambiar los fps', () => {
  assert.equal(profile('lateralHold', 30).force, false);
  for (const [id, details] of Object.entries(FormaExercises)) {
    if (details.observe) continue;
    const model = profile(id, 10, 70, 1);
    assert.ok(['free','system','machine','pulley','assisted','partial','band'].includes(model.load), id);
    assert.ok(model.label, id);
  }
  for (const id of ['squat','bench','curl','deadlift','lateral','extension','legCurl','adduction','pullup']) {
    const normal = summarize(demo(id, 40, 15)).concentric;
    const fast = summarize(demo(id, 80, 30)).concentric;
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
