// La copia privada usa los mismos identificadores de ejercicios y unidades que Norma.
const { receiptKey } = FormaRoutines;
const file = { directory: 'DATA', path: 'norma-restore.json' };

function findRoutine(routines, candidate) {
  const known = routines.find(r => r.id === candidate.id || r.sourceId === candidate.id ||
    r.sourceId?.endsWith('-' + candidate.id));
  if (known) return known;
  // Las copias sincronizadas antiguas conservan el contenido y pueden haber recibido otro UUID.
  return routines.find(r => r.name.trim() === candidate.name.trim() &&
    r.items.length === candidate.items.length &&
    r.items.every((item, index) => item.exercise === candidate.items[index].exercise));
}

function restoreWorkout(row, routineId) {
  const { id, name, startedAt, savedAt, setsBySlot, notes, comment } = row;
  if (!FormaRoutines.isUuid(id) || !routineId || !name?.trim() || name.length > 80 ||
      !Number.isFinite(startedAt) || !Number.isFinite(savedAt) || savedAt < startedAt ||
      !Object.keys(setsBySlot ?? {}).length) throw new Error('Entrenamiento incompleto en la copia.');
  const sets = {};
  const comments = {};
  for (const [slot, rows] of Object.entries(setsBySlot)) {
    const exercise = slot.replace(/#\d+$/, '');
    if (slot === exercise || !Object.hasOwn(FormaExercises, exercise) || !Array.isArray(rows) || !rows.length) {
      throw new Error('Ejercicio o series desconocidos en la copia.');
    }
    if (typeof notes?.[slot] === 'string') comments[slot] = notes[slot];
    sets[slot] = rows.map((set, i) => {
      const measured = FormaWorkout.measure(set);
      if (measured.error) throw new Error(name + ' · ' + measured.error);
      return { ...measured, number: set.number ?? i + 1 };
    });
  }
  return {
    id, routineId, name, startedAt, savedAt, durationMs: savedAt - startedAt,
    notes: comments, comment: typeof comment === 'string' ? comment : '',
    setsBySlot: sets, updatedAt: savedAt, deletedAt: null, pendingSync: true,
  };
}

function recalculateRecords(logs, added) {
  const entries = Object.values(logs).flat().filter(w => w && w.deletedAt == null);
  entries.sort((a, b) => (a.startedAt ?? a.savedAt) - (b.startedAt ?? b.savedAt));
  const bests = {};
  for (const entry of entries) {
    const { setsBySlot } = entry;
    if (added.has(entry.id)) {
      Object.assign(entry, FormaWorkout.evaluateSets(setsBySlot, bests));
    } else if (entry.records && Object.entries(entry.records).some(([exercise, marks]) =>
      Object.entries(marks).some(([metric, value]) => value <= bests[exercise]?.[metric]))) {
      // Una sesión recuperada anterior puede haber establecido una marca que el móvil desconocía.
      const evaluated = FormaWorkout.evaluateSets(setsBySlot, bests);
      entry.records = evaluated.records;
      entry.recordCount = evaluated.recordCount;
      entry.pendingSync = true;
      entry.updatedAt = Date.now();
    }
    for (const [slot, sets] of Object.entries(setsBySlot ?? {})) {
      for (const set of sets) FormaWorkout.updateBests(bests, slot.replace(/#\d+$/, ''), set);
    }
  }
}

export async function restoreTraining(storage, copy) {
  const { isUuid, storageKey, logsKey } = FormaRoutines;
  if (copy?.format !== 'norma.training.v1' || !isUuid(copy.id) ||
      !Array.isArray(copy.routines) || !Array.isArray(copy.workouts)) {
    throw new Error('La copia de entrenamiento tiene un formato desconocido.');
  }
  if (storage.getItem(receiptKey) === copy.id) return { routines: 0, workouts: 0 };
  const routines = JSON.parse(storage.getItem(storageKey) ?? '[]');
  const logs = JSON.parse(storage.getItem(logsKey) ?? '{}');
  const ids = new Map();
  const originalCount = routines.length;
  for (const candidate of copy.routines) {
    const checked = FormaRoutines.validateDraft(candidate, FormaExercises);
    if (checked.error || !isUuid(candidate.id) || ids.has(candidate.id) || !Number.isFinite(candidate.createdAt)) {
      throw new Error(checked.error || 'Rutina inválida en la copia.');
    }
    const existing = findRoutine(routines, candidate);
    ids.set(candidate.id, existing?.id ?? candidate.id);
    if (existing) continue;
    routines.push({
      ...checked, id: candidate.id, createdAt: candidate.createdAt,
      updatedAt: candidate.createdAt, deletedAt: null, pendingSync: true,
    });
  }

  const known = new Set(Object.values(logs).flat().map(w => w.id));
  const added = new Set();
  const touched = new Set();
  for (const row of copy.workouts) {
    if (known.has(row.id)) continue;
    const workout = restoreWorkout(row, ids.get(row.routineId));
    const history = logs[workout.routineId] ??= [];
    if (history.some(w => w.startedAt === workout.startedAt && w.savedAt === workout.savedAt)) continue;
    history.push(workout);
    known.add(row.id);
    added.add(row.id);
    touched.add(workout.routineId);
  }
  for (const id of touched) logs[id].sort((a, b) => b.savedAt - a.savedAt);
  if (added.size) recalculateRecords(logs, added);

  // IndexedDB confirma la copia y el recibo en la misma transacción.
  const nextRoutines = routines.length > originalCount ? JSON.stringify(routines) : null;
  const nextLogs = added.size ? JSON.stringify(logs) : null;
  if (nextRoutines) storage.setItem(storageKey, nextRoutines);
  if (nextLogs) storage.setItem(logsKey, nextLogs);
  storage.setItem(receiptKey, copy.id);
  if (!await storage.flush()) throw new Error('No se pudo guardar la copia. Comprueba el espacio del dispositivo.');
  return { routines: routines.length - originalCount, workouts: added.size };
}

export async function offerRestore({ fs, storage, cloud, routines }) {
  const present = await fs.stat(file).catch(() => null);
  if (!present) return;
  const { data } = await fs.readFile({ ...file, encoding: 'utf8' });
  const copy = JSON.parse(data);
  if (storage.getItem(receiptKey) === copy.id) {
    await fs.deleteFile(file);
    return;
  }
  const dialog = document.getElementById('restoreTraining');
  const notice = document.getElementById('restoreNotice');
  const message = document.getElementById('restoreMessage');
  const accept = document.getElementById('restoreAccept');
  const cancel = document.getElementById('restoreCancel');
  let account;
  let saving = false;
  function show(state) {
    if (saving) return;
    if (dialog.open && account !== state.session?.user.id) dialog.close();
    // Espera al primer intercambio para detectar las rutinas que ya están en la cuenta.
    notice.hidden = state.status === 'synced' && Boolean(state.session);
    if (!notice.hidden) {
      notice.textContent = state.session
        ? 'Copia de Norma detectada. Se podrá añadir cuando termine la sincronización. Consulta el estado en Perfil.'
        : 'Hay una copia de entrenamientos en el móvil. Inicia sesión en Perfil para recuperarla.';
    }
    if (dialog.open || !state.session || state.status !== 'synced') return;
    account = state.session.user.id;
    const user = state.session.user;
    message.textContent = 'Añadir a ' + (user.email || user.displayName || 'tu cuenta') + ' las ' +
      copy.routines.length + ' rutinas y los ' + copy.workouts.length +
      ' entrenamientos de tu copia de Norma. Se conservarán los registros existentes.';
    dialog.showModal();
  }
  const unsubscribe = cloud.subscribe(show);
  dialog.onclose = () => {
    unsubscribe();
    notice.hidden = true;
    accept.onclick = null;
    cancel.onclick = null;
    dialog.onclose = null;
  };
  cancel.onclick = () => dialog.close();
  accept.onclick = async () => {
    if (saving || cloud.getSession()?.user.id !== account) return;
    if (cloud.getState().status === 'syncing') {
      message.textContent = 'Sincronizando tu cuenta. Vuelve a pulsar el botón en unos segundos.';
      return;
    }
    saving = true;
    dialog.inert = true;
    try {
      const result = await restoreTraining(storage, copy);
      routines.reloadAll();
      cloud.scheduleSync(0);
      unsubscribe();
      message.textContent = 'Se han añadido ' + result.routines + ' rutinas y ' + result.workouts +
        ' entrenamientos al dispositivo. Puedes comprobar la sincronización en Perfil.';
      accept.hidden = true;
      cancel.textContent = 'Cerrar';
      await fs.deleteFile(file).catch(() => {
        message.textContent += ' La copia temporal se retirará al volver a abrir la app.';
      });
    } catch (error) {
      message.textContent = error.message;
    } finally {
      dialog.inert = false;
      saving = false;
    }
  };
  show(cloud.getState());
}
