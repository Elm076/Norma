import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/catalog.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/poses.js';
import '../www/demo.js';
import '../www/video.js';

const { Timeline, stamp } = FormaVideo;

function record(exercise, kg, bodyKg = 0, ratio = 0, transform = x => x) {
  const origin = 42830;
  const timeline = new Timeline(origin);
  const coach = new FormaMotion.Analyzer(exercise, 0, kg, bodyKg, ratio);
  coach.onPhase = (rep, phase) => timeline.add(rep, phase);
  for (let ms = 0; ms < FormaDemo.duration; ms += 60) {
    const frame = transform(FormaDemo.frame(exercise, 0, ms), ms);
    // El reloj de cámara arrancó antes de pulsar «Grabar serie».
    coach.update({ ...frame, timestamp: ms + 8300 }, origin + ms);
  }
  return { timeline, reps: coach.reps };
}

test('el vídeo representa las muestras de cada fase y los mismos picos que el resumen, con dos relojes', () => {
  for (const [exercise, body, ratio] of [['bench'], ['curl'], ['squat'], ['pullup', 70], ['6A6C31A5', 0, 0.5]]) {
    const { timeline, reps } = record(exercise, 20, body, ratio);
    const summary = FormaPerformance.summarize(reps);
    assert.equal(timeline.parts.length, 6);
    assert.equal(timeline.peaks.length, 3);
    assert.equal(timeline.maximum.acceleration, summary.concentric.acceleration.max);
    for (const peak of timeline.peaks) {
      const rep = reps[peak.rep - 1];
      assert.equal(peak.acceleration, rep.performance.concentric.acceleration.max);
      assert.ok(peak.time > (peak.rep - 1) * 4200 && peak.time < peak.rep * 4200);
      assert.equal(timeline.at(peak.time - 1).peak, timeline.peaks[peak.rep - 2]);
      assert.equal(timeline.at(peak.time).peak, peak);
      assert.equal(timeline.at(peak.time).maximum, peak === timeline.maximum);
      assert.equal(timeline.at(peak.time + 900).peak, peak);
      assert.equal(timeline.at(peak.time).speed, peak.speed);
      assert.equal(timeline.at(peak.time).force, peak.force);
    }
    for (const { phase, rep, values } of timeline.parts) {
      const metric = reps[rep - 1].performance[phase];
      assert.equal(Math.max(...values.map(p => p.speed)), metric.speed.max);
      if (phase === 'concentric') assert.equal(Math.max(...values.map(p => p.force)), metric.force.max);
      for (const value of values) {
        const sample = timeline.at(value.time);
        assert.equal(sample.phase, phase);
        assert.ok(Math.abs(sample.speed - value.speed) < 1e-8);
        if (phase === 'eccentric') {
          assert.equal(sample.force, undefined);
          assert.equal(value.acceleration, undefined);
        } else {
          assert.ok(Math.abs(sample.force - value.force) < 1e-8);
        }
      }
    }
    assert.ok(!JSON.stringify(reps).includes('samples'));
    assert.equal(timeline.at(0).speed, undefined);
    assert.equal(timeline.at(4160).force, undefined);
  }
});

test('la falta de escala, una isometría o la medición libre no generan fuerza ni picos ficticios', () => {
  for (const id of ['lateralHold', 'grip', 'bench']) {
    const { timeline } = record(id, 50, 0, 0, frame => ({ ...frame, world: undefined }));
    assert.equal(timeline.peaks.length, 0);
    assert.ok(timeline.parts.every(p => !p.values.length));
    assert.equal(timeline.at(2700).force, undefined);
  }
  const { timeline } = record('bench', 0);
  assert.equal(timeline.peaks.length, 3);
  assert.ok(timeline.at(timeline.maximum.time).speed > 0);
  assert.equal(timeline.at(timeline.maximum.time).force, undefined);
  assert.equal(timeline.maximum.force, undefined);
});

test('el pico queda hasta el siguiente o el final, también al buscar hacia atrás', () => {
  const { timeline } = record('bench', 20);
  const [first, second, last] = timeline.peaks;
  assert.equal(timeline.at(FormaDemo.duration, 250).peak, last);
  assert.equal(timeline.at(second.time, 250).peak, second);
  assert.equal(timeline.at(second.time - 1, 250).peak, first);
  const down = timeline.parts.find(p => p.rep === 2 && p.phase === 'eccentric');
  const reading = timeline.at(down.values[0].time, 250);
  assert.equal(reading.peak, first);
  assert.equal(reading.speed, down.values[0].speed);
  assert.equal(reading.force, undefined);
  assert.equal(timeline.at(first.time - 1, 250).peak, undefined);
});

test('la lectura se estabiliza cada 250 ms y respeta el instante exacto del pico y las discontinuidades', () => {
  const t = new Timeline(0);
  t.add(1, { phase: 'concentric', start: 100, end: 1000, samples: [
    { time: 125, speed: 0.1, force: 110, acceleration: 1 },
    { time: 225, speed: 0.2, force: 130, acceleration: 3 },
    { time: 375, speed: 0.5, force: 120, acceleration: 2 },
    { time: 475, speed: 0.6, force: 100, acceleration: 0 },
    { time: 700, speed: 0.8, force: 90, acceleration: 1 },
  ] });
  assert.equal(t.at(224, 250).speed, 0.1);
  assert.equal(t.at(225, 250).speed, 0.2);
  assert.equal(t.at(375).speed, 0.5);
  assert.equal(t.at(474, 250).force, 130);
  assert.equal(t.at(475, 250).force, 100);
  assert.equal(t.at(600, 250).speed, undefined);
  assert.equal(t.at(700, 250).speed, 0.8);
  assert.equal(t.at(701, 250).force, undefined);
  assert.equal(t.at(701, 250).peak.force, 130);
});

test('la interpolación queda limitada al tramo observado y respeta los huecos', () => {
  const t = new Timeline(1000);
  t.add(1, { phase: 'concentric', start: 1300, end: 2400, samples: [
    { time: 1400, speed: 0.4, force: 110, acceleration: 1 },
    { time: 1500, speed: 0.8, force: 150, acceleration: 3 },
    { time: 2150, speed: 0.2, force: 100, acceleration: 0 },
  ] });
  assert.equal(t.at(450).force, 130);
  assert.ok(Math.abs(t.at(450).speed - 0.6) < 1e-8);
  for (const time of [390, 700, 1200, 1600]) {
    assert.equal(t.at(time).speed, undefined);
    assert.equal(t.at(time).force, undefined);
  }
  assert.equal(stamp(59999), '1:00,00');
  assert.equal(stamp(125180), '2:05,18');
});
