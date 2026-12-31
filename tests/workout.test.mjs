import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/catalog.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/workout.js';
import '../www/workout-insights.js';
import '../www/workout-media.js';
import '../www/search.js';
import '../www/workout-storage.js';
import '../www/routines.js';
import { restoreTraining } from '../www/training-restore.mjs';

const W = FormaWorkout;
const R = FormaRoutines;

function fixture(items = [{ exercise: 'bench', sets: 3, restSeconds: 90, kg: 60 }]) {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
  const reload = () => R.createStore(storage, FormaExercises);
  const store = reload();
  const { routine } = store.save({ name: 'Torso A', items });
  const session = W.start(routine, store, 1000);
  assert.ok(store.persistSession(session));
  return { values, storage, reload, store, routine, session, item: session.items[0] };
}

function complete(session, item, index, input = {}, at = 2000) {
  const row = item.rows[index];
  Object.assign(row, { reps: '6', ...input });
  assert.equal(W.toggleSet(session, item, row, at).ok, true);
  assert.equal(row.done, true);
  return row;
}

test('la sesión toma los descansos del plan y respeta cero explícito, alta manual y datos antiguos', () => {
  const { store, reload, routine } = fixture();
  const base = { exercise: 'curl', sets: 2, plan: { restSeconds: 75, sets: [{ reps: 6 }, { reps: 8 }] } };
  const edited = store.save({ ...routine, items: [base, { ...base, restSeconds: 0 }, { ...base, restSeconds: 15 }] });
  assert.ok(edited.ok);
  const session = W.start(reload().get(routine.id), store);
  assert.deepEqual(session.items.map(item => item.restSeconds), [75, 0, 15]);
  assert.deepEqual(session.items[0].rows.map(row => row.reps), ['6', '8']);
  for (const restSeconds of [-1, 0.1, 'abc', Infinity]) {
    assert.equal(store.save({ ...routine, items: [{ ...base, restSeconds }] }).ok, false);
  }
  complete(session, session.items[1], 0);
  assert.equal(session.rest, null);
  assert.equal(W.expireRest(session, 100000), false);
});

test('entrenamiento y descanso comparten un reloj que excluye las pausas incluso tras cerrar y reabrir', () => {
  const { store, reload, session, item } = fixture();
  complete(session, item, 0);
  assert.equal(W.remaining(session, 7000), 85000);
  W.adjustRest(session, 15, 7000);
  assert.equal(W.remaining(session, 7000), 100000);
  W.togglePause(session, 10000);
  assert.equal(W.elapsed(session, 800000), 9000);
  assert.equal(W.remaining(session, 800000), 97000);
  assert.equal(W.expireRest(session, 800000), false);
  assert.ok(W.toggleSet(session, item, item.rows[0], 900000).error);
  W.adjustRest(session, -15, 800000);
  store.persistSession(session);
  const after = reload().getSession();
  assert.equal(W.remaining(after, 1000000), 97000);
  W.togglePause(after, 1000000);
  W.adjustRest(after, -15, 1000000);
  assert.equal(W.remaining(after, 1000000), 82000);
  assert.equal(W.expireRest(after, 1081999), false);
  assert.equal(W.expireRest(after, 1082000), true);
  assert.equal(W.expireRest(after, 1200000), false);
  assert.equal(W.elapsed(after, 1082000), 91000);
  assert.equal(W.clock(3600123), '01:00:00');
  assert.equal(W.clock(1, true), '00:01');
  assert.equal(W.clock(0, true), '00:00');
});

test('restar más segundos de los que quedan deja el aviso justo en el instante actual', () => {
  const { session, item } = fixture();
  complete(session, item, 0);
  const now = 88500;
  assert.equal(W.remaining(session, now), 3500);
  W.adjustRest(session, -15, now);
  assert.equal(session.rest.start + session.rest.duration, W.elapsed(session, now));
  assert.equal(W.expireRest(session, now), true);
  assert.equal(W.expireRest(session, now + 100), false);
  assert.equal(item.restSeconds, 90);
});

test('solo avisa el descanso de la última serie realizada, desmarcar o quitar esa serie lo cancela', () => {
  const { session, item } = fixture();
  const a = complete(session, item, 0);
  const b = complete(session, item, 1, {}, 12000);
  W.toggleSet(session, item, a, 13000);
  assert.equal(W.remaining(session, 13000), 89000);
  W.toggleSet(session, item, b, 13000);
  assert.equal(session.rest, null);
  complete(session, item, 0);
  W.remove(session, item, a);
  assert.equal(W.expireRest(session, 999999), false);
  complete(session, item, 0);
  W.remove(session, item);
  assert.equal(session.rest, null);
  assert.equal(W.summarize(session).count, 0);
});

test('valida campos sin modificar el contador, acepta coma decimal y estima el 1RM sin entrada manual', () => {
  const { session, item } = fixture();
  const row = item.rows[0];
  for (const [kg, reps] of [['-1', '8'], ['.', '9'], ['5.3.8', '10'], ['6', '0'], ['50', ''], ['20', '1.5']]) {
    Object.assign(row, { kg, reps });
    assert.ok(W.toggleSet(session, item, row).error);
    assert.equal(row.done, false);
    assert.equal(session.rest, null);
  }
  complete(session, item, 0, { kg: '60', reps: '6', rir: '2', rm: '400' });
  assert.equal(W.measure(row).rm, 76);
  complete(session, item, 1, { kg: '72,5', reps: '1' });
  complete(session, item, 2, { kg: '', reps: '10' });
  const stats = W.summarize(session);
  assert.equal(stats.count, 3);
  assert.equal(stats.volume, 432.5);
  assert.equal(stats.recordCount, 3);
  assert.deepEqual(stats.records.bench, { kg: 72.5, volume: 360, rm: 76 });
  assert.equal(stats.setsBySlot[item.slot][2].rm, null);
  assert.equal(item.slot, R.exerciseSlotKey(session.items, 0));
});

test('solo guarda las series marcadas, con tiempo, datos congelados y numeración de las series pendientes', () => {
  const { store, routine, session, item, reload } = fixture();
  item.rows[0].reps = '22';
  assert.equal(store.finishSession(session, 2500).ok, false);
  complete(session, item, 1, { kg: '30,5', reps: '10', rir: '0' });
  item.notes = 'Observación de la sesión';
  W.togglePause(session, 31000);
  const result = store.finishSession(session, 99999);
  assert.equal(result.workout.durationMs, 30000);
  assert.equal(result.workout.volume, 305);
  assert.equal(result.recordedSets, 1);
  assert.equal(store.getPreviousSet(routine.id, item.slot, 0), null);
  assert.deepEqual(store.getPreviousSet(routine.id, item.slot, 1), { kg: 30.5, reps: 10, rir: '0' });
  assert.equal(store.getActiveId(), null);
  assert.equal(reload().getSession(), null);
  assert.equal(store.save({ ...routine, name: 'Cambió el nombre', items: [{ exercise: 'squat', sets: 1 }] }).ok, true);
  assert.equal(store.remove(routine.id).ok, true);
  const saved = reload().getHistory();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Torso A');
  assert.equal(saved[0].items[0].notes, 'Observación de la sesión');
  assert.equal(saved[0].items[0].sets[0].number, 2);
  assert.equal(saved[0].items[0].exercise, 'bench');
  assert.equal(reload().getBests().bench.volume, 305);
});

test('récords independientes por ejercicio, compartidos entre rutinas, sin duplicados al empatar', () => {
  const { store, session, item, reload } = fixture();
  complete(session, item, 0, { reps: '6', rir: '2' });
  complete(session, item, 1, { reps: '1', kg: '70' });
  store.finishSession(session, 3000);
  const other = store.save({ name: 'Torso B', items: [
    { exercise: 'curl', sets: 2, kg: 12 },
    { exercise: 'bench', sets: 1, kg: 70 },
    { exercise: 'bench', sets: 1, kg: 60 },
  ] }).routine;
  const next = W.start(other, store, 4000);
  store.persistSession(next);
  const [curl, heavy, volume] = next.items;
  complete(next, heavy, 0, { reps: '1' }, 5000);
  const before = reload().getBests();
  assert.equal(W.summarize(next, before).recordCount, 0);
  complete(next, curl, 0, { reps: '10' }, 6000);
  complete(next, volume, 0, { reps: '7' }, 7000);
  const stats = W.summarize(next, before);
  assert.deepEqual(stats.records, { curl: { kg: 12, rm: 16, volume: 120 }, bench: { volume: 420 } });
  assert.equal(stats.recordCount, 4);
  assert.ok(store.finishSession(next, 8000).ok);
  assert.deepEqual(reload().getBests().bench, { kg: 70, volume: 420, rm: 76 });
  assert.deepEqual(reload().getHistory().map(w => w.name), ['Torso B', 'Torso A']);
});

test('editar la sesión no modifica la plantilla y descartar tampoco guarda marcas ni series', () => {
  const { store, routine, session, item, reload } = fixture();
  const row = W.addSet(item);
  complete(session, item, 3, { reps: '12' });
  const undo = W.remove(session, item, row);
  assert.equal(item.rows.length, 3);
  undo();
  assert.equal(item.rows[3].done, true);
  const added = W.addExercise(session, { exercise: 'bench', sets: 1, kg: 30 }, store);
  W.remove(session, item);
  assert.equal(added.slot, 'bench#1');
  store.persistSession(session);
  assert.equal(reload().getSession().items[0].slot, 'bench#1');
  assert.equal(store.remove(routine.id).ok, false);
  assert.ok(store.discardSession(session).ok);
  const next = reload();
  assert.equal(next.getSession(), null);
  assert.deepEqual(next.get(routine.id), routine);
  assert.deepEqual(next.getBests(), {});
  assert.deepEqual(next.getHistory(), []);
});

test('recupera registros anteriores sin inventar duración e ignora series vacías o corruptas', () => {
  const { values, reload, routine } = fixture();
  values.set(R.logsKey, JSON.stringify({ [routine.id]: [null, { savedAt: 123, setsBySlot: {
    'bench#1': [{ kg: 60, reps: 6, rir: '2' }, { kg: null, reps: null }, null],
    'curl#1': [{ kg: 5, reps: 18, rir: '' }],
  } }] }));
  const store = reload();
  assert.equal(store.getHistory()[0].durationMs, undefined);
  assert.equal(store.getHistory()[0].name, 'Torso A');
  assert.equal(store.getHistory()[0].volume, 450);
  assert.equal(store.getHistory()[0].count, 2);
  assert.equal(store.getBests().bench.rm, 76);
});

test('si falla la escritura conserva la sesión y permite reintentar sin perder datos', () => {
  const { storage, store, reload, session, item } = fixture();
  complete(session, item, 0);
  store.persistSession(session);
  const write = storage.setItem;
  storage.setItem = () => { throw Error('Sin espacio'); };
  assert.equal(store.finishSession(session).ok, false);
  assert.equal(reload().getSession().items[0].rows[0].done, true);
  assert.deepEqual(store.getHistory(), []);
  storage.setItem = write;
  assert.ok(store.finishSession(session).ok);
  assert.equal(reload().getHistory().length, 1);
});

test('un entrenamiento finalizado no se duplica aunque vuelva a llegar la orden de finalizar', () => {
  const { store, session, item, reload } = fixture();
  complete(session, item, 0);
  assert.ok(store.finishSession(session, 3000).ok);
  assert.equal(store.finishSession(session, 3100).ok, false);
  assert.equal(reload().getHistory().length, 1);
});

test('en móvil se confirman juntos historial y cierre y se puede reintentar un fallo de disco', async () => {
  const { values, session, item } = fixture();
  const writes = [];
  let blocked = true;
  const storage = FormaWorkoutStorage.buffered(values, async changes => {
    writes.push(changes);
    if (blocked && changes.has(R.logsKey)) throw Error('Sin espacio');
    for (const [key, value] of changes) {
      if (value === null) values.delete(key);
      else values.set(key, value);
    }
  });
  const store = R.createStore(storage);
  complete(session, item, 0);
  store.persistSession(session);
  assert.ok(await storage.flush());
  const failed = await store.commit(store.finishSession(session, 5000));
  assert.equal(failed.ok, false);
  assert.equal(store.getHistory().length, 0);
  assert.ok(store.getSession().items[0].rows[0].done);
  assert.deepEqual(store.getBests(), {});
  blocked = false;
  const saved = await store.commit(store.finishSession(session, 8000));
  assert.ok(saved.ok);
  assert.equal(writes.length, 3);
  assert.equal(writes[2].get(R.sessionKey), null);
  assert.equal(writes[2].get(R.activeKey), null);
  assert.ok(writes[2].has(R.logsKey));
  const reopened = R.createStore(FormaWorkoutStorage.buffered(values, async () => {}));
  assert.equal(reopened.getSession(), null);
  assert.equal(reopened.getHistory().length, 1);
  assert.equal(reopened.getBests().bench.rm, 72);
});

test('la recuperación privada enlaza rutinas anteriores, conserva notas y confirma una única transacción', async () => {
  const { values, routine } = fixture();
  const id = crypto.randomUUID();
  routine.sourceId = 'legacy-' + id;
  routine.items[0].notes = 'Ajuste local';
  values.set(R.storageKey, JSON.stringify([routine]));
  const sessionBefore = values.get(R.sessionKey);
  const copy = {
    format: 'norma.training.v1', id: crypto.randomUUID(),
    routines: [{ ...routine, id, name: 'Otro título', items: [{ exercise: 'bench', sets: 2, kg: 55 }] }],
    workouts: [2, 1].map(n => ({
      id: crypto.randomUUID(), routineId: id, name: 'Otro título',
      startedAt: n * 10000, savedAt: n * 10000 + 3000,
      notes: { 'bench#0': 'Nota de sesión' }, comment: 'Comentario',
      setsBySlot: { 'bench#0': [{ kg: 55, reps: 6 }], 'lateralHold#0': [{ kg: 10, seconds: 30 }] },
    })),
  };
  let blocked = true;
  const storage = FormaWorkoutStorage.buffered(values, changes => {
    if (blocked) throw new Error('Disco lleno');
    for (const [key, value] of changes) values.set(key, value);
  });
  await assert.rejects(restoreTraining(storage, copy), /guardar/);
  assert.equal(storage.getItem(R.logsKey), null);
  assert.equal(storage.getItem(R.receiptKey), null);
  blocked = false;
  assert.deepEqual(await restoreTraining(storage, copy), { routines: 0, workouts: 2 });
  const store = R.createStore(storage);
  assert.equal(store.get(routine.id).items[0].notes, 'Ajuste local');
  assert.equal(store.getPendingWorkouts().length, 2);
  assert.equal(storage.getItem(R.sessionKey), sessionBefore);
  const [recent, first] = store.getHistory();
  assert.equal(recent.routineId, routine.id);
  assert.equal(recent.items[1].sets[0].seconds, 30);
  assert.equal(recent.items[0].notes, 'Nota de sesión');
  assert.equal(recent.comment, 'Comentario');
  assert.equal(recent.volume, 330);
  assert.equal(recent.recordCount, 0);
  assert.ok(first.recordCount > 0);
  assert.deepEqual(await restoreTraining(storage, copy), { routines: 0, workouts: 0 });
  assert.deepEqual(await restoreTraining(storage, { ...copy, id: crypto.randomUUID() }), { routines: 0, workouts: 0 });
});

test('una escritura que falla no borra una corrección introducida mientras se guardaba', async () => {
  let fail;
  const storage = FormaWorkoutStorage.buffered([], changes => {
    if (changes.get('nota') === 'borrador') return new Promise((resolve, reject) => { fail = reject; });
  });
  storage.setItem('nota', 'borrador');
  const first = storage.flush();
  await Promise.resolve();
  storage.setItem('nota', 'corregido');
  fail(Error('Transacción cancelada'));
  assert.equal(await first, false);
  assert.equal(await storage.flush(), true);
  assert.equal(storage.getItem('nota'), 'corregido');
});

test('la marca histórica de otra rutina sobrevive al cambio de nombre y a más de 50 sesiones', () => {
  const { store, session, item, reload, routine } = fixture();
  complete(session, item, 0, { reps: '1', kg: '135' });
  assert.ok(store.finishSession(session, 4000).ok);
  for (let i = 0; i < 51; i++) {
    const next = W.start(routine, store, 5000 + 3000 * i);
    store.persistSession(next);
    complete(next, next.items[0], 0);
    assert.ok(store.finishSession(next, next.startedAt + 2000).ok);
  }
  assert.equal(reload().getHistory().length, 52);
  assert.ok(store.remove(routine.id).ok);
  const after = reload();
  assert.equal(after.getBests().bench.kg, 135);
  assert.equal(after.getHistory().at(-1).name, 'Torso A');
});

test('las tres marcas admiten cada ID del catálogo, incluidos los ejercicios sin análisis por cámara', () => {
  const ids = Object.keys(FormaExercises);
  const { session, store, reload } = fixture(ids.map(exercise => ({ exercise, kg: 5, sets: 1 })));
  session.items.forEach((item, index) => {
    complete(session, item, 0, { reps: '1', kg: String(index + 1), rir: '0' });
  });
  const result = store.finishSession(session, 100000);
  assert.ok(result.ok);
  assert.equal(result.workout.recordCount, ids.length * 3);
  const bests = reload().getBests();
  assert.equal(Object.keys(bests).length, ids.length);
  ids.forEach((id, index) => {
    const value = index + 1;
    assert.deepEqual(bests[id], { kg: value, rm: value, volume: value });
  });
});

test('la versión nueva conserva las series en borrador de la versión anterior hasta marcarlas o descartarlas', () => {
  const { store, routine, session, item, reload } = fixture();
  store.discardSession(session);
  store.updateDraftSet(routine.id, item.slot, 1, { kg: '22,5', reps: '11', rir: '1' });
  const next = reload();
  const resumed = W.start(routine, next);
  const row = resumed.items[0].rows[1];
  assert.equal(row.done, false);
  assert.equal(W.summarize(resumed).count, 0);
  assert.equal(W.measure(row).rm, 31.5);
  next.persistSession(resumed);
  W.toggleSet(resumed, resumed.items[0], row);
  assert.ok(next.finishSession(resumed).ok);
  assert.deepEqual(reload().getPreviousSet(routine.id, item.slot, 1), { reps: 11, kg: 22.5, rir: '1' });
});

test('un ejercicio importado por tiempo permite completar la serie sin inventar repeticiones ni inflar el 1RM', () => {
  const { store, session, item, reload } = fixture([{
    exercise: 'dip', sets: 1, kg: 8, plan: { restSeconds: 30, sets: [{ duration_seconds: 45 }] },
  }]);
  assert.equal(item.rows[0].seconds, '45');
  item.rows[0].seconds = '55';
  assert.ok(W.toggleSet(session, item, item.rows[0], 2000).ok);
  assert.equal(W.remaining(session, 2000), 30000);
  assert.ok(store.finishSession(session, 9000).ok);
  const [workout] = reload().getHistory();
  assert.equal(workout.count, 1);
  assert.equal(workout.volume, 0);
  assert.equal(workout.items[0].sets[0].seconds, 55);
  assert.equal(workout.items[0].sets[0].rm, null);
  assert.equal(workout.recordCount, 0);
});

test('omitir cancela el aviso incluso en pausa y conserva el descanso de la siguiente serie', () => {
  const { session, item, store, reload } = fixture();
  complete(session, item, 0);
  W.togglePause(session, 3000);
  W.skipRest(session);
  W.skipRest(session);
  assert.equal(session.rest, null);
  store.persistSession(session);
  assert.equal(reload().getSession().rest, null);
  W.togglePause(session, 4000);
  assert.equal(W.expireRest(session, 99000), false);
  complete(session, item, 1, {}, 100000);
  assert.equal(W.remaining(session, 100000), 90000);
});

test('la marca pertenece a la serie que superó el récord en orden de ejecución', () => {
  const { session, item, store, reload } = fixture();
  const prior = { bench: { kg: 55, rm: 67, volume: 360 } };
  const last = complete(session, item, 2, { kg: '60', reps: '6' });
  complete(session, item, 0, { kg: '65', reps: '2' });
  complete(session, item, 1, { kg: '65', reps: '2' });
  const result = W.summarize(session, prior);
  const rows = result.setsBySlot[item.slot];
  assert.deepEqual(rows[2].records, { kg: 60, rm: 72 });
  assert.deepEqual(rows[0].records, { kg: 65 });
  assert.equal(rows[1].records, undefined);
  assert.deepEqual(result.records.bench, { kg: 65, rm: 72 });
  W.toggleSet(session, item, last);
  const after = W.summarize(session, prior);
  assert.deepEqual(after.setsBySlot[item.slot][0].records, { kg: 65, rm: 69.33 });
  assert.ok(store.finishSession(session).ok);
  assert.equal(reload().getHistory()[0].items[0].sets[0].records.kg, 65);
});

test('vincula el análisis por identidad de sesión, ejercicio y serie pese a cambios de orden', () => {
  const { session, item, store, reload } = fixture();
  const media = FormaWorkoutMedia;
  const row = item.rows[1];
  const target = { sessionId: session.id, exercise: item.exercise, slot: item.slot, rowId: row.id };
  const rep = {
    notes: [], duration: 3, angle: 80, metric: 1.6,
    performance: {
      concentric: { duration: 1, span: 900, speed: { mean: 0.3, max: 0.6 }, force: { mean: 500, max: 600 } },
      eccentric: { duration: 2, span: 1900, speed: { mean: 0.25, max: 0.4 } },
    },
  };
  const analysis = media.snapshot({
    exercise: 'bench', goal: 1, kg: 55.5, bodyKg: 0, ratio: 0,
    coach: { reps: [rep] }, timeline: { peaks: [{ rep: 1, time: 2310, acceleration: 0.5 }] },
  }, 4000);
  const other = W.addExercise(session, { exercise: 'bench', kg: 20, sets: 1 }, store);
  W.remove(session, item, item.rows[0]);
  assert.equal(media.link(session, { ...target, slot: other.slot }, analysis), false);
  assert.equal(media.link(session, { ...target, sessionId: 'old' }, analysis), false);
  assert.equal(media.link(session, target, { ...analysis, exercise: 'curl' }), false);
  assert.ok(media.link(session, target, analysis));
  assert.equal(media.link(session, target, analysis), false);
  assert.equal(other.rows[0].analysis, undefined);
  assert.equal(row.analysis.video, undefined);
  assert.equal(row.reps, '1');
  assert.equal(row.kg, '55,5');
  assert.equal(media.locate(session, target).number, 1);
  row.analysis.video = 'id/clip';
  assert.ok(W.toggleSet(session, item, row).ok);
  store.persistSession(session);
  const restored = reload().getSession();
  assert.equal(media.locate(restored, target).row.analysis.video, 'id/clip');
  assert.ok(store.finishSession(restored).ok);
  const set = reload().getHistory()[0].items[0].sets[0];
  assert.equal(set.goal, 1);
  assert.equal(set.analysis.stats.concentric.force.max, 600);
  assert.equal(set.analysis.stats.eccentric.speed.mean, 0.25);
  assert.equal(set.analysis.peaks[0].time, 2310);
  assert.equal(set.analysis.video, 'id/clip');
  assert.equal(set.number, 1);
});

test('una grabación no sustituye los datos de una serie ya marcada ni se guarda al descartar', () => {
  const { session, item, store, reload } = fixture();
  const row = complete(session, item, 0);
  const target = { sessionId: session.id, rowId: row.id, slot: item.slot, exercise: item.exercise };
  assert.ok(FormaWorkoutMedia.link(session, target, { exercise: 'bench', kg: 10, stats: { count: 8 } }));
  assert.equal(row.kg, '60');
  assert.equal(row.reps, '6');
  assert.ok(store.discardSession(session).ok);
  assert.equal(reload().getHistory().length, 0);
});

test('reparte las series de ejercicios compuestos entre grupos sin contar dos veces el principal', () => {
  const { distribution, groups } = FormaInsights;
  for (const id of Object.keys(FormaExercises)) {
    const muscles = groups(id, 0);
    assert.equal(muscles[0], FormaExercises[id].muscle);
    assert.equal(new Set(muscles).size, muscles.length);
    assert.ok(muscles.every(key => FormaSearch.muscles[key]));
  }
  const bench = distribution([{ items: [{ exercise: 'bench', sets: [{}, {}] }] }]);
  assert.deepEqual(bench, [
    { key: 'chest', count: 2, percent: 50 },
    { key: 'shoulders', count: 1, percent: 25 },
    { key: 'triceps', count: 1, percent: 25 },
  ]);
  assert.equal(groups('bench', 1)[0], 'triceps');
  assert.equal(groups('squat', 1)[0], 'glutes');
  const mixed = distribution([{ items: [
    { exercise: 'pullup', sets: [{}, {}] }, { exercise: 'curl', sets: [{}] },
  ] }]);
  assert.equal(mixed.find(m => m.key === 'biceps').count, 2);
  assert.equal(mixed.find(m => m.key === 'lats').count, 2);
  assert.equal(mixed.reduce((sum, m) => sum + Math.round(10 * m.percent), 0), 1000);
  assert.deepEqual(distribution([]), []);
});

test('el resumen distingue siete días, mes, año y total sin inventar tiempo antiguo', () => {
  const now = +new Date(2026, 5, 12, 14);
  const dates = [[2026, 5, 12], [2026, 5, 6], [2026, 5, 5], [2026, 0, 1], [2025, 11, 31]];
  const workouts = dates.map((date, index) => ({
    at: +new Date(...date), durationMs: index < 4 ? 3600000 : undefined,
    items: [{ exercise: 'bench', sets: [{ goal: 1 }] }],
  }));
  for (const [range, count] of [['week', 2], ['month', 3], ['year', 4], ['all', 5]]) {
    const result = FormaInsights.period(workouts, range, now);
    assert.equal(result.recent.length, count);
    assert.equal(result.duration, Math.min(4, count) * 3600000);
    assert.equal(result.muscles[0].key, 'triceps');
    assert.equal(result.muscles[0].count, count);
  }
  assert.equal(FormaInsights.period([workouts[4]], 'all', now).duration, null);
});

test('finalizar un entrenamiento guarda el comentario general y lo expone en el historial', () => {
  const { store, session, item, reload } = fixture();
  complete(session, item, 0, { kg: '65', reps: '8', rir: '1' });
  const saved = store.finishSession(session, 61000, '  Hombro muy estable, subir a 67,5 kg la próxima vez.  ');
  assert.equal(saved.ok, true);
  assert.equal(saved.workout.comment, 'Hombro muy estable, subir a 67,5 kg la próxima vez.');

  const reloaded = reload();
  const [entry] = reloaded.getHistory();
  assert.equal(entry.comment, 'Hombro muy estable, subir a 67,5 kg la próxima vez.');
  assert.equal(entry.items[0].slot, 'bench#0');
});

test('editar un entrenamiento permite corregir duración, comentario, series, borrar ejercicios/series y recalcula marcas y vídeos', () => {
  const { store, routine, session, reload } = fixture([
    { exercise: 'bench', sets: 3, kg: 60 },
    { exercise: 'curl', sets: 2, kg: 14 },
  ]);
  const [bench, curl] = session.items;
  bench.notes = 'Agarre medio';
  curl.notes = 'Sin balanceo';
  const b0 = complete(session, bench, 0, { kg: '60', reps: '8', rir: '2' }, 2000);
  b0.analysis = { exercise: 'bench', goal: 1, video: 'clip/keep-bench', stats: { count: 8 } };
  const b1 = complete(session, bench, 1, { kg: '80', reps: '6', rir: '0' }, 3000);
  b1.analysis = { exercise: 'bench', goal: 0, video: 'clip/drop-bench', stats: { count: 6 } };
  const c0 = complete(session, curl, 0, { kg: '14', reps: '10', rir: '1' }, 4000);
  c0.analysis = { exercise: 'curl', goal: 0, video: 'clip/drop-curl', stats: { count: 10 } };

  const finished = store.finishSession(session, 3661000, 'Comentario inicial');
  assert.equal(finished.ok, true);
  const workoutId = finished.workout.id;

  // Segundo entrenamiento posterior para comprobar el recálculo cronológico de récords.
  const second = W.start(routine, store, 5000000);
  store.persistSession(second);
  complete(second, second.items[0], 0, { kg: '75', reps: '6', rir: '0' }, 5001000);
  const finishedSecond = store.finishSession(second, 5060000);
  assert.equal(finishedSecond.ok, true);
  // Al principio 75 kg no superó el récord de 80 kg del primer entreno.
  assert.equal(finishedSecond.workout.recordCount, 0);

  // Validaciones negativas antes de guardar una edición real.
  assert.equal(store.updateWorkout(workoutId, { durationMs: -5 }).ok, false);
  assert.equal(store.updateWorkout(workoutId, { items: [] }).ok, false);
  const badSet = store.updateWorkout(workoutId, {
    items: [{ slot: 'bench#0', exercise: 'bench', sets: [{ kg: '60', reps: '0', rir: '1' }] }],
  });
  assert.equal(badSet.ok, false);
  assert.equal(badSet.itemIndex, 0);
  assert.equal(badSet.setIndex, 0);
  assert.equal(badSet.field, 'reps');

  // Edición completa: corrige duración a 45:30, cambia comentario, edita serie 1 de banca, elimina serie 2 de banca y elimina curl.
  const [beforeEdit] = store.getHistory().filter(w => w.id === workoutId);
  const edited = store.updateWorkout(workoutId, {
    durationMs: (45 * 60 + 30) * 1000,
    comment: 'Corregido tras revisar el reloj',
    items: [
      {
        slot: beforeEdit.items[0].slot,
        exercise: 'bench',
        notes: beforeEdit.items[0].notes,
        sets: [
          {
            kg: '62,5',
            reps: '10',
            rir: '1',
            goal: beforeEdit.items[0].sets[0].goal,
            analysis: beforeEdit.items[0].sets[0].analysis,
          },
        ],
      },
    ],
  });

  assert.equal(edited.ok, true);
  assert.equal(edited.workout.durationMs, 2730000);
  assert.equal(edited.workout.comment, 'Corregido tras revisar el reloj');
  assert.equal(edited.workout.count, 1);
  assert.equal(edited.workout.volume, 625);
  assert.equal(edited.workout.pendingSync, true);
  assert.deepEqual(edited.removedVideos.sort(), ['clip/drop-bench', 'clip/drop-curl']);

  const after = reload();
  const [laterHistory, editedHistory] = after.getHistory();
  assert.equal(editedHistory.id, workoutId);
  assert.equal(editedHistory.durationMs, 2730000);
  assert.equal(editedHistory.comment, 'Corregido tras revisar el reloj');
  assert.equal(editedHistory.items.length, 1);
  assert.equal(editedHistory.items[0].notes, 'Agarre medio');
  assert.equal(editedHistory.items[0].sets.length, 1);
  assert.equal(editedHistory.items[0].sets[0].number, 1);
  assert.equal(editedHistory.items[0].sets[0].kg, 62.5);
  assert.equal(editedHistory.items[0].sets[0].reps, 10);
  assert.equal(editedHistory.items[0].sets[0].rir, '1');
  assert.equal(editedHistory.items[0].sets[0].analysis.video, 'clip/keep-bench');
  assert.equal(editedHistory.items[0].sets[0].goal, 1);

  // Al bajar la serie de 80 kg en el primer entreno, el segundo entreno (75 kg) pasa a tener récord de peso máximo y 1RM.
  assert.equal(laterHistory.records.bench.kg, 75);
  assert.equal(laterHistory.recordCount, 2);
  assert.equal(after.getBests().bench.kg, 75);
  assert.equal(after.getBests().curl, undefined);

  // También permite limpiar duración y comentario por completo.
  const cleared = after.updateWorkout(workoutId, { durationMs: null, comment: '' });
  assert.equal(cleared.ok, true);
  const refreshed = reload().getHistory().find(w => w.id === workoutId);
  assert.equal(refreshed.durationMs, undefined);
  assert.equal(refreshed.comment, '');
});

test('editar un entrenamiento con ejercicios por tiempo valida segundos sin generar 1RM', () => {
  const { store, session, item, reload } = fixture([{
    exercise: 'dip', sets: 2, kg: 10, plan: { restSeconds: 30, sets: [{ duration_seconds: 30 }, { duration_seconds: 40 }] },
  }]);
  complete(session, item, 0, { kg: '10', seconds: '30' });
  complete(session, item, 1, { kg: '10', seconds: '40' });
  const saved = store.finishSession(session, 90000);
  assert.equal(saved.ok, true);

  const edited = store.updateWorkout(saved.workout.id, {
    items: [{ slot: item.slot, exercise: 'dip', sets: [{ kg: '12,5', seconds: '50', rir: '' }] }],
  });
  assert.equal(edited.ok, true);
  const [history] = reload().getHistory();
  assert.equal(history.items[0].sets.length, 1);
  assert.equal(history.items[0].sets[0].kg, 12.5);
  assert.equal(history.items[0].sets[0].seconds, 50);
  assert.equal(history.items[0].sets[0].rm, null);
  assert.equal(history.volume, 0);
});

test('eliminar un entrenamiento del historial aplica borrado lógico, devuelve vídeos huérfanos y recalcula récords posteriores', () => {
  const { store, routine, session, reload } = fixture([
    { exercise: 'bench', sets: 1, kg: 80 },
    { exercise: 'curl', sets: 1, kg: 14 },
  ]);
  const [bench, curl] = session.items;
  const b0 = complete(session, bench, 0, { kg: '80', reps: '6', rir: '0' }, 2000);
  b0.analysis = { exercise: 'bench', goal: 0, video: 'clip/delete-bench', stats: { count: 6 } };
  complete(session, curl, 0, { kg: '14', reps: '10', rir: '1' }, 3000);
  const first = store.finishSession(session, 40000);
  assert.equal(first.ok, true);

  // Segundo entrenamiento posterior con menos peso (72,5 kg): inicialmente sin récords en banca.
  const second = W.start(routine, store, 100000);
  store.persistSession(second);
  complete(second, second.items[0], 0, { kg: '72,5', reps: '6', rir: '0' }, 101000);
  const savedSecond = store.finishSession(second, 150000);
  assert.equal(savedSecond.ok, true);
  assert.equal(savedSecond.workout.recordCount, 0);

  // Eliminar el primer entreno.
  const removed = store.deleteWorkout(first.workout.id);
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.removedVideos, ['clip/delete-bench']);
  // No permite eliminarlo dos veces.
  assert.equal(store.deleteWorkout(first.workout.id).ok, false);

  const after = reload();
  const history = after.getHistory();
  assert.equal(history.length, 1);
  assert.equal(history[0].id, savedSecond.workout.id);
  assert.equal(history[0].records.bench.kg, 72.5);
  assert.equal(history[0].recordCount, 3);
  assert.equal(after.getBests().bench.kg, 72.5);
  assert.equal(after.getBests().curl, undefined);
  assert.equal(after.getPendingWorkouts().some(w => w.id === first.workout.id && w.deletedAt != null), true);
});
