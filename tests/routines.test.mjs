import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/hevy-routines.js';
import '../www/routines.js';

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
  };
}

test('crea, actualiza, elimina y mantiene las rutinas de forma consistente tras recargar', () => {
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  assert.deepEqual(store.list(), []);

  const created = store.save({
    name: '  Empuje A  ',
    items: [
      { exercise: 'bench', goal: 0, sets: 4, kg: '72,5' },
      { exercise: 'dip', goal: 1, sets: 3, kg: 10, bodyKg: '78,5' },
      { exercise: '6A6C31A5', goal: 0, sets: 3, kg: 55, ratio: 0.5 },
    ],
  });
  assert.equal(created.ok, true);
  assert.equal(created.routine.name, 'Empuje A');
  assert.equal(created.routine.items.length, 3);
  assert.equal(created.routine.items[0].kg, 72.5);
  assert.equal(created.routine.items[1].bodyKg, 78.5);
  assert.equal(created.routine.items[2].ratio, 0.5);

  const second = store.save({
    name: 'Pierna',
    items: [{ exercise: 'squat', goal: 1, sets: 5, kg: 100 }],
  });
  assert.equal(second.ok, true);
  store.setActiveId(created.routine.id);

  // Simula un reinicio completo de la app leyendo desde el mismo almacenamiento.
  const reloaded = FormaRoutines.createStore(storage, FormaExercises);
  const items = reloaded.list();
  assert.equal(items.length, 2);
  assert.equal(items[0].name, 'Pierna');
  assert.equal(items[1].name, 'Empuje A');
  assert.equal(reloaded.getActiveId(), created.routine.id);

  // Edita la rutina existente conservando su id, fecha de creación y orden.
  const updated = reloaded.save({
    id: created.routine.id,
    name: 'Empuje pesado',
    items: [
      { exercise: 'bench', goal: 1, sets: 5, kg: 80 },
    ],
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.routine.id, created.routine.id);
  assert.equal(updated.routine.createdAt, created.routine.createdAt);
  assert.equal(reloaded.list()[1].name, 'Empuje pesado');

  // Elimina la rutina activa y verifica que también limpia la referencia activa.
  const deleted = reloaded.remove(created.routine.id);
  assert.equal(deleted.ok, true);
  assert.equal(reloaded.getActiveId(), null);
  const afterDelete = FormaRoutines.createStore(storage, FormaExercises);
  assert.equal(afterDelete.list().length, 1);
  assert.equal(afterDelete.list()[0].name, 'Pierna');
  assert.equal(afterDelete.getActiveId(), null);
});

test('valida entradas incorrectas sin alterar las rutinas ya guardadas', () => {
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  store.save({ name: 'Base', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 60 }] });

  assert.equal(store.save({ name: '   ', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 60 }] }).ok, false);
  assert.equal(store.save({ name: 'Sin ejercicios', items: [] }).ok, false);
  assert.equal(store.save({ name: 'Desconocido', items: [{ exercise: 'no-existe', goal: 0, sets: 3, kg: 20 }] }).ok, false);
  assert.equal(store.save({ name: 'Series mal', items: [{ exercise: 'bench', goal: 0, sets: 0, kg: 20 }] }).ok, false);
  assert.equal(store.save({ name: 'Peso mal', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 1500 }] }).ok, false);
  assert.equal(store.list().length, 1);
});

test('sanea datos corruptos o ejercicios obsoletos al leer el almacenamiento', () => {
  const corrupted = memoryStorage({ [FormaRoutines.storageKey]: '{json roto' });
  assert.deepEqual(FormaRoutines.createStore(corrupted, FormaExercises).list(), []);

  const mixed = memoryStorage({
    [FormaRoutines.storageKey]: JSON.stringify([
      {
        id: 'ok-1',
        name: 'Torso',
        items: [
          { exercise: 'obsoleto-xyz', goal: 0, sets: 3, kg: 20 },
          { exercise: 'curl', goal: 1, sets: 99, kg: 14.5 },
        ],
      },
      { id: 'vacia', name: 'Solo obsoletos', items: [{ exercise: 'obsoleto-xyz', goal: 0, sets: 3, kg: 20 }] },
      { id: 'ok-1', name: 'Duplicada', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 20 }] },
    ]),
    [FormaRoutines.activeKey]: 'inexistente',
  });
  const store = FormaRoutines.createStore(mixed, FormaExercises);
  const routines = store.list();
  assert.equal(routines.length, 1);
  assert.equal(routines[0].id, 'ok-1');
  assert.equal(routines[0].items.length, 1);
  assert.equal(routines[0].items[0].exercise, 'curl');
  assert.equal(routines[0].items[0].sets, 20);
  assert.equal(store.getActiveId(), null);
});

test('mantiene consistencia si el almacenamiento falla al escribir', () => {
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  store.save({ name: 'Segura', items: [{ exercise: 'squat', goal: 0, sets: 3, kg: 80 }] });

  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  const failedSave = store.save({ name: 'Fallida', items: [{ exercise: 'bench', goal: 0, sets: 3, kg: 60 }] });
  assert.equal(failedSave.ok, false);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].name, 'Segura');

  const failedDelete = store.remove(store.list()[0].id);
  assert.equal(failedDelete.ok, false);
  assert.equal(store.list().length, 1);
});

test('importa plantillas y alias con su plan completo, y conserva las notas editadas al volver a importar', () => {
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  const own = store.save({
    name: 'Torso',
    items: [{ exercise: 'bench', sets: 2, kg: 20 }],
  }).routine;
  store.setActiveId(own.id);
  const file = { routines: [{
    id: 'example',
    title: 'Torso',
    exercises: [
      { exercise_template_id: '07B38369', title: 'Incline Bench Press (Dumbbell)', notes: 'Primera línea\nSegunda línea',
        pinned_notes: [{ content: 'Primera línea\nSegunda línea' }, { content: 'Banco en posición 2' }],
        rest_seconds: 90, sets: [
          { type: 'warmup', weight_kg: 15, reps: 6 },
          { type: 'normal', weight_kg: 25, rep_range: { start: 8, end: 12 } },
          { type: 'dropset', weight_kg: 0, reps: 12 },
        ] },
      { exercise_template_id: 'custom-template', title: 'EMOM Fondos', sets: [{ duration_seconds: 60 }] },
    ],
  }] };
  assert.deepEqual(store.importHevy(file), { ok: true, added: 1, existing: 0 });
  assert.equal(store.getActiveId(), own.id);
  const saved = store.get('hevy-example');
  assert.equal(saved.items[0].kg, 25);
  assert.equal(saved.items[0].sets, 3);
  assert.equal(saved.items[0].plan.restSeconds, 90);
  assert.equal(saved.items[0].plan.sets[2].weight_kg, 0);
  assert.deepEqual(saved.items[0].plan.sets[1].rep_range, { start: 8, end: 12 });
  assert.equal(saved.items[1].exercise, 'dip');
  assert.equal(saved.items[1].plan.sets[0].duration_seconds, 60);
  assert.equal(saved.items[0].notes, 'Primera línea\nSegunda línea\n\nBanco en posición 2');
  saved.items[0].notes = '  Ajustar el respaldo\nControlar la bajada  ';
  saved.items[1].notes = 'Otra nota';
  saved.items.reverse();
  assert.equal(store.save(saved).ok, true);
  const reloaded = FormaRoutines.createStore(storage, FormaExercises);
  assert.deepEqual(reloaded.importHevy(file), { ok: true, added: 0, existing: 1 });
  assert.equal(reloaded.get(own.id).items[0].notes, '');
  const edited = reloaded.get('hevy-example');
  assert.equal(edited.items[0].notes, 'Otra nota');
  assert.equal(edited.items[1].notes, 'Ajustar el respaldo\nControlar la bajada');
  assert.deepEqual(edited.items[1].plan, saved.items[1].plan);
});

test('revisa el archivo entero antes de importar y conserva las rutinas si falla la escritura', () => {
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  const valid = { id: 'valid', title: 'Válida', exercises: [
    { title: 'EMOM Fondos', exercise_template_id: 'custom-template', sets: [{ reps: 8 }] },
  ] };
  const invalid = { ...valid, id: 'invalid', exercises: [{ title: 'Ejercicio sin correspondencia' }] };
  assert.equal(store.importHevy({ routines: [valid, invalid] }).ok, false);
  assert.deepEqual(store.list(), []);
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  assert.equal(store.importHevy([valid]).ok, false);
  assert.deepEqual(store.list(), []);
});

test('la importación incluida con una instalación solo se aplica una vez', () => {
  const storage = memoryStorage();
  const data = [{ id: 'initial', title: 'Inicial', exercises: [
    { title: 'EMOM Fondos', exercise_template_id: 'custom-template', sets: [{ reps: 6 }] },
  ] }];
  const store = FormaRoutines.createStore(storage, FormaExercises);
  assert.equal(store.importInitialHevy(data).added, 1);
  assert.equal(store.remove('hevy-initial').ok, true);
  const reloaded = FormaRoutines.createStore(storage, FormaExercises);
  assert.equal(reloaded.importInitialHevy(data), undefined);
  assert.deepEqual(reloaded.list(), []);
});

test('registra series por ejercicio, guarda entrenos y recupera el entreno anterior con RIR de Fallo a 10', () => {
  assert.deepEqual(
    FormaRoutines.rirOptions.map(o => o.label),
    ['Fallo', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
  );
  const storage = memoryStorage();
  const store = FormaRoutines.createStore(storage, FormaExercises);
  const { routine } = store.save({
    name: 'Empuje',
    items: [
      { exercise: 'bench', goal: 0, sets: 3, kg: 80, notes: 'Pausa en el pecho' },
      { exercise: 'dip', goal: 0, sets: 2, kg: 10 },
    ],
  });
  const benchSlot = FormaRoutines.exerciseSlotKey(routine.items, 0);
  const dipSlot = FormaRoutines.exerciseSlotKey(routine.items, 1);

  // Sin entrenos previos registrados: no hay registro anterior (la UI muestra "-").
  assert.equal(store.getLastWorkout(routine.id), null);
  assert.equal(store.getPreviousSet(routine.id, benchSlot, 0), null);
  assert.equal(store.saveWorkout(routine.id).ok, false);

  // Rellena las series manualmente y actualiza el comentario del ejercicio.
  assert.equal(store.updateItemNotes(routine.id, 0, 'Pausa de 1 s abajo').ok, true);
  assert.equal(store.updateDraftSet(routine.id, benchSlot, 0, { reps: '10', kg: '80', rir: '2' }), true);
  assert.equal(store.updateDraftSet(routine.id, benchSlot, 1, { reps: '8', kg: '82,5', rir: '0' }), true);
  assert.equal(store.updateDraftSet(routine.id, dipSlot, 0, { reps: '12', kg: '10', rir: '6' }), true);

  // El borrador y el comentario persisten tras recargar la app.
  const midReload = FormaRoutines.createStore(storage, FormaExercises);
  assert.equal(midReload.get(routine.id).items[0].notes, 'Pausa de 1 s abajo');
  assert.deepEqual(midReload.getDraftSet(routine.id, benchSlot, 1), { reps: '8', kg: '82,5', rir: '0' });

  // Valida errores de formato antes de guardar.
  midReload.updateDraftSet(routine.id, benchSlot, 2, { reps: 'abc' });
  assert.equal(midReload.saveWorkout(routine.id).ok, false);
  midReload.updateDraftSet(routine.id, benchSlot, 2, { reps: '' });

  // Guarda el entreno y comprueba que pasa a ser el entreno anterior y limpia el borrador.
  const saved = midReload.saveWorkout(routine.id);
  assert.equal(saved.ok, true);
  assert.equal(saved.recordedSets, 3);

  const nextSession = FormaRoutines.createStore(storage, FormaExercises);
  assert.deepEqual(nextSession.getPreviousSet(routine.id, benchSlot, 0), { reps: 10, kg: 80, rir: '2' });
  assert.deepEqual(nextSession.getPreviousSet(routine.id, benchSlot, 1), { reps: 8, kg: 82.5, rir: '0' });
  assert.deepEqual(nextSession.getPreviousSet(routine.id, benchSlot, 2), { reps: null, kg: null, rir: '' });
  assert.deepEqual(nextSession.getPreviousSet(routine.id, dipSlot, 0), { reps: 12, kg: 10, rir: '6' });
  assert.deepEqual(nextSession.getDraftSet(routine.id, benchSlot, 0), { reps: '', kg: '', rir: '' });

  // La plantilla eliminada deja de ofrecer una referencia de entrenamiento anterior.
  assert.equal(nextSession.remove(routine.id).ok, true);
  assert.equal(nextSession.getLastWorkout(routine.id), null);
});
