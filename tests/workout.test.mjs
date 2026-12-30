import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/performance.js';
import '../www/hevy-routines.js';
import '../www/workout.js';
import '../www/workout-storage.js';
import '../www/routines.js';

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

test('la sesión toma los descansos de Hevy y respeta cero explícito, alta manual y datos antiguos', () => {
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
