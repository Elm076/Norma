import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/motion.js';
import '../www/demo.js';

const { Analyzer, angle, measure } = globalThis.FormaMotion;
const { frame, duration } = globalThis.FormaDemo;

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
