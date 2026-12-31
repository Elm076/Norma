import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/custom-exercises.js';
import '../www/search.js';
import '../www/performance.js';
import '../www/hevy-routines.js';
import '../www/workout.js';
import '../www/workout-insights.js';
import '../www/workout-storage.js';
import '../www/routines.js';

const C = FormaCustomExercises;
const W = FormaWorkout;
const R = FormaRoutines;

function createStorage() {
  const map = new Map();
  return {
    map,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };
}

function cleanCustomCatalog() {
  for (const [id, entry] of Object.entries(FormaExercises)) {
    if (entry?.custom) delete FormaExercises[id];
  }
  FormaSearch.rebuildIndex();
}

test('valida los campos de un ejercicio personalizado y rechaza entradas inválidas', () => {
  assert.equal(C.trackingTypes.length, 7);
  assert.deepEqual(C.trackingTypes.map(t => t.label), [
    'Peso y repeticiones',
    'Repeticiones con peso corporal',
    'Peso corporal con peso añadido',
    'Duración',
    'Duración y peso',
    'Distancia y duración',
    'Peso y distancia',
  ]);

  assert.equal(C.validate({ name: '', muscle: 'chest', equipment: 'barbell', trackingType: 'weight_reps' }).field, 'name');
  assert.equal(C.validate({ name: 'a'.repeat(61), muscle: 'chest', equipment: 'barbell', trackingType: 'weight_reps' }).field, 'name');
  assert.equal(C.validate({ name: 'Press', muscle: 'chest', equipment: '', trackingType: 'weight_reps' }).field, 'equipment');
  assert.equal(C.validate({ name: 'Press', muscle: 'chest', equipment: 'invalido', trackingType: 'weight_reps' }).field, 'equipment');
  assert.equal(C.validate({ name: 'Press', muscle: 'inexistente', equipment: 'barbell', trackingType: 'weight_reps' }).field, 'muscle');
  assert.equal(C.validate({ name: 'Press', muscle: 'chest', equipment: 'barbell', trackingType: 'otro' }).field, 'trackingType');
  assert.equal(C.validate({ name: 'Press', muscle: 'chest', equipment: 'barbell', trackingType: 'weight_reps', photo: 'javascript:alert(1)' }).field, 'photo');

  // Elimina el músculo primario si se envía también en secundarios y evita duplicados.
  const ok = C.validate({
    name: '  Press en anillas  ',
    muscle: 'chest',
    secondaryMuscles: ['chest', 'triceps', 'shoulders', 'triceps', 'invalido'],
    equipment: 'suspension',
    trackingType: 'weighted_bodyweight',
    photo: '',
  });
  assert.equal(ok.error, undefined);
  assert.equal(ok.name, 'Press en anillas');
  assert.equal(ok.equipment, 'suspension');
  assert.deepEqual(ok.secondaryMuscles, ['triceps', 'shoulders']);
  assert.equal(ok.photo, null);
});

test('crea ejercicios con foto por defecto o foto personalizada, los indexa en buscador, reparto muscular y persiste en rutinas', () => {
  cleanCustomCatalog();
  const storage = createStorage();
  const store = C.createStore(storage);

  // Sin foto → icono por defecto, categoría banda de suspensión.
  const noPhoto = store.save({
    name: 'Fondos en anillas artesanales',
    muscle: 'chest',
    secondaryMuscles: ['triceps', 'shoulders'],
    equipment: 'suspension',
    trackingType: 'bodyweight_reps',
    photo: null,
  });
  assert.equal(noPhoto.ok, true);
  const ex1 = noPhoto.exercise;
  assert.equal(ex1.photo, null);
  assert.equal(ex1.equipment, 'suspension');
  assert.equal(FormaSearch.exerciseThumb(ex1.id).image, C.defaultImage);
  assert.ok(FormaSearch.find('anillas artesanales').includes(ex1.id));
  assert.ok(FormaSearch.find('', 'chest').includes(ex1.id));
  assert.ok(FormaSearch.find('', 'triceps').includes(ex1.id));
  assert.ok(FormaSearch.find('', '', false, 'suspension').includes(ex1.id));
  assert.equal(FormaSearch.find('', '', false, 'barbell').includes(ex1.id), false);

  // Con foto personalizada (data URL JPEG) y categoría máquina.
  const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
  const withPhoto = store.save({
    name: 'Paseo con saco',
    muscle: 'full_body',
    secondaryMuscles: ['forearms', 'glutes'],
    equipment: 'machine',
    trackingType: 'weight_distance',
    photo: samplePhoto,
  });
  assert.equal(withPhoto.ok, true);
  const ex2 = withPhoto.exercise;
  assert.equal(FormaSearch.exerciseThumb(ex2.id).image, samplePhoto);
  assert.ok(FormaSearch.find('', '', false, 'machine').includes(ex2.id));

  // Reparto muscular usa primario (1) + secundarios (0,5 cada uno).
  const dist = FormaInsights.distribution([{ items: [{ exercise: ex1.id, sets: [{ reps: 12 }] }] }]);
  assert.deepEqual(dist, [
    { key: 'chest', count: 1, percent: 50 },
    { key: 'triceps', count: 0.5, percent: 25 },
    { key: 'shoulders', count: 0.5, percent: 25 },
  ]);

  // Guardar rutina con ejercicios personalizados y recargar desde almacenamiento.
  const routines = R.createStore(storage, FormaExercises);
  const savedRoutine = routines.save({
    name: 'Mixto personalizado',
    items: [
      { exercise: ex1.id, sets: 2, kg: 0 },
      { exercise: ex2.id, sets: 2, kg: 40 },
    ],
  });
  assert.equal(savedRoutine.ok, true);

  // Simula reinicio completo: limpiar catálogo en memoria, recargar ejercicios personalizados y luego rutinas.
  cleanCustomCatalog();
  const reloadedCustom = C.createStore(storage);
  assert.equal(reloadedCustom.list().length, 2);
  const reloadedRoutines = R.createStore(storage, FormaExercises);
  const restored = reloadedRoutines.get(savedRoutine.routine.id);
  assert.equal(restored.items.length, 2);
  assert.equal(restored.items[0].exercise, ex1.id);
  assert.equal(restored.items[1].exercise, ex2.id);

  cleanCustomCatalog();
});

test('registra, valida y guarda los 7 tipos de ejercicio en entrenamientos en vivo e historial', () => {
  cleanCustomCatalog();
  const storage = createStorage();
  const customStore = C.createStore(storage);

  const created = {};
  for (const type of C.trackingTypes) {
    const res = customStore.save({
      name: 'Ej ' + type.id,
      muscle: 'full_body',
      secondaryMuscles: ['abdominals'],
      equipment: 'dumbbell',
      trackingType: type.id,
      photo: null,
    });
    assert.equal(res.ok, true);
    created[type.id] = res.exercise;
  }

  const routines = R.createStore(storage, FormaExercises);
  const { routine } = routines.save({
    name: 'Circuito 7 tipos',
    items: C.trackingTypes.map(type => ({ exercise: created[type.id].id, sets: 1, kg: 10 })),
  });
  const session = W.start(routine, routines, 1000);
  routines.persistSession(session);

  const byType = Object.fromEntries(session.items.map(item => [item.trackingType, item]));

  // 1. Peso y repeticiones
  Object.assign(byType.weight_reps.rows[0], { kg: '60', reps: '8', rir: '1' });
  assert.equal(W.toggleSet(session, byType.weight_reps, byType.weight_reps.rows[0], 2000).ok, true);

  // 2. Repeticiones con peso corporal (solo reps + RIR, sin peso)
  assert.equal(byType.bodyweight_reps.rows[0].kg, undefined);
  Object.assign(byType.bodyweight_reps.rows[0], { reps: '15', rir: '2' });
  assert.equal(W.toggleSet(session, byType.bodyweight_reps, byType.bodyweight_reps.rows[0], 3000).ok, true);

  // 3. Peso corporal con peso añadido (peso añadido + reps + RIR)
  Object.assign(byType.weighted_bodyweight.rows[0], { kg: '15', reps: '10', rir: '0' });
  assert.equal(W.toggleSet(session, byType.weighted_bodyweight, byType.weighted_bodyweight.rows[0], 4000).ok, true);

  // 4. Duración (solo tiempo, admite mm:ss o segundos)
  assert.equal(byType.duration.rows[0].kg, undefined);
  byType.duration.rows[0].seconds = '2:75';
  assert.ok(W.toggleSet(session, byType.duration, byType.duration.rows[0], 5000).error);
  byType.duration.rows[0].seconds = '1:30';
  assert.equal(W.toggleSet(session, byType.duration, byType.duration.rows[0], 5000).ok, true);

  // 5. Duración y peso
  Object.assign(byType.weight_duration.rows[0], { kg: '25', seconds: '45' });
  assert.equal(W.toggleSet(session, byType.weight_duration, byType.weight_duration.rows[0], 6000).ok, true);

  // 6. Distancia y duración (kilómetros + tiempo)
  Object.assign(byType.distance_duration.rows[0], { km: '0', seconds: '25:00' });
  assert.ok(W.toggleSet(session, byType.distance_duration, byType.distance_duration.rows[0], 7000).error);
  Object.assign(byType.distance_duration.rows[0], { km: '5,25', seconds: '24:30' });
  assert.equal(W.toggleSet(session, byType.distance_duration, byType.distance_duration.rows[0], 7000).ok, true);

  // 7. Peso y distancia (peso + kilómetros)
  Object.assign(byType.weight_distance.rows[0], { kg: '40', km: '0,4' });
  assert.equal(W.toggleSet(session, byType.weight_distance, byType.weight_distance.rows[0], 8000).ok, true);

  const finished = routines.finishSession(session, 1800000);
  assert.equal(finished.ok, true);
  assert.equal(finished.workout.count, 7);
  // Volumen solo suma ejercicios con peso × repeticiones: (60×8) + (15×10) = 630 kg.
  assert.equal(finished.workout.volume, 630);

  const [history] = routines.getHistory();
  assert.equal(history.items.length, 7);
  const setFor = typeId => history.items.find(i => i.exercise === created[typeId].id).sets[0];

  assert.equal(setFor('weight_reps').kg, 60);
  assert.equal(setFor('weight_reps').reps, 8);
  assert.equal(setFor('bodyweight_reps').kg, null);
  assert.equal(setFor('bodyweight_reps').reps, 15);
  assert.equal(setFor('bodyweight_reps').rm, null);
  assert.equal(setFor('weighted_bodyweight').kg, 15);
  assert.equal(setFor('weighted_bodyweight').reps, 10);
  assert.equal(setFor('duration').kg, null);
  assert.equal(setFor('duration').seconds, 90);
  assert.equal(setFor('weight_duration').kg, 25);
  assert.equal(setFor('weight_duration').seconds, 45);
  assert.equal(setFor('distance_duration').km, 5.25);
  assert.equal(setFor('distance_duration').seconds, 1470);
  assert.equal(setFor('weight_distance').kg, 40);
  assert.equal(setFor('weight_distance').km, 0.4);

  // Marcas y recuperación de serie anterior (getPreviousSet).
  const bests = routines.getBests();
  assert.equal(bests[created.bodyweight_reps.id].reps, 15);
  assert.equal(bests[created.duration.id].seconds, 90);
  assert.equal(bests[created.weight_duration.id].kg, 25);
  assert.equal(bests[created.weight_duration.id].seconds, 45);
  assert.equal(bests[created.distance_duration.id].km, 5.25);
  assert.equal(bests[created.weight_distance.id].km, 0.4);

  assert.deepEqual(
    routines.getPreviousSet(routine.id, byType.distance_duration.slot, 0),
    { reps: null, kg: null, rir: '', seconds: 1470, km: 5.25 }
  );

  cleanCustomCatalog();
});

test('eliminar un ejercicio personalizado limpia rutinas, bloquea si está en sesión activa y conserva el historial previo', () => {
  cleanCustomCatalog();
  const storage = createStorage();
  const customStore = C.createStore(storage);
  const { exercise: customEx } = customStore.save({
    name: 'Prensa inclinada especial',
    muscle: 'quadriceps',
    secondaryMuscles: ['glutes'],
    equipment: 'machine',
    trackingType: 'weight_reps',
    photo: null,
  });

  const routines = R.createStore(storage, FormaExercises);
  const { routine: mixed } = routines.save({
    name: 'Pierna mixta',
    items: [
      { exercise: 'squat', sets: 3, kg: 80 },
      { exercise: customEx.id, sets: 3, kg: 100 },
    ],
  });
  const { routine: solo } = routines.save({
    name: 'Solo prensa especial',
    items: [{ exercise: customEx.id, sets: 2, kg: 100 }],
  });

  // Registra un entreno histórico y deja otra sesión activa usando el ejercicio.
  const s1 = W.start(solo, routines, 1000);
  routines.persistSession(s1);
  Object.assign(s1.items[0].rows[0], { kg: '100', reps: '10', rir: '1' });
  W.toggleSet(s1, s1.items[0], s1.items[0].rows[0], 2000);
  assert.equal(routines.finishSession(s1, 60000).ok, true);

  const live = W.start(mixed, routines, 70000);
  routines.persistSession(live);
  assert.equal(routines.countExerciseReferences(customEx.id).activeSession, true);
  assert.equal(routines.removeExerciseReferences(customEx.id).ok, false);

  // Tras descartar la sesión activa, cuenta referencias y permite eliminar limpiamente.
  routines.discardSession(live);
  assert.deepEqual(routines.countExerciseReferences(customEx.id), {
    activeSession: false,
    routineCount: 2,
    emptiedRoutines: 1,
  });

  const refRemoval = routines.removeExerciseReferences(customEx.id);
  assert.deepEqual(refRemoval, { ok: true, updated: 1, removed: 1 });
  assert.equal(customStore.remove(customEx.id).ok, true);

  // Ya no aparece en catálogo ni en buscador.
  assert.equal(Object.hasOwn(FormaExercises, customEx.id), false);
  assert.equal(FormaSearch.find('Prensa inclinada especial').length, 0);

  // La rutina mixta conserva squat, la rutina solo queda borrada (soft delete) y el historial sigue legible.
  const reloadedRoutines = R.createStore(storage, FormaExercises);
  assert.equal(reloadedRoutines.get(mixed.id).items.length, 1);
  assert.equal(reloadedRoutines.get(mixed.id).items[0].exercise, 'squat');
  assert.equal(reloadedRoutines.get(solo.id), null);
  assert.equal(reloadedRoutines.getHistory().length, 1);
  assert.equal(reloadedRoutines.getHistory()[0].items[0].sets[0].kg, 100);

  cleanCustomCatalog();
});

test('editar un entrenamiento guardado con ejercicios personalizados de distintos tipos recalcula valores y marcas', () => {
  cleanCustomCatalog();
  const storage = createStorage();
  const customStore = C.createStore(storage);
  const { exercise: run } = customStore.save({
    name: 'Carrera exterior',
    muscle: 'cardio',
    secondaryMuscles: ['quadriceps'],
    equipment: 'none',
    trackingType: 'distance_duration',
    photo: null,
  });
  const { exercise: plank } = customStore.save({
    name: 'Plancha libre',
    muscle: 'abdominals',
    secondaryMuscles: [],
    equipment: 'none',
    trackingType: 'duration',
    photo: null,
  });

  const routines = R.createStore(storage, FormaExercises);
  const { routine } = routines.save({
    name: 'Cardio y core',
    items: [
      { exercise: run.id, sets: 1, kg: 0 },
      { exercise: plank.id, sets: 1, kg: 0 },
    ],
  });
  const session = W.start(routine, routines, 1000);
  routines.persistSession(session);
  Object.assign(session.items[0].rows[0], { km: '5', seconds: '25:00' });
  W.toggleSet(session, session.items[0], session.items[0].rows[0], 2000);
  Object.assign(session.items[1].rows[0], { seconds: '60' });
  W.toggleSet(session, session.items[1], session.items[1].rows[0], 3000);
  const saved = routines.finishSession(session, 1600000, 'Buen ritmo');
  assert.equal(saved.ok, true);

  const [before] = routines.getHistory();
  const edited = routines.updateWorkout(saved.workout.id, {
    durationMs: 1800000,
    comment: 'Ajustado a 30 min',
    items: [
      { slot: before.items[0].slot, exercise: run.id, trackingType: 'distance_duration', sets: [{ km: '6,5', seconds: '30:00' }] },
      { slot: before.items[1].slot, exercise: plank.id, trackingType: 'duration', sets: [{ seconds: '1:30' }] },
    ],
  });
  assert.equal(edited.ok, true);
  const [after] = R.createStore(storage, FormaExercises).getHistory();
  assert.equal(after.comment, 'Ajustado a 30 min');
  assert.equal(after.items[0].sets[0].km, 6.5);
  assert.equal(after.items[0].sets[0].seconds, 1800);
  assert.equal(after.items[1].sets[0].seconds, 90);
  assert.equal(routines.getBests()[run.id].km, 6.5);
  assert.equal(routines.getBests()[plank.id].seconds, 90);

  cleanCustomCatalog();
});
