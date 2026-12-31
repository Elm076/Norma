import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/catalog.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/poses.js';
import '../www/demo.js';

const { Analyzer, angle, measure } = globalThis.FormaMotion;
const { frame, duration } = globalThis.FormaDemo;

test('cada ejercicio dinámico nuevo mide su propio recorrido y distingue el objetivo de ritmo', () => {
  for (const [id, details] of Object.entries(FormaMotion.exercises)) {
    if (!details.range || details.hold) continue;
    for (const goal of [0, 1]) {
      for (const fps of [6, 15, 30]) {
        const coach = new Analyzer(id, goal, 30);
        for (let t = 0; t < duration; t += 1000 / fps) {
          const { sample } = coach.update(frame(id, goal, t), t);
          assert.ok(Number.isFinite(sample?.metric), details.name);
          assert.equal(sample.moments, undefined);
        }
        assert.deepEqual(coach.reps.map(rep => rep.notes.length), [0, 1, 0], details.name);
        for (const { number, duration, performance } of coach.reps) {
          const { concentric, eccentric, pause } = performance;
          assert.ok(concentric.duration > 0 && eccentric.duration > 0, details.name);
          assert.ok(Math.abs(concentric.duration + eccentric.duration + pause - duration) < 1e-6);
          assert.equal(eccentric.acceleration, undefined);
          assert.equal(eccentric.force, undefined);
          if (fps === 6 && goal === 1 && number === 2) {
            // El ciclo rápido de la demo deja menos de siete muestras por fase.
            assert.equal(concentric.reason, 'Pocos fotogramas');
            assert.equal(eccentric.reason, 'Pocos fotogramas');
            assert.equal(concentric.acceleration, undefined);
            assert.equal(concentric.force, undefined);
            continue;
          }
          assert.ok(concentric.acceleration?.max > 0 && concentric.speed?.mean > 0, details.name);
          assert.ok(eccentric.speed?.mean > 0, details.name);
          if (coach.model.force) assert.ok(concentric.force?.max > 0, details.name);
        }
        assert.match(coach.reps[1].notes[0], goal ? /2,5 s/ : /Recorrido/, details.name);
      }
    }
  }
});

test('el seguimiento de un brazo se interrumpe si se oculta y descarta el ciclo incompleto', () => {
  const coach = new Analyzer('pullup', 0, 0);
  for (let t = 0; t < 8400; t += 80) {
    const pose = frame('pullup', 0, t);
    if (t >= 1600 && t <= 2500) pose.points[13].visibility = 0;
    const result = coach.update(pose, t);
    if (t >= 1600 && t <= 1950) assert.equal(result.sample, undefined);
  }
  assert.equal(coach.reps.length, 1);
  assert.ok(coach.reps[0].notes.length);
});

test('una apertura necesita ambos lados, y una muñeca necesita el índice de la mano visible', () => {
  for (const [id, joint] of [['cableFly', 16], ['adduction', 25], ['wristCurl', 19]]) {
    const pose = frame(id, 0, 1700);
    assert.ok(measure(pose, id, 0));
    pose.points[joint].visibility = 0.1;
    assert.equal(measure(pose, id, 0), null);
  }
});

test('el isométrico suma solo intervalos observados y conserva el mejor tramo al perder señal', () => {
  for (const goal of [0, 1]) {
    const coach = new Analyzer('lateralHold', goal, 0);
    const pose = frame('lateralHold', goal, 1600);
    for (const time of [0, 200, 400]) coach.update(pose, time);
    coach.update(null, 500);
    for (const time of [600, 800, 1600, 1800]) coach.update(pose, time);
    assert.equal(coach.heldMs, 800);
    assert.equal(coach.bestHoldMs, 400);
    assert.equal(coach.currentHoldMs, 200);
    coach.update(frame('lateralHold', 1 - goal, 1600), 2100);
    assert.equal(coach.currentHoldMs, 0);
    assert.equal(coach.heldMs, 800);
    assert.equal(coach.reps.length, 0);
  }
});

for (const exercise of ['bench', 'squat']) {
  for (const goal of [0, 1]) {
    test(exercise + ' evalúa el objetivo ' + goal + ' incluso a baja frecuencia', () => {
      for (const fps of [6, 15, 30]) {
        const coach = new Analyzer(exercise, goal, 40);
        for (let t = 0; t < duration; t += 1000 / fps) {
          const result = coach.update(frame(exercise, goal, t), t);
          assert.equal(result.sample.moments.length, 2);
        }
        assert.equal(coach.reps.length, 3);
        assert.deepEqual(coach.reps.map(rep => rep.notes.length), [0, 1, 0]);
        assert.ok(coach.reps[0].angle < 100);
        assert.ok(coach.reps.every(rep => rep.peaks.every(value => value > 0)));
      }
    });
  }

  test(exercise + ' cancela el intento si se pierde el seguimiento en el fondo', () => {
    const coach = new Analyzer(exercise, 0, 0);
    for (let t = 0; t < 8400; t += 80) {
      const current = frame(exercise, 0, t);
      if (t >= 1700 && t <= 2600) current.points[11].visibility = 0.1;
      const result = coach.update(current, t);
      if (t >= 1700 && t <= 2600) assert.equal(result.sample, undefined);
    }
    assert.equal(coach.reps.length, 1);
    assert.ok(coach.reps[0].notes.length);
    assert.equal(coach.reps[0].peaks, undefined);
  });

  test(exercise + ' exige empezar arriba y terminar el ciclo', () => {
    const coach = new Analyzer(exercise, 0, 50);
    for (let t = 2000; t < 6500; t += 50) coach.update(frame(exercise, 0, t), t);
    assert.equal(coach.reps.length, 0);
  });

  test(exercise + ' detecta el mismo patrón al cambiar la intención y cambia la evaluación', () => {
    const first = new Analyzer(exercise, 0, 20);
    const other = new Analyzer(exercise, 1, 20);
    for (let t = 0; t < 4200; t += 60) {
      const current = frame(exercise, 0, t);
      first.update(current, t);
      other.update(current, t);
    }
    assert.equal(first.reps[0].variant, 0);
    assert.equal(other.reps[0].variant, 0);
    assert.equal(first.reps[0].notes.length, 0);
    assert.equal(other.reps[0].notes.length, 1);
    assert.deepEqual(first.reps[0].peaks, other.reps[0].peaks);
  });

  test(exercise + ' mantiene la métrica al cambiar la relación de aspecto', () => {
    const original = frame(exercise, 0, 2100);
    const portrait = {
      ...original, height: 1280,
      points: original.points.map(p => ({ ...p, y: (p.y * 720 + 280) / 1280 })),
    };
    const a = measure(original, exercise, 30);
    const b = measure(portrait, exercise, 60);
    assert.ok(Math.abs(a.angle - b.angle) < 0.001);
    assert.ok(Math.abs(a.metric - b.metric) < 0.001);
    assert.equal(a.moments[0] * 2, b.moments[0]);
    assert.equal(measure(original, exercise, 0).moments, undefined);
    assert.equal(measure({ ...original, world: undefined }, exercise, 40).moments, undefined);
  });
}

test('descarta piernas frontales y admite perfil derecho', () => {
  const shot = frame('squat', 1, 1700);
  for (const i of [11, 23, 25, 27]) {
    shot.points[i+1] = { ...shot.points[i] };
    shot.points[i].visibility = 0;
  }
  assert.equal(measure(shot, 'squat', 0).side, 1);
  shot.points[11] = { ...shot.points[12], x: 0.15 };
  assert.equal(measure(shot, 'squat', 0), null);
});

test('descarta articulaciones coincidentes y puntos fuera del encuadre', () => {
  const p = { x: 0, y: 1, z: 0 };
  assert.ok(Number.isNaN(angle(p, p, p)));
  const shot = frame('bench', 1, 1000);
  shot.points[15].x = -0.02;
  assert.equal(measure(shot, 'bench', 20), null);
});

test('un recorrido parcial se cuenta y se señala', () => {
  const coach = new Analyzer('bench', 0, 40);
  for (let t = 0; t < 4000; t += 50) {
    const sampleTime = Math.min(t, 4000 - t) * 0.73;
    coach.update(frame('bench', 0, sampleTime), t);
  }
  assert.equal(coach.reps.length, 1);
  assert.match(coach.reps[0].notes[0], /Recorrido/);
});
