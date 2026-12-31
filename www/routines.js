// Gestión y persistencia local de rutinas de entrenamiento.
globalThis.FormaRoutines = (() => {
  const storageKey = 'forma.routines.v1';
  const activeKey = 'forma.routines.active.v1';
  const initialImportKey = 'forma.routines.hevy-initial.v1';
  const logsKey = 'forma.routines.logs.v1';
  const draftsKey = 'forma.routines.drafts.v1';
  const sessionKey = 'forma.workout.session.v1';
  const maxNameLength = 60;
  const maxSets = 20;
  const maxKg = 999;
  const maxReps = 999;
  const maxNotesLength = 4000;
  const rirOptions = Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: i ? String(i) : 'Fallo' }));
  const validRir = new Set(rirOptions.map(option => option.value));

  const clone = value => JSON.parse(JSON.stringify(value));
  const round2 = value => Math.round(value * 100) / 100;
  const formatNum = value => String(round2(value)).replace('.', ',');
  const notesText = value => typeof value === 'string' ? value.trim() : '';

  function exerciseSlotKey(items, index) {
    const target = items[index]?.exercise;
    if (!target) return '';
    let occurrence = 0;
    for (let i = 0; i < index; i++) {
      if (items[i]?.exercise === target) occurrence++;
    }
    return target + '#' + occurrence;
  }

  function parseReps(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!/^\d+$/.test(text)) return NaN;
    const value = Number(text);
    return value >= 1 && value <= maxReps ? value : NaN;
  }

  function parseLoggedKg(raw) {
    if (raw === null || raw === undefined) return null;
    const text = String(raw).trim().replace(',', '.');
    if (!text) return null;
    if (!/^\d*(\.\d{0,2})?$/.test(text)) return NaN;
    const value = Number(text);
    return Number.isFinite(value) && value >= 0 && value <= maxKg ? round2(value) : NaN;
  }

  function sanitizeRir(raw) {
    const text = String(raw ?? '').trim();
    return validRir.has(text) ? text : '';
  }

  function itemDetails(raw) {
    const plan = FormaHevyRoutines.normalizePlan(raw.plan);
    // Un cero explícito permite desactivar el descanso de un plan de Hevy.
    const rest = Number(raw.restSeconds ?? plan?.restSeconds ?? 0);
    return {
      notes: notesText(raw.notes).slice(0, maxNotesLength),
      restSeconds: Number.isSafeInteger(rest) && rest > 0 && rest <= 86400 ? rest : 0,
      ...(plan && { plan }),
    };
  }

  function parseDecimal(raw, fallback = 0) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    const text = String(raw ?? '').trim().replace(',', '.');
    if (!text) return fallback;
    if (!/^\d*(\.\d{0,2})?$/.test(text)) return NaN;
    return Number(text);
  }

  function defaultKg(id) {
    return id === 'bench' || id === 'squat' ? 20 : 0;
  }

  function normalizeItem(raw, exercises) {
    if (!raw || typeof raw !== 'object') return null;
    if (!exercises || !Object.hasOwn(exercises, raw.exercise)) return null;
    const details = exercises[raw.exercise];
    const goal = Number(raw.goal) === 1 ? 1 : 0;
    const parsedSets = Number(raw.sets);
    const sets = Number.isFinite(parsedSets) ? Math.min(maxSets, Math.max(1, Math.round(parsedSets))) : 3;
    const parsedKg = parseDecimal(raw.kg, 0);
    if (!Number.isFinite(parsedKg) || parsedKg < 0 || parsedKg > maxKg) return null;
    const parsedBody = details.load === 'system' ? parseDecimal(raw.bodyKg, 0) : 0;
    if (!Number.isFinite(parsedBody) || parsedBody < 0 || parsedBody > maxKg) return null;
    const rawRatio = Number(raw.ratio);
    const ratio = details.load === 'pulley' && (rawRatio === 1 || rawRatio === 0.5) ? rawRatio : 0;
    return {
      exercise: raw.exercise,
      goal,
      sets,
      kg: round2(parsedKg),
      bodyKg: round2(parsedBody),
      ratio,
      ...itemDetails(raw),
    };
  }

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isUuid = value => typeof value === 'string' && uuidPattern.test(value);

  function makeId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const n = Math.floor(Math.random() * 16);
      return (ch === 'x' ? n : ((n & 0x3) | 0x8)).toString(16);
    });
  }

  function normalizeRoutine(raw, exercises) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, maxNameLength) : '';
    if (!name || !Array.isArray(raw.items)) return null;
    const items = raw.items.map(item => normalizeItem(item, exercises)).filter(Boolean);
    if (!items.length) return null;
    const now = Date.now();
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId();
    const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
    const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;
    const deletedAt = Number.isFinite(raw.deletedAt) ? raw.deletedAt : null;
    const pendingSync = Boolean(raw.pendingSync);
    const sourceId = typeof raw.sourceId === 'string' && raw.sourceId.trim() ? raw.sourceId.trim() : null;
    return {
      id,
      name,
      items,
      createdAt,
      updatedAt,
      deletedAt,
      pendingSync,
      ...(sourceId && { sourceId }),
    };
  }

  function validateDraft(input, exercises) {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) return { error: 'Indica un nombre para la rutina.' };
    if (name.length > maxNameLength) return { error: 'El nombre puede tener como máximo ' + maxNameLength + ' caracteres.' };
    if (!Array.isArray(input.items) || !input.items.length) {
      return { error: 'Añade al menos un ejercicio a la rutina.' };
    }
    const items = [];
    for (let i = 0; i < input.items.length; i++) {
      const raw = input.items[i];
      if (!exercises || !Object.hasOwn(exercises, raw?.exercise)) {
        return { error: 'El ejercicio #' + (i + 1) + ' no existe en el catálogo.' };
      }
      const details = exercises[raw.exercise];
      if (notesText(raw.notes).length > maxNotesLength) {
        return { error: 'Las notas de ' + details.name + ' pueden tener hasta ' + maxNotesLength + ' caracteres.' };
      }
      const sets = Number(raw.sets);
      if (!Number.isInteger(sets) || sets < 1 || sets > maxSets) {
        return { error: 'Revisa las series de ' + details.name + ' (entre 1 y ' + maxSets + ').' };
      }
      const rest = Number(raw.restSeconds ?? 0);
      if (!Number.isInteger(rest) || rest < 0 || rest > 86400) {
        return { error: 'Revisa el descanso de ' + details.name + '. Usa segundos enteros o deja el campo vacío.' };
      }
      const kg = parseDecimal(raw.kg, 0);
      if (!Number.isFinite(kg) || kg < 0 || kg > maxKg) {
        return { error: 'Revisa el peso de ' + details.name + ' (entre 0 y ' + maxKg + ' kg).' };
      }
      const bodyKg = details.load === 'system' ? parseDecimal(raw.bodyKg, 0) : 0;
      if (!Number.isFinite(bodyKg) || bodyKg < 0 || bodyKg > maxKg) {
        return { error: 'Revisa el peso corporal en ' + details.name + '.' };
      }
      const ratio = details.load === 'pulley' && [1, 0.5].includes(Number(raw.ratio)) ? Number(raw.ratio) : 0;
      items.push({
        exercise: raw.exercise,
        goal: Number(raw.goal) === 1 ? 1 : 0,
        sets,
        kg: round2(kg),
        bodyKg: round2(bodyKg),
        ratio,
        ...itemDetails(raw),
      });
    }
    return { name, items };
  }

  let deviceStorage;
  async function prepareStorage() {
    const keys = [storageKey, initialImportKey, logsKey, draftsKey, sessionKey, activeKey];
    if (globalThis.FormaCustomExercises?.storageKey) keys.push(globalThis.FormaCustomExercises.storageKey);
    deviceStorage = await FormaWorkoutStorage.open(keys);
    return deviceStorage;
  }

  function stripWorkoutVideos(setsBySlot) {
    const clean = {};
    for (const [slot, rows] of Object.entries(setsBySlot ?? {})) {
      if (!Array.isArray(rows)) continue;
      clean[slot] = rows.map(row => {
        if (!row || typeof row !== 'object') return row;
        if (!row.analysis?.video) return clone(row);
        const copy = clone(row);
        delete copy.analysis.video;
        return copy;
      });
    }
    return clean;
  }

  function createStore(storage = deviceStorage ?? globalThis.localStorage, exercises = globalThis.FormaExercises) {
    let routines = [];
    let activeId = null;
    let drafts = {};
    let logs = {};
    let bests = null;
    const listeners = new Set();

    const isActiveRoutine = routine => !!routine && routine.deletedAt == null;

    function notify(kind) {
      for (const listener of listeners) {
        try { listener(kind); } catch {}
      }
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    function readRaw(key) {
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    }

    function writeRaw(key, value) {
      if (!storage) return true;
      try {
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    }

    function readJsonObject(key) {
      const raw = readRaw(key);
      if (!raw) return {};
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }

    // En móvil no se anuncia el guardado hasta que la transacción se haya confirmado en disco.
    async function commit(result) {
      if (!result?.ok || !storage?.flush || await storage.flush()) return result;
      load();
      return { ok: false, error: 'No se pudieron guardar los cambios. Comprueba el espacio disponible y vuelve a intentarlo.' };
    }

    function load() {
      const raw = readRaw(storageKey);
      let parsed = [];
      if (raw) {
        try {
          const data = JSON.parse(raw);
          if (Array.isArray(data)) parsed = data;
        } catch {
          parsed = [];
        }
      }
      const seen = new Set();
      routines = [];
      for (const entry of parsed) {
        const clean = normalizeRoutine(entry, exercises);
        if (!clean || seen.has(clean.id)) continue;
        seen.add(clean.id);
        routines.push(clean);
      }
      const savedActive = readRaw(activeKey);
      activeId = routines.some(r => r.id === savedActive && isActiveRoutine(r)) ? savedActive : null;
      drafts = readJsonObject(draftsKey);
      logs = readJsonObject(logsKey);
      // Fija el nombre y asegura identificador en entrenos antiguos antes de poder editarlos o borrar su plantilla.
      let renamed = false;
      for (const routine of routines) {
        const history = logs[routine.id];
        if (!Array.isArray(history)) continue;
        for (const workout of history) {
          if (workout?.setsBySlot && !workout.name) {
            workout.name = routine.name;
            renamed = true;
          }
        }
      }
      for (const history of Object.values(logs)) {
        if (!Array.isArray(history)) continue;
        for (const workout of history) {
          if (workout?.setsBySlot && !workout.id) {
            workout.id = makeId();
            renamed = true;
          }
        }
      }
      if (renamed) writeRaw(logsKey, JSON.stringify(logs));
      bests = null;
      const session = getSession();
      if (session) activeId = session.routineId;
      return list();
    }

    function list() {
      return clone(routines.filter(isActiveRoutine));
    }

    function listAll() {
      return clone(routines);
    }

    function get(id) {
      const found = routines.find(r => r.id === id && isActiveRoutine(r));
      return found ? clone(found) : null;
    }

    function getActiveId() {
      return routines.some(r => r.id === activeId && isActiveRoutine(r)) ? activeId : null;
    }

    function setActiveId(id) {
      const next = routines.some(r => r.id === id && isActiveRoutine(r)) ? id : null;
      activeId = next;
      writeRaw(activeKey, next);
      return activeId;
    }

    function save(input) {
      const checked = validateDraft(input, exercises);
      if (checked.error) return { ok: false, error: checked.error };
      const now = Date.now();
      const index = input?.id ? routines.findIndex(r => r.id === input.id) : -1;
      const existing = index >= 0 ? routines[index] : null;
      const record = {
        id: existing ? existing.id : (typeof input?.id === 'string' && input.id.trim() ? input.id.trim() : makeId()),
        name: checked.name,
        items: checked.items,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
        deletedAt: null,
        pendingSync: true,
        ...(existing?.sourceId ? { sourceId: existing.sourceId } : {}),
      };
      const next = existing
        ? routines.map((r, i) => (i === index ? record : r))
        : [record, ...routines];
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar la rutina en el dispositivo. Comprueba el almacenamiento.' };
      }
      routines = next;
      notify('routine');
      return { ok: true, routine: clone(record) };
    }

    function remove(id) {
      if (getSession()?.routineId === id) {
        return { ok: false, error: 'Finaliza o descarta el entrenamiento en curso antes de eliminar esta rutina.' };
      }
      const index = routines.findIndex(r => r.id === id && isActiveRoutine(r));
      if (index < 0) return { ok: false, error: 'Rutina no encontrada.' };
      const now = Date.now();
      // Borrado lógico (soft delete) para sincronización anti-zombi entre dispositivos.
      const next = routines.map((routine, i) => (
        i === index ? { ...routine, deletedAt: now, updatedAt: now, pendingSync: true } : routine
      ));
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo actualizar el almacenamiento del dispositivo.' };
      }
      routines = next;
      if (activeId === id) setActiveId(null);
      if (Object.hasOwn(drafts, id)) {
        delete drafts[id];
        writeRaw(draftsKey, JSON.stringify(drafts));
      }
      notify('routine');
      return { ok: true };
    }

    function countExerciseReferences(exerciseId) {
      const activeSession = !!getSession()?.items?.some(item => item.exercise === exerciseId);
      let routineCount = 0;
      let emptiedRoutines = 0;
      for (const routine of routines) {
        if (!isActiveRoutine(routine)) continue;
        if (!routine.items.some(item => item.exercise === exerciseId)) continue;
        routineCount++;
        if (routine.items.every(item => item.exercise === exerciseId)) emptiedRoutines++;
      }
      return { activeSession, routineCount, emptiedRoutines };
    }

    function removeExerciseReferences(exerciseId) {
      if (getSession()?.items?.some(item => item.exercise === exerciseId)) {
        return { ok: false, error: 'Finaliza o descarta el entrenamiento en curso antes de eliminar este ejercicio.' };
      }
      const now = Date.now();
      let updated = 0;
      let removed = 0;
      const nextDrafts = clone(drafts);
      let draftsChanged = false;
      const next = routines.map(routine => {
        if (!isActiveRoutine(routine) || !routine.items.some(item => item.exercise === exerciseId)) return routine;
        const remaining = routine.items.filter(item => item.exercise !== exerciseId);
        if (remaining.length) {
          updated++;
          return { ...routine, items: remaining, updatedAt: now, pendingSync: true };
        }
        removed++;
        if (activeId === routine.id) setActiveId(null);
        if (Object.hasOwn(nextDrafts, routine.id)) {
          delete nextDrafts[routine.id];
          draftsChanged = true;
        }
        return { ...routine, deletedAt: now, updatedAt: now, pendingSync: true };
      });
      if (!updated && !removed) return { ok: true, updated: 0, removed: 0 };
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudieron actualizar las rutinas en el dispositivo.' };
      }
      routines = next;
      if (draftsChanged) {
        writeRaw(draftsKey, JSON.stringify(nextDrafts));
        drafts = nextDrafts;
      }
      notify('routine');
      return { ok: true, updated, removed };
    }

    function updateItemNotes(routineId, itemIndex, rawNotes) {
      const idx = routines.findIndex(r => r.id === routineId && isActiveRoutine(r));
      if (idx < 0 || !routines[idx].items[itemIndex]) return { ok: false, error: 'Ejercicio no encontrado.' };
      const cleanNotes = typeof rawNotes === 'string' ? rawNotes.slice(0, maxNotesLength) : '';
      const next = routines.map((routine, rIdx) => {
        if (rIdx !== idx) return routine;
        return {
          ...routine,
          updatedAt: Date.now(),
          pendingSync: true,
          items: routine.items.map((item, iIdx) => (
            iIdx === itemIndex ? { ...item, notes: cleanNotes } : item
          )),
        };
      });
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar el comentario en el dispositivo.' };
      }
      routines = next;
      notify('routine');
      return { ok: true };
    }

    function getDraftSet(routineId, slotKey, setIndex) {
      const entry = drafts?.[routineId]?.[slotKey]?.[setIndex];
      return {
        reps: typeof entry?.reps === 'string' ? entry.reps : '',
        kg: typeof entry?.kg === 'string' ? entry.kg : '',
        rir: sanitizeRir(entry?.rir),
      };
    }

    function updateDraftSet(routineId, slotKey, setIndex, patch) {
      if (!routineId || !slotKey || setIndex < 0 || setIndex >= maxSets) return false;
      const nextDrafts = clone(drafts);
      if (!nextDrafts[routineId] || typeof nextDrafts[routineId] !== 'object') nextDrafts[routineId] = {};
      if (!Array.isArray(nextDrafts[routineId][slotKey])) nextDrafts[routineId][slotKey] = [];
      const current = getDraftSet(routineId, slotKey, setIndex);
      nextDrafts[routineId][slotKey][setIndex] = {
        reps: patch.reps !== undefined ? String(patch.reps).slice(0, 4) : current.reps,
        kg: patch.kg !== undefined ? String(patch.kg).slice(0, 6) : current.kg,
        rir: patch.rir !== undefined ? sanitizeRir(patch.rir) : current.rir,
      };
      if (!writeRaw(draftsKey, JSON.stringify(nextDrafts))) return false;
      drafts = nextDrafts;
      return true;
    }

    function getLastWorkout(routineId) {
      if (!routines.some(routine => routine.id === routineId && isActiveRoutine(routine))) return null;
      const listForRoutine = logs?.[routineId];
      if (!Array.isArray(listForRoutine) || !listForRoutine.length) return null;
      const active = listForRoutine.find(entry => entry && entry.deletedAt == null);
      return active ? clone(active) : null;
    }

    function getPreviousSet(routineId, slotKey, setIndex) {
      const last = logs?.[routineId]?.find(entry => entry && entry.deletedAt == null);
      const entries = last?.setsBySlot?.[slotKey];
      if (!Array.isArray(entries)) return null;
      const entry = entries[0]?.number != null ? entries.find(row => row?.number === setIndex + 1) : entries[setIndex];
      if (!entry || typeof entry !== 'object') return null;
      return {
        reps: typeof entry.reps === 'number' && Number.isFinite(entry.reps) ? entry.reps : null,
        kg: typeof entry.kg === 'number' && Number.isFinite(entry.kg) ? entry.kg : null,
        rir: sanitizeRir(entry.rir),
        ...(entry.seconds > 0 && { seconds: entry.seconds }),
        ...(entry.km > 0 && { km: entry.km }),
      };
    }

    function saveWorkout(routineId) {
      const routine = routines.find(r => r.id === routineId && isActiveRoutine(r));
      if (!routine) return { ok: false, error: 'Rutina no encontrada.' };
      const setsBySlot = {};
      let recordedCount = 0;

      for (let i = 0; i < routine.items.length; i++) {
        const item = routine.items[i];
        const details = exercises?.[item.exercise];
        const slotKey = exerciseSlotKey(routine.items, i);
        const rows = [];
        for (let s = 0; s < item.sets; s++) {
          const entry = getDraftSet(routineId, slotKey, s);
          const reps = parseReps(entry.reps);
          if (Number.isNaN(reps)) {
            return { ok: false, error: 'Revisa las repeticiones en ' + (details?.name || 'el ejercicio') + ' (serie ' + (s + 1) + ').' };
          }
          const kg = parseLoggedKg(entry.kg);
          if (Number.isNaN(kg)) {
            return { ok: false, error: 'Revisa el peso en ' + (details?.name || 'el ejercicio') + ' (serie ' + (s + 1) + ').' };
          }
          const rir = sanitizeRir(entry.rir);
          if (reps !== null || kg !== null) recordedCount++;
          rows.push({ reps, kg, rir });
        }
        setsBySlot[slotKey] = rows;
      }

      if (!recordedCount) {
        return { ok: false, error: 'Introduce al menos una serie (repeticiones o peso) antes de guardar el entreno.' };
      }

      const workout = { id: makeId(), routineId, name: routine.name, savedAt: Date.now(), setsBySlot };
      return appendWorkout(workout, recordedCount);
    }

    function appendWorkout(workout, recordedCount) {
      const { routineId } = workout;
      const now = Date.now();
      const normalizedWorkout = {
        ...workout,
        id: workout.id || makeId(),
        updatedAt: Number.isFinite(workout.updatedAt) ? workout.updatedAt : (workout.savedAt ?? now),
        deletedAt: null,
        pendingSync: true,
      };
      const existingLogs = Array.isArray(logs[routineId]) ? logs[routineId] : [];
      const nextLogs = {
        ...logs,
        [routineId]: [normalizedWorkout, ...existingLogs],
      };
      const nextDrafts = clone(drafts);
      delete nextDrafts[routineId];

      if (!writeRaw(logsKey, JSON.stringify(nextLogs))) {
        return { ok: false, error: 'No se pudo guardar el entrenamiento en el dispositivo.' };
      }
      writeRaw(draftsKey, JSON.stringify(nextDrafts));
      logs = nextLogs;
      bests = null;
      drafts = nextDrafts;
      notify('workout');
      return { ok: true, workout: clone(normalizedWorkout), recordedSets: recordedCount };
    }

    function activeLogsMap() {
      const clean = {};
      for (const [routineId, workouts] of Object.entries(logs)) {
        if (!Array.isArray(workouts)) continue;
        const visible = workouts.filter(w => w && w.deletedAt == null);
        if (visible.length) clean[routineId] = visible;
      }
      return clean;
    }

    function getBests() {
      bests ??= FormaWorkout.history(activeLogsMap());
      return clone(bests);
    }

    function getHistory() {
      return FormaWorkout.timeline(activeLogsMap(), routines);
    }

    function getSession() {
      const raw = readJsonObject(sessionKey);
      if (!raw.id || logs[raw.routineId]?.[0]?.id === raw.id || !routines.some(r => r.id === raw.routineId && isActiveRoutine(r))) return null;
      return FormaWorkout.readSession(raw, exercises);
    }

    function persistSession(session, onFailure) {
      if (!writeRaw(sessionKey, JSON.stringify(session))) return false;
      if (activeId !== session.routineId) setActiveId(session.routineId);
      if (onFailure && storage?.flush) storage.flush().then(ok => { if (!ok) onFailure(); });
      return true;
    }

    function finishSession(session, now = Date.now(), comment) {
      if (!session || getSession()?.id !== session.id) {
        return { ok: false, error: 'Esta sesión ya no está activa.' };
      }
      const previous = getBests();
      const stats = FormaWorkout.summarize(session, previous);
      if (!stats.count) return { ok: false, error: 'Marca al menos una serie como realizada antes de finalizar.' };
      const notes = Object.fromEntries(session.items.filter(item => item.notes && stats.setsBySlot[item.slot])
        .map(item => [item.slot, item.notes]));
      const cleanComment = notesText(comment ?? session.comment).slice(0, maxNotesLength);
      const result = appendWorkout({
        id: session.id, routineId: session.routineId, name: session.name, notes,
        ...(cleanComment ? { comment: cleanComment } : {}),
        startedAt: session.startedAt, savedAt: now,
        durationMs: FormaWorkout.elapsed(session, now), ...stats,
      }, stats.count);
      if (!result.ok) return result;
      writeRaw(sessionKey, null);
      setActiveId(null);
      return result;
    }

    function updateWorkout(workoutId, draft) {
      if (!workoutId || !draft || typeof draft !== 'object') {
        return { ok: false, error: 'Datos de entrenamiento inválidos.' };
      }
      let targetRoutineId = null;
      let targetIndex = -1;
      for (const [routineId, entries] of Object.entries(logs)) {
        if (!Array.isArray(entries)) continue;
        const idx = entries.findIndex(w => w && w.deletedAt == null && w.id === workoutId);
        if (idx >= 0) {
          targetRoutineId = routineId;
          targetIndex = idx;
          break;
        }
      }
      if (targetRoutineId == null || targetIndex < 0) {
        return { ok: false, error: 'Entrenamiento no encontrado.' };
      }

      const nextLogs = clone(logs);
      const existing = nextLogs[targetRoutineId][targetIndex];
      const originalVideos = new Set(
        Object.values(existing.setsBySlot ?? {}).flat().map(row => row?.analysis?.video).filter(Boolean)
      );

      let nextDuration = existing.durationMs;
      if (Object.hasOwn(draft, 'durationMs')) {
        if (draft.durationMs === null || draft.durationMs === '') {
          nextDuration = undefined;
        } else {
          const ms = Number(draft.durationMs);
          if (!Number.isFinite(ms) || ms < 0 || ms > 359999000) {
            return { ok: false, error: 'Revisa la duración del entrenamiento.' };
          }
          nextDuration = Math.round(ms);
        }
      }

      let nextComment = typeof existing.comment === 'string' ? existing.comment : '';
      if (Object.hasOwn(draft, 'comment')) {
        const rawComment = typeof draft.comment === 'string' ? draft.comment.trim() : '';
        if (rawComment.length > maxNotesLength) {
          return { ok: false, error: 'El comentario puede tener hasta ' + maxNotesLength + ' caracteres.' };
        }
        nextComment = rawComment;
      }

      const setsChanged = Object.hasOwn(draft, 'items');
      let nextSetsBySlot = existing.setsBySlot ?? {};
      let nextNotes = existing.notes && typeof existing.notes === 'object' ? { ...existing.notes } : {};
      if (setsChanged) {
        if (!Array.isArray(draft.items)) {
          return { ok: false, error: 'Revisa los ejercicios del entrenamiento.' };
        }
        nextSetsBySlot = {};
        const updatedNotes = {};
        const usedSlots = new Set();
        const occurrences = {};
        for (let i = 0; i < draft.items.length; i++) {
          const item = draft.items[i];
          if (!item || !Array.isArray(item.sets) || !item.sets.length) continue;
          const rawSlot = typeof item.slot === 'string' && item.slot.trim() ? item.slot.trim() : '';
          const exercise = item.exercise || rawSlot.replace(/#\d+$/, '');
          if (!exercise) return { ok: false, error: 'Ejercicio inválido en el entrenamiento.' };
          let slot = rawSlot && !usedSlots.has(rawSlot) ? rawSlot : '';
          if (!slot) {
            let n = occurrences[exercise] ?? 0;
            while (usedSlots.has(exercise + '#' + n)) n++;
            slot = exercise + '#' + n;
            occurrences[exercise] = n + 1;
          }
          usedSlots.add(slot);
          const details = exercises?.[exercise];
          const explicitType = item.trackingType || (details?.custom ? details.trackingType : null);
          const measuredRows = [];
          for (let s = 0; s < item.sets.length; s++) {
            const rawSet = item.sets[s];
            if (!rawSet || typeof rawSet !== 'object') {
              return { ok: false, error: 'Serie inválida en ' + (details?.name || 'el ejercicio') + '.' };
            }
            const setType = explicitType || (
              rawSet.km != null && rawSet.seconds != null ? 'distance_duration' :
              rawSet.km != null ? 'weight_distance' :
              rawSet.seconds != null && rawSet.kg === undefined ? 'duration' :
              rawSet.seconds != null ? 'weight_duration' :
              rawSet.kg === undefined && rawSet.reps != null ? 'bodyweight_reps' :
              'weight_reps'
            );
            const input = {};
            if (['weight_reps', 'weighted_bodyweight', 'weight_duration', 'weight_distance'].includes(setType)) {
              input.kg = rawSet.kg ?? '';
            }
            if (['weight_reps', 'bodyweight_reps', 'weighted_bodyweight'].includes(setType)) {
              input.reps = String(rawSet.reps ?? '').trim();
              input.rir = String(rawSet.rir ?? '').trim();
            }
            if (['duration', 'weight_duration', 'distance_duration'].includes(setType)) {
              input.seconds = String(rawSet.seconds ?? '').trim();
            }
            if (['distance_duration', 'weight_distance'].includes(setType)) {
              input.km = String(rawSet.km ?? '').trim();
            }
            const measured = FormaWorkout.measure(input, setType);
            if (measured.error) {
              return {
                ok: false,
                error: (details?.name || 'Ejercicio') + ' · Serie ' + (s + 1) + ': ' + measured.error,
                itemIndex: i,
                setIndex: s,
                field: measured.field,
              };
            }
            measured.number = s + 1;
            if (rawSet.analysis) measured.analysis = clone(rawSet.analysis);
            if (rawSet.goal === 1 || rawSet.analysis?.goal === 1) measured.goal = 1;
            measuredRows.push(measured);
          }
          nextSetsBySlot[slot] = measuredRows;
          const noteValue = Object.hasOwn(item, 'notes')
            ? notesText(item.notes).slice(0, maxNotesLength)
            : notesText(existing.notes?.[slot]).slice(0, maxNotesLength);
          if (noteValue) updatedNotes[slot] = noteValue;
        }
        if (!Object.keys(nextSetsBySlot).length) {
          return { ok: false, error: 'El entrenamiento debe mantener al menos una serie.' };
        }
        nextNotes = updatedNotes;
      }

      const now = Date.now();
      const updated = {
        ...existing,
        notes: nextNotes,
        setsBySlot: nextSetsBySlot,
        updatedAt: now,
        pendingSync: true,
      };
      if (nextDuration === undefined) delete updated.durationMs;
      else updated.durationMs = nextDuration;
      if (nextComment) updated.comment = nextComment;
      else delete updated.comment;

      nextLogs[targetRoutineId][targetIndex] = updated;

      if (setsChanged) {
        const affectedExercises = new Set(
          [...Object.keys(existing.setsBySlot ?? {}), ...Object.keys(nextSetsBySlot)]
            .map(slot => slot.replace(/#\d+$/, ''))
        );
        const allActive = [];
        for (const entries of Object.values(nextLogs)) {
          if (!Array.isArray(entries)) continue;
          for (const entry of entries) {
            if (entry && entry.deletedAt == null && entry.setsBySlot) allActive.push(entry);
          }
        }
        allActive.sort((a, b) => (a.startedAt ?? a.savedAt ?? 0) - (b.startedAt ?? b.savedAt ?? 0) || (a.savedAt ?? 0) - (b.savedAt ?? 0));
        const runningBests = {};
        const editedAt = updated.startedAt ?? updated.savedAt ?? 0;
        for (const entry of allActive) {
          const entryAt = entry.startedAt ?? entry.savedAt ?? 0;
          const isEdited = entry === updated;
          const hasAffected = isEdited || Object.keys(entry.setsBySlot).some(slot => affectedExercises.has(slot.replace(/#\d+$/, '')));
          const isLater = !isEdited && hasAffected &&
            (entryAt > editedAt || (entryAt === editedAt && (entry.savedAt ?? 0) >= (updated.savedAt ?? 0)));
          if (isEdited || (isLater && (entry.records !== undefined || entry.recordCount !== undefined))) {
            const beforeSig = isEdited ? null : JSON.stringify({
              records: entry.records ?? {},
              recordCount: entry.recordCount ?? 0,
              rowRecords: Object.values(entry.setsBySlot).map(rows => Array.isArray(rows) ? rows.map(r => r?.records ?? null) : []),
            });
            const evaluated = FormaWorkout.evaluateSets(entry.setsBySlot, runningBests);
            entry.count = evaluated.count;
            if (isEdited) entry.total = evaluated.total;
            entry.volume = evaluated.volume;
            entry.records = evaluated.records;
            entry.recordCount = evaluated.recordCount;
            if (!isEdited) {
              const afterSig = JSON.stringify({
                records: entry.records ?? {},
                recordCount: entry.recordCount ?? 0,
                rowRecords: Object.values(entry.setsBySlot).map(rows => Array.isArray(rows) ? rows.map(r => r?.records ?? null) : []),
              });
              if (beforeSig !== afterSig) {
                entry.updatedAt = now;
                entry.pendingSync = true;
              }
            }
          }
          for (const [slot, rows] of Object.entries(entry.setsBySlot)) {
            if (!Array.isArray(rows)) continue;
            const ex = slot.replace(/#\d+$/, '');
            for (const row of rows) FormaWorkout.updateBests(runningBests, ex, row);
          }
        }
      }

      if (!writeRaw(logsKey, JSON.stringify(nextLogs))) {
        return { ok: false, error: 'No se pudieron guardar los cambios en el dispositivo.' };
      }
      logs = nextLogs;
      bests = null;
      const remainingVideos = new Set(
        Object.values(updated.setsBySlot ?? {}).flat().map(row => row?.analysis?.video).filter(Boolean)
      );
      const removedVideos = [...originalVideos].filter(key => !remainingVideos.has(key));
      notify('workout');
      return { ok: true, workout: clone(updated), removedVideos };
    }

    function deleteWorkout(workoutId) {
      if (!workoutId) return { ok: false, error: 'Entrenamiento no encontrado.' };
      let targetRoutineId = null;
      let targetIndex = -1;
      for (const [routineId, entries] of Object.entries(logs)) {
        if (!Array.isArray(entries)) continue;
        const idx = entries.findIndex(w => w && w.deletedAt == null && w.id === workoutId);
        if (idx >= 0) {
          targetRoutineId = routineId;
          targetIndex = idx;
          break;
        }
      }
      if (targetRoutineId == null || targetIndex < 0) {
        return { ok: false, error: 'Entrenamiento no encontrado.' };
      }

      const nextLogs = clone(logs);
      const target = nextLogs[targetRoutineId][targetIndex];
      const removedVideos = [
        ...new Set(Object.values(target.setsBySlot ?? {}).flat().map(row => row?.analysis?.video).filter(Boolean)),
      ];
      const affectedExercises = new Set(
        Object.keys(target.setsBySlot ?? {}).map(slot => slot.replace(/#\d+$/, ''))
      );
      const deletedAt = Date.now();
      const targetAt = target.startedAt ?? target.savedAt ?? 0;

      // Borrado lógico (soft delete) para sincronización anti-zombi entre dispositivos.
      target.deletedAt = deletedAt;
      target.updatedAt = deletedAt;
      target.pendingSync = true;

      if (affectedExercises.size) {
        const allActive = [];
        for (const entries of Object.values(nextLogs)) {
          if (!Array.isArray(entries)) continue;
          for (const entry of entries) {
            if (entry && entry.deletedAt == null && entry.setsBySlot) allActive.push(entry);
          }
        }
        allActive.sort((a, b) => (a.startedAt ?? a.savedAt ?? 0) - (b.startedAt ?? b.savedAt ?? 0) || (a.savedAt ?? 0) - (b.savedAt ?? 0));
        const runningBests = {};
        for (const entry of allActive) {
          const entryAt = entry.startedAt ?? entry.savedAt ?? 0;
          const hasAffected = Object.keys(entry.setsBySlot).some(slot => affectedExercises.has(slot.replace(/#\d+$/, '')));
          const isLater = hasAffected && (entryAt > targetAt || (entryAt === targetAt && (entry.savedAt ?? 0) >= (target.savedAt ?? 0)));
          if (isLater && (entry.records !== undefined || entry.recordCount !== undefined)) {
            const beforeSig = JSON.stringify({
              records: entry.records ?? {},
              recordCount: entry.recordCount ?? 0,
              rowRecords: Object.values(entry.setsBySlot).map(rows => Array.isArray(rows) ? rows.map(r => r?.records ?? null) : []),
            });
            const evaluated = FormaWorkout.evaluateSets(entry.setsBySlot, runningBests);
            entry.count = evaluated.count;
            entry.volume = evaluated.volume;
            entry.records = evaluated.records;
            entry.recordCount = evaluated.recordCount;
            const afterSig = JSON.stringify({
              records: entry.records ?? {},
              recordCount: entry.recordCount ?? 0,
              rowRecords: Object.values(entry.setsBySlot).map(rows => Array.isArray(rows) ? rows.map(r => r?.records ?? null) : []),
            });
            if (beforeSig !== afterSig) {
              entry.updatedAt = deletedAt;
              entry.pendingSync = true;
            }
          }
          for (const [slot, rows] of Object.entries(entry.setsBySlot)) {
            if (!Array.isArray(rows)) continue;
            const ex = slot.replace(/#\d+$/, '');
            for (const row of rows) FormaWorkout.updateBests(runningBests, ex, row);
          }
        }
      }

      if (!writeRaw(logsKey, JSON.stringify(nextLogs))) {
        return { ok: false, error: 'No se pudo eliminar el entrenamiento del dispositivo.' };
      }
      logs = nextLogs;
      bests = null;
      notify('workout');
      return { ok: true, removedVideos };
    }

    function discardSession(session) {
      if (!session || getSession()?.id !== session.id) {
        return { ok: false, error: 'Esta sesión ya no está activa.' };
      }
      if (!writeRaw(sessionKey, null)) return { ok: false, error: 'No se pudo descartar el entrenamiento.' };
      delete drafts[session.routineId];
      writeRaw(draftsKey, JSON.stringify(drafts));
      setActiveId(null);
      return { ok: true };
    }

    function importHevy(data) {
      let candidates;
      try {
        candidates = FormaHevyRoutines.convert(data, exercises);
      } catch (error) {
        return { ok: false, error: error.message };
      }
      if (storage) load();
      const known = new Set();
      for (const routine of routines) {
        if (!isActiveRoutine(routine)) continue;
        known.add(routine.id);
        if (routine.sourceId) known.add(routine.sourceId);
      }
      const imported = [];
      const now = Date.now();
      for (const candidate of candidates) {
        if (known.has(candidate.id)) continue;
        const checked = validateDraft(candidate, exercises);
        if (checked.error) return { ok: false, error: candidate.name + ' · ' + checked.error };
        imported.push({
          id: candidate.id,
          sourceId: candidate.id,
          ...checked,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          pendingSync: true,
        });
        known.add(candidate.id);
      }
      const next = [...routines, ...imported];
      if (imported.length && !writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudieron guardar las rutinas en el dispositivo.' };
      }
      routines = next;
      if (imported.length) notify('routine');
      return { ok: true, added: imported.length, existing: candidates.length - imported.length };
    }

    function importInitialHevy(data) {
      if (!data || readRaw(initialImportKey)) return;
      const result = importHevy(data);
      if (result.ok) writeRaw(initialImportKey, '1');
      return result;
    }

    // Migra IDs heredados (rt-*, hevy-*) a UUID una sola vez antes de sincronizar con Supabase.
    function migrateForSync({ markAllPending = true } = {}) {
      const idMap = new Map();
      let routinesChanged = false;
      let logsChanged = false;
      let draftsChanged = false;
      let migratedRoutines = 0;
      let migratedWorkouts = 0;

      const nextRoutines = routines.map(routine => {
        let next = routine;
        if (!isUuid(routine.id)) {
          const newId = makeId();
          idMap.set(routine.id, newId);
          next = {
            ...routine,
            id: newId,
            sourceId: routine.sourceId || routine.id,
            pendingSync: true,
          };
          routinesChanged = true;
          migratedRoutines++;
        } else if (markAllPending && !routine.pendingSync) {
          next = { ...routine, pendingSync: true };
          routinesChanged = true;
        }
        return next;
      });

      const nextDrafts = {};
      for (const [oldId, value] of Object.entries(drafts)) {
        const mapped = idMap.get(oldId) || oldId;
        if (mapped !== oldId) draftsChanged = true;
        nextDrafts[mapped] = value;
      }

      const nextLogs = {};
      for (const [oldRoutineId, entries] of Object.entries(logs)) {
        if (!Array.isArray(entries)) continue;
        let targetRoutineId = idMap.get(oldRoutineId) || oldRoutineId;
        if (!isUuid(targetRoutineId)) {
          targetRoutineId = idMap.get(oldRoutineId) || makeId();
          idMap.set(oldRoutineId, targetRoutineId);
          logsChanged = true;
        }
        if (targetRoutineId !== oldRoutineId) logsChanged = true;
        const mappedEntries = entries.map(entry => {
          if (!entry || typeof entry !== 'object') return entry;
          let updated = entry;
          if (!isUuid(entry.id) || entry.routineId !== targetRoutineId || (markAllPending && !entry.pendingSync)) {
            const nextId = isUuid(entry.id) ? entry.id : makeId();
            if (nextId !== entry.id) migratedWorkouts++;
            updated = {
              ...entry,
              id: nextId,
              routineId: targetRoutineId,
              updatedAt: Number.isFinite(entry.updatedAt) ? entry.updatedAt : (entry.savedAt ?? Date.now()),
              deletedAt: Number.isFinite(entry.deletedAt) ? entry.deletedAt : null,
              pendingSync: markAllPending ? true : Boolean(entry.pendingSync),
            };
            logsChanged = true;
          }
          return updated;
        });
        nextLogs[targetRoutineId] = [...(nextLogs[targetRoutineId] || []), ...mappedEntries]
          .sort((a, b) => (b?.savedAt ?? 0) - (a?.savedAt ?? 0));
      }

      if (routinesChanged) {
        writeRaw(storageKey, JSON.stringify(nextRoutines));
        routines = nextRoutines;
      }
      if (draftsChanged) {
        writeRaw(draftsKey, JSON.stringify(nextDrafts));
        drafts = nextDrafts;
      }
      if (logsChanged) {
        writeRaw(logsKey, JSON.stringify(nextLogs));
        logs = nextLogs;
        bests = null;
      }
      if (activeId && idMap.has(activeId)) {
        setActiveId(idMap.get(activeId));
      }
      const currentSession = readJsonObject(sessionKey);
      if (currentSession?.routineId && idMap.has(currentSession.routineId)) {
        currentSession.routineId = idMap.get(currentSession.routineId);
        writeRaw(sessionKey, JSON.stringify(currentSession));
      }
      return { migratedRoutines, migratedWorkouts };
    }

    function getPendingRoutines() {
      return clone(routines.filter(r => r.pendingSync && isUuid(r.id)));
    }

    function markRoutinesSynced(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      const byId = new Map(entries.map(e => [e.id, e]));
      let changed = false;
      const next = routines.map(routine => {
        const ack = byId.get(routine.id);
        if (!ack) return routine;
        // Conserva pendingSync si el usuario editó la rutina mientras se subía.
        if (ack.pushedUpdatedAt != null && routine.updatedAt > ack.pushedUpdatedAt) return routine;
        changed = true;
        return {
          ...routine,
          updatedAt: Number.isFinite(ack.serverUpdatedAt) ? ack.serverUpdatedAt : routine.updatedAt,
          pendingSync: false,
        };
      });
      if (changed) {
        writeRaw(storageKey, JSON.stringify(next));
        routines = next;
      }
    }

    // Fusión Last-Write-Wins (LWW) comparando updatedAt, respetando borrados lógicos (deletedAt).
    function applyRemoteRoutines(remoteRows) {
      if (!Array.isArray(remoteRows) || !remoteRows.length) return { changed: false };
      const byId = new Map(routines.map(r => [r.id, r]));
      let changed = false;
      for (const remote of remoteRows) {
        if (!remote?.id || !isUuid(remote.id)) continue;
        const remoteUpdated = Number.isFinite(remote.updatedAt) ? remote.updatedAt : Date.parse(remote.updated_at || '');
        if (!Number.isFinite(remoteUpdated)) continue;
        const remoteDeleted = remote.deletedAt ?? (remote.deleted_at ? Date.parse(remote.deleted_at) : null);
        const remoteCreated = Number.isFinite(remote.createdAt) ? remote.createdAt : (Date.parse(remote.created_at || '') || remoteUpdated);
        const local = byId.get(remote.id);

        if (local && local.pendingSync && local.updatedAt > remoteUpdated) {
          continue;
        }
        if (local && !local.pendingSync && local.updatedAt === remoteUpdated && (local.deletedAt ?? null) === (remoteDeleted ?? null)) {
          continue;
        }

        if (remoteDeleted != null && Number.isFinite(remoteDeleted)) {
          if (local) {
            byId.set(remote.id, {
              ...local,
              updatedAt: remoteUpdated,
              deletedAt: remoteDeleted,
              pendingSync: false,
            });
          } else {
            const normalized = normalizeRoutine({
              id: remote.id,
              name: remote.name,
              items: remote.items,
              createdAt: remoteCreated,
              updatedAt: remoteUpdated,
              deletedAt: remoteDeleted,
              pendingSync: false,
            }, exercises);
            if (normalized) byId.set(remote.id, normalized);
          }
          if (activeId === remote.id) setActiveId(null);
          changed = true;
        } else {
          const normalized = normalizeRoutine({
            id: remote.id,
            name: remote.name,
            items: remote.items,
            createdAt: remoteCreated,
            updatedAt: remoteUpdated,
            deletedAt: null,
            pendingSync: false,
            sourceId: local?.sourceId,
          }, exercises);
          if (normalized) {
            byId.set(remote.id, normalized);
            changed = true;
          }
        }
      }
      if (!changed) return { changed: false };
      const next = [...byId.values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      writeRaw(storageKey, JSON.stringify(next));
      routines = next;
      return { changed: true };
    }

    function getPendingWorkouts() {
      const pending = [];
      for (const [routineId, entries] of Object.entries(logs)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (!entry?.pendingSync || !isUuid(entry.id)) continue;
          pending.push({
            id: entry.id,
            routineId: isUuid(entry.routineId) ? entry.routineId : routineId,
            name: entry.name || 'Entrenamiento',
            startedAt: entry.startedAt ?? null,
            savedAt: entry.savedAt,
            durationMs: entry.durationMs ?? null,
            count: entry.count ?? 0,
            total: entry.total ?? 0,
            volume: entry.volume ?? 0,
            recordCount: entry.recordCount ?? 0,
            records: clone(entry.records ?? {}),
            notes: clone(entry.notes ?? {}),
            comment: typeof entry.comment === 'string' ? entry.comment : '',
            setsBySlot: stripWorkoutVideos(entry.setsBySlot),
            updatedAt: Number.isFinite(entry.updatedAt) ? entry.updatedAt : (entry.savedAt ?? Date.now()),
            deletedAt: entry.deletedAt ?? null,
          });
        }
      }
      return pending;
    }

    function markWorkoutsSynced(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      const byId = new Map(entries.map(e => [e.id, e]));
      let changed = false;
      const nextLogs = {};
      for (const [routineId, workouts] of Object.entries(logs)) {
        if (!Array.isArray(workouts)) continue;
        nextLogs[routineId] = workouts.map(workout => {
          const ack = byId.get(workout?.id);
          if (!ack) return workout;
          if (ack.pushedUpdatedAt != null && (workout.updatedAt ?? 0) > ack.pushedUpdatedAt) return workout;
          changed = true;
          return {
            ...workout,
            updatedAt: Number.isFinite(ack.serverUpdatedAt) ? ack.serverUpdatedAt : workout.updatedAt,
            pendingSync: false,
          };
        });
      }
      if (changed) {
        writeRaw(logsKey, JSON.stringify(nextLogs));
        logs = nextLogs;
      }
    }

    function applyRemoteWorkouts(remoteRows) {
      if (!Array.isArray(remoteRows) || !remoteRows.length) return { changed: false };
      const byId = new Map();
      for (const [routineId, entries] of Object.entries(logs)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) {
          if (entry?.id) byId.set(entry.id, { ...entry, routineId: entry.routineId || routineId });
        }
      }
      let changed = false;
      for (const remote of remoteRows) {
        if (!remote?.id || !isUuid(remote.id)) continue;
        const remoteUpdated = Number.isFinite(remote.updatedAt) ? remote.updatedAt : Date.parse(remote.updated_at || '');
        const remoteSaved = Number.isFinite(remote.savedAt) ? remote.savedAt : Date.parse(remote.saved_at || '');
        if (!Number.isFinite(remoteSaved)) continue;
        const remoteDeleted = remote.deletedAt ?? (remote.deleted_at ? Date.parse(remote.deleted_at) : null);
        const local = byId.get(remote.id);
        if (local && local.pendingSync && (local.updatedAt ?? 0) > remoteUpdated) continue;

        const payload = remote.payload && typeof remote.payload === 'object' ? remote.payload : {};
        const mergedSetsBySlot = clone(payload.setsBySlot ?? remote.setsBySlot ?? {});
        // Conserva referencias de vídeo locales si este dispositivo ya grabó alguna serie de ese entreno.
        if (local?.setsBySlot) {
          for (const [slot, rows] of Object.entries(mergedSetsBySlot)) {
            const localRows = local.setsBySlot[slot];
            if (!Array.isArray(rows) || !Array.isArray(localRows)) continue;
            rows.forEach((row, i) => {
              const match = localRows[i];
              if (match?.analysis?.video && row?.analysis && !row.analysis.video) {
                row.analysis.video = match.analysis.video;
              }
            });
          }
        }
        const comment = notesText(payload.comment ?? remote.comment).slice(0, maxNotesLength);
        const entry = {
          id: remote.id,
          routineId: remote.routine_id || remote.routineId,
          name: remote.name || 'Entrenamiento',
          ...(remote.started_at || remote.startedAt ? { startedAt: Number.isFinite(remote.startedAt) ? remote.startedAt : Date.parse(remote.started_at) } : {}),
          savedAt: remoteSaved,
          ...(remote.duration_ms != null || remote.durationMs != null ? { durationMs: remote.duration_ms ?? remote.durationMs } : {}),
          count: remote.sets_count ?? remote.count ?? 0,
          total: payload.total ?? remote.total ?? (remote.sets_count ?? 0),
          volume: Number(remote.volume ?? 0),
          recordCount: remote.record_count ?? remote.recordCount ?? 0,
          records: payload.records ?? remote.records ?? {},
          notes: payload.notes ?? remote.notes ?? {},
          ...(comment ? { comment } : {}),
          setsBySlot: mergedSetsBySlot,
          updatedAt: Number.isFinite(remoteUpdated) ? remoteUpdated : remoteSaved,
          deletedAt: Number.isFinite(remoteDeleted) ? remoteDeleted : null,
          pendingSync: false,
        };
        byId.set(remote.id, entry);
        changed = true;
      }
      if (!changed) return { changed: false };
      const grouped = {};
      for (const entry of byId.values()) {
        (grouped[entry.routineId] ??= []).push(entry);
      }
      for (const listForRoutine of Object.values(grouped)) {
        listForRoutine.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
      }
      writeRaw(logsKey, JSON.stringify(grouped));
      logs = grouped;
      bests = null;
      return { changed: true };
    }

    function getPendingCount() {
      let count = 0;
      for (const r of routines) if (r.pendingSync) count++;
      for (const entries of Object.values(logs)) {
        if (!Array.isArray(entries)) continue;
        for (const w of entries) if (w?.pendingSync) count++;
      }
      return count;
    }

    function clearUserData() {
      routines = [];
      activeId = null;
      drafts = {};
      logs = {};
      bests = null;
      writeRaw(storageKey, null);
      writeRaw(activeKey, null);
      writeRaw(draftsKey, null);
      writeRaw(logsKey, null);
      writeRaw(sessionKey, null);
    }

    load();
    return {
      load, list, listAll, get, save, remove, countExerciseReferences, removeExerciseReferences, commit, importHevy, importInitialHevy, getActiveId, setActiveId,
      updateItemNotes, getDraftSet, updateDraftSet, getLastWorkout, getPreviousSet, saveWorkout,
      getBests, getHistory, getSession, persistSession, finishSession, discardSession, updateWorkout, deleteWorkout,
      subscribe, migrateForSync, getPendingRoutines, markRoutinesSynced, applyRemoteRoutines,
      getPendingWorkouts, markWorkoutsSynced, applyRemoteWorkouts, getPendingCount, clearUserData,
    };
  }

  function itemSummary(item, exercises) {
    const details = exercises[item.exercise];
    const customType = details?.custom ? globalThis.FormaCustomExercises?.getTrackingType?.(details) : null;
    const parts = [item.sets + (item.sets === 1 ? ' serie' : ' series')];
    if ((!customType || customType.fields.includes('kg')) && item.kg > 0) parts.push(formatNum(item.kg) + ' kg');
    if (details?.load === 'system' && item.bodyKg > 0) parts.push(formatNum(item.bodyKg) + ' kg corp.');
    if (details?.load === 'pulley' && item.ratio) parts.push(item.ratio === 1 ? '1:1' : '2:1');
    if (customType) parts.push(customType.label);
    else if (details?.goals?.[item.goal]) parts.push(details.goals[item.goal]);
    if (item.restSeconds) parts.push(item.restSeconds + ' s de descanso');
    return parts.join(' · ');
  }

  function setSummary(set) {
    const types = { warmup: 'Calentamiento', failure: 'Al fallo', dropset: 'Descendente' };
    const values = [];
    if (set.weight_kg !== null) values.push(formatNum(set.weight_kg) + ' kg');
    if (set.rep_range) values.push(set.rep_range.start + '–' + set.rep_range.end + ' rep.');
    else if (set.reps !== null) values.push(set.reps + ' rep.');
    if (set.duration_seconds !== null) values.push(set.duration_seconds + ' s');
    if (set.distance_meters !== null) values.push(formatNum(set.distance_meters) + ' m');
    if (set.custom_metric !== null) values.push(formatNum(set.custom_metric));
    if (types[set.type]) values.push(types[set.type]);
    return values.join(' · ') || 'Sin objetivo registrado';
  }

  function mount({ picker, onApply, onAnalyze, onChange, onFinished, onReturn, beforeExit, exercises = globalThis.FormaExercises }) {
    const byId = id => document.getElementById(id);
    const store = createStore(undefined, exercises);
    const listEl = byId('routineList');
    const emptyEl = byId('routinesEmpty');
    const countEl = byId('routineCount');
    const activePanel = byId('activeRoutine');
    const activeName = byId('activeRoutineName');
    const activeSteps = byId('activeRoutineSteps');
    const workoutPanel = byId('workoutView');
    const importButton = byId('importHevy');
    const hevyFile = byId('hevyFile');
    const importStatus = byId('hevyImportStatus');
    const initialImport = store.importInitialHevy(globalThis.FormaInitialHevyRoutines);
    if (initialImport) store.commit(initialImport).then(result => {
      if (result.ok) return;
      importStatus.hidden = false;
      importStatus.textContent = result.error;
      render();
    });
    const dialog = byId('routineEditor');
    const nameInput = byId('routineName');
    const draftList = byId('routineDraftList');
    const draftCount = byId('draftCount');
    const errorEl = byId('routineError');
    const deleteBtn = byId('deleteRoutine');
    const editorTitle = byId('routineEditorTitle');

    let activeItemIndex = -1;
    let draft = null;
    let confirmDelete = false;

    function showError(message = '') {
      errorEl.hidden = !message;
      errorEl.textContent = message;
    }

    function makeStepVisual(exerciseId, index, thumbClass) {
      const visual = document.createElement('span');
      visual.className = 'step-visual';
      const thumbEl = document.createElement('span');
      thumbEl.className = 'exercise-thumb ' + thumbClass;
      thumbEl.setAttribute('aria-hidden', 'true');
      globalThis.FormaSearch?.applyThumb?.(thumbEl, exerciseId);
      const num = document.createElement('span');
      num.className = 'step-num';
      num.textContent = String(index + 1);
      visual.append(thumbEl, num);
      return visual;
    }

    // La copia invisible en la misma celda mide también los saltos por ancho de pantalla.
    function fitNote(label, input) {
      input.rows = 1;
      const sync = () => { label.dataset.note = input.value || input.placeholder; };
      sync();
      input.addEventListener('input', sync);
    }

    function buildHevyPlan(plan, open = false) {
      const planDetails = document.createElement('details');
      planDetails.className = 'step-hevy-plan';
      planDetails.open = open;
      const summary = document.createElement('summary');
      const rest = plan.restSeconds;
      summary.textContent = 'Plan importado de Hevy' + (rest ? ' · ' + rest + ' s de descanso' : '');
      const list = document.createElement('ol');
      for (const set of plan.sets) {
        const row = document.createElement('li');
        row.textContent = setSummary(set);
        list.append(row);
      }
      planDetails.append(summary, list);
      return planDetails;
    }

    function buildPreviewPanel(item) {
      const panel = document.createElement('div');
      panel.className = 'routine-step-panel';
      if (item.notes || !item.plan) {
        const notes = document.createElement('p');
        notes.className = 'step-preview-notes';
        notes.textContent = item.notes || 'Sin comentarios para este ejercicio.';
        panel.append(notes);
      }
      if (item.plan) panel.append(buildHevyPlan(item.plan, true));
      return panel;
    }

    const journal = FormaWorkoutHistory.mount({
      store, exercises, makeStepVisual, buildHevyPlan,
      onWorkoutUpdated: () => training.reload(),
    });
    const training = FormaWorkoutView.mount({
      store, exercises, picker, makeStepVisual, fitNote, journal,
      beforeExit,
      onAnalyze(item, index, rowId) {
        activeItemIndex = index;
        onAnalyze(item, rowId);
        updateChrome();
      },
      onResume(id) {
        onReturn();
        openDetail(id, false);
      },
      onEnd(saved) {
        activeItemIndex = -1;
        if (saved) {
          journal.refresh();
          const result = byId('workoutResult');
          result.textContent = 'Entrenamiento guardado · ' + FormaWorkoutHistory.series(saved.count);
          result.hidden = false;
        }
        if (detail) back();
        else render();
        onFinished(saved);
      },
    });

    // Seleccionar una tarjeta y consultar su detalle son acciones independientes del entreno activo.
    const backButton = byId('backToRoutines');
    let selectedId = null;
    let detail = null;
    let listScroll = 0;
    const web = !globalThis.Capacitor?.isNativePlatform();

    function openDetail(id, preview, card) {
      if (!id || (detail?.id === id && detail.preview === preview)) return;
      if (!preview) {
        const routine = store.get(id);
        if (!routine || !training.begin(routine)) return;
        if (activeItemIndex < 0 && routine.items.length) {
          activeItemIndex = 0;
          onApply(routine.items[0]);
        }
      }
      if (!detail) listScroll = window.scrollY;
      const from = card?.getBoundingClientRect();
      detail = { id, preview };
      if (web) {
        history.scrollRestoration = 'manual';
        if (history.state?.routineDetail) history.replaceState({ routineDetail: detail }, '');
        else history.pushState({ routineDetail: detail }, '');
      }
      render();
      window.scrollTo(0, 0);
      (preview ? backButton : byId('workoutBack')).focus({ preventScroll: true });
      if (!preview && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        workoutPanel.querySelector('.workout-body').animate([
          { opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' },
        ], { duration: 330, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }
      if (preview && from && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const panel = activePanel.querySelector('.active-routine');
        const to = panel.getBoundingClientRect();
        panel.animate([
          { transformOrigin: 'top left', transform: `translate(${from.left-to.left}px,${from.top-to.top}px) scaleX(${from.width/to.width})`,
            clipPath: `inset(0 0 calc(100% - ${from.height}px) 0 round 18px)` },
          { transformOrigin: 'top left', transform: 'none', clipPath: 'inset(0 round 18px)' },
        ], { duration: 260, easing: 'ease-out' });
      }
    }

    function showList() {
      const previous = detail?.id;
      detail = null;
      render();
      if (byId('routinesView').hidden) {
        if (!byId('homeView').hidden) window.scrollTo(0, 0);
        return;
      }
      const button = [...listEl.querySelectorAll('.routine-card-main')].find(el => el.value === previous);
      (button || byId('newRoutine')).focus({ preventScroll: true });
      window.scrollTo(0, listScroll);
    }

    function back() {
      if (web && history.state?.routineDetail) history.back();
      else showList();
    }
    backButton.onclick = byId('workoutBack').onclick = back;
    if (web) window.addEventListener('popstate', event => {
      if (event.state?.routineDetail) {
        detail = event.state.routineDetail;
        render();
      } else if (detail) showList();
    });

    function statsFor(routine) {
      const sets = routine.items.reduce((sum, item) => sum + item.sets, 0);
      return routine.items.length + (routine.items.length === 1 ? ' ejercicio' : ' ejercicios') +
        ' · ' + sets + (sets === 1 ? ' serie' : ' series');
    }

    function renderPreview(routine) {
      activeName.textContent = routine.name;
      byId('activeRoutineStats').textContent = 'Vista previa · ' + statsFor(routine);
      activeSteps.dataset.routine = routine.id;
      activeSteps.replaceChildren();
      routine.items.forEach((item, index) => {
        const details = exercises[item.exercise];
        if (!details) return;
        const card = document.createElement('div');
        card.className = 'routine-step-card';

        const row = document.createElement('div');
        row.className = 'routine-step-row';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'routine-step';
        btn.setAttribute('aria-expanded', 'false');
        const visual = makeStepVisual(item.exercise, index, 'routine-step-thumb');
        const body = document.createElement('span');
        body.className = 'step-body';
        const title = document.createElement('b');
        title.textContent = details.name;
        const meta = document.createElement('small');
        meta.textContent = itemSummary(item, exercises);
        body.append(title, meta);
        const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        chevron.setAttribute('class', 'step-chevron');
        chevron.setAttribute('aria-hidden', 'true');
        const chevUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        chevUse.setAttribute('href', '#chevron');
        chevron.append(chevUse);
        btn.append(visual, body, chevron);
        row.append(btn);
        card.append(row);
        activeSteps.append(card);

        const panel = buildPreviewPanel(item);
        panel.hidden = true;
        card.append(panel);
        btn.onclick = () => {
          panel.hidden = !panel.hidden;
          btn.setAttribute('aria-expanded', String(!panel.hidden));
          card.classList.toggle('expanded', !panel.hidden);
        };
      });
    }

    function setCardSelected(card, selected) {
      card.classList.toggle('selected', selected);
      card.querySelector('.routine-card-main').setAttribute('aria-expanded', String(selected));
      card.querySelector('.routine-card-actions').hidden = !selected;
    }

    function selectCard(card, event, preview) {
      const previous = listEl.querySelector('.routine-card.selected');
      const oldTop = card.getBoundingClientRect().top;
      if (previous) setCardSelected(previous, false);
      selectedId = event.currentTarget.value;
      setCardSelected(card, true);

      const rect = card.getBoundingClientRect();
      const top = document.querySelector('header').getBoundingClientRect().bottom + 12;
      const bottom = byId('bottomNav').getBoundingClientRect().top - 12;
      if (rect.top < top) window.scrollBy(0, rect.top - top);
      else if (rect.bottom > bottom) window.scrollBy(0, rect.bottom - bottom);

      // Si la tarjeta se mueve bajo el dedo, el segundo toque puede caer sobre «Comenzar».
      if (event.detail && oldTop !== card.getBoundingClientRect().top) {
        const { clientX, clientY, timeStamp } = event;
        listEl.addEventListener('click', next => {
          if (!card.isConnected || !next.detail || next.timeStamp - timeStamp > 400) return;
          if (Math.hypot(next.clientX - clientX, next.clientY - clientY) > 20) return;
          next.stopPropagation();
          preview();
        }, { capture: true, once: true });
      }
    }

    function buildRoutineCard(routine, index, isActive) {
      const card = byId('routineCard').content.firstElementChild.cloneNode(true);
      const mainBtn = card.querySelector('.routine-card-main');
      const eye = card.querySelector('.routine-preview');
      const actions = card.querySelector('.routine-card-actions');
      actions.id = 'routineActions-' + index;
      mainBtn.value = routine.id;
      mainBtn.setAttribute('aria-controls', actions.id);
      if (isActive) {
        card.classList.add('active');
        mainBtn.setAttribute('aria-current', 'true');
      }
      mainBtn.querySelector('b').textContent = routine.name;
      mainBtn.querySelector('.routine-card-stats').textContent = (isActive ? 'En curso · ' : '') + statsFor(routine);
      mainBtn.querySelector('small').textContent = routine.items
        .map(item => exercises[item.exercise]?.name).filter(Boolean).join(' · ');
      setCardSelected(card, selectedId === routine.id);

      const preview = () => openDetail(routine.id, true, card);
      eye.setAttribute('aria-label', 'Ver rutina ' + routine.name);
      eye.onclick = preview;
      mainBtn.onclick = event => {
        if (selectedId === routine.id) return preview();
        selectCard(card, event, preview);
      };
      card.querySelector('.routine-edit').onclick = () => openEditor(routine);
      const start = card.querySelector('.routine-start');
      if (isActive) start.textContent = 'Continuar entrenamiento';
      start.onclick = () => openDetail(routine.id, false, card);
      return card;
    }

    function updateChrome(routines = store.list()) {
      onChange?.({ count: routines.length });
    }

    function render() {
      const routines = store.list();
      const activeId = store.getActiveId();
      if (!routines.some(r => r.id === selectedId)) selectedId = null;
      const viewed = detail && routines.find(r => r.id === detail.id);
      if (!viewed || (!detail.preview && detail.id !== activeId)) detail = null;
      activePanel.hidden = !detail?.preview;
      workoutPanel.hidden = !detail || detail.preview;
      byId('routinesSection').hidden = !!detail;
      const title = !detail ? 'routinesTitle' : detail.preview ? 'activeRoutineName' : 'workoutTitle';
      byId('routinesView').setAttribute('aria-labelledby', title);
      if (detail?.preview) {
        renderPreview(viewed);
      } else if (detail) {
        training.render();
      } else {
        countEl.textContent = String(routines.length);
        countEl.hidden = !routines.length;
        emptyEl.hidden = !!routines.length;
        listEl.hidden = !routines.length;
        listEl.replaceChildren(...routines.map((routine, index) =>
          buildRoutineCard(routine, index, routine.id === activeId)));
      }
      updateChrome(routines);
    }

    function renderDraft() {
      const count = draft.items.length;
      draftCount.textContent = count + (count === 1 ? ' ejercicio' : ' ejercicios');
      draftList.replaceChildren();
      if (!count) {
        const empty = document.createElement('div');
        empty.className = 'draft-empty';
        empty.textContent = 'Añade ejercicios del catálogo para construir tu rutina.';
        draftList.append(empty);
        return;
      }

      draft.items.forEach((item, index) => {
        const details = exercises[item.exercise];
        if (!details) return;
        const row = document.createElement('div');
        row.className = 'draft-item';

        const top = document.createElement('div');
        top.className = 'draft-item-head';
        const info = document.createElement('div');
        info.className = 'draft-item-info';
        const visual = makeStepVisual(item.exercise, index, 'draft-thumb');
        const textWrap = document.createElement('div');
        const customType = details.custom ? globalThis.FormaCustomExercises?.getTrackingType?.(details) : null;
        const title = document.createElement('b');
        title.textContent = details.name;
        const sub = document.createElement('small');
        sub.textContent = details.group + ' · ' + (customType ? customType.label : details.observe ? 'Medición libre' : details.hold ? 'Isometría' : 'Análisis');
        textWrap.append(title, sub);
        info.append(visual, textWrap);

        const tools = document.createElement('div');
        tools.className = 'draft-item-tools';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'icon-btn';
        up.setAttribute('aria-label', 'Subir ' + details.name);
        up.disabled = index === 0;
        up.innerHTML = '<svg aria-hidden="true"><use href="#up"/></svg>';
        up.onclick = () => {
          [draft.items[index - 1], draft.items[index]] = [draft.items[index], draft.items[index - 1]];
          renderDraft();
        };
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'icon-btn';
        down.setAttribute('aria-label', 'Bajar ' + details.name);
        down.disabled = index === count - 1;
        down.innerHTML = '<svg aria-hidden="true"><use href="#down"/></svg>';
        down.onclick = () => {
          [draft.items[index + 1], draft.items[index]] = [draft.items[index], draft.items[index + 1]];
          renderDraft();
        };
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'icon-btn danger';
        del.setAttribute('aria-label', 'Quitar ' + details.name);
        del.innerHTML = '<svg aria-hidden="true"><use href="#close"/></svg>';
        del.onclick = () => {
          draft.items.splice(index, 1);
          showError('');
          renderDraft();
        };
        tools.append(up, down, del);
        top.append(info, tools);

        const fields = document.createElement('div');
        fields.className = 'draft-fields';

        if (!details.custom) {
          const goalLabel = document.createElement('label');
          goalLabel.className = 'draft-field draft-goal';
          const goalSpan = document.createElement('span');
          goalSpan.textContent = details.observe ? 'Articulación' : 'Objetivo';
          const goalSelect = document.createElement('select');
          for (const i of [0, 1]) {
            const text = details.variants?.[i] ? details.goals[i] + ' · ' + details.variants[i] : details.goals[i];
            goalSelect.add(new Option(text, String(i)));
          }
          goalSelect.value = String(item.goal);
          goalSelect.onchange = () => { item.goal = Number(goalSelect.value); };
          goalLabel.append(goalSpan, goalSelect);
          fields.append(goalLabel);
        }

        const setsLabel = document.createElement('label');
        setsLabel.className = 'draft-field';
        const setsSpan = document.createElement('span');
        setsSpan.textContent = 'Series';
        const setsInput = document.createElement('input');
        setsInput.type = 'number';
        setsInput.min = '1';
        setsInput.max = String(maxSets);
        setsInput.inputMode = 'numeric';
        setsInput.value = String(item.sets);
        setsInput.oninput = () => { item.sets = Number(setsInput.value); };
        setsLabel.append(setsSpan, setsInput);
        fields.append(setsLabel);

        if (!customType || customType.fields.includes('kg')) {
          const kgLabel = document.createElement('label');
          kgLabel.className = 'draft-field';
          const kgSpan = document.createElement('span');
          kgSpan.textContent = customType?.id === 'weighted_bodyweight' ? 'Peso añadido (kg)' :
            details.load === 'system' ? 'Lastre (kg)' : item.plan ? 'Peso inicial (kg)' : 'Peso (kg)';
          const kgInput = document.createElement('input');
          kgInput.type = 'text';
          kgInput.inputMode = 'decimal';
          kgInput.maxLength = 6;
          kgInput.placeholder = '0';
          kgInput.value = formatNum(item.kg);
          kgInput.oninput = () => { item.kg = kgInput.value; };
          kgLabel.append(kgSpan, kgInput);
          fields.append(kgLabel);
        }

        const restLabel = document.createElement('label');
        restLabel.className = 'draft-field draft-rest';
        const restSpan = document.createElement('span');
        restSpan.textContent = 'Descanso (s)';
        const restInput = document.createElement('input');
        restInput.type = 'number';
        restInput.inputMode = 'numeric';
        restInput.min = '0';
        restInput.max = String(FormaWorkout.maxRestSeconds);
        restInput.placeholder = 'Sin descanso';
        restInput.value = item.restSeconds || '';
        restInput.oninput = () => { item.restSeconds = restInput.validity.badInput ? NaN : Number(restInput.value); };
        restLabel.append(restSpan, restInput);

        fields.append(restLabel);

        if (details.load === 'system') {
          const bodyLabel = document.createElement('label');
          bodyLabel.className = 'draft-field';
          const bodySpan = document.createElement('span');
          bodySpan.textContent = 'Corporal (kg)';
          const bodyInput = document.createElement('input');
          bodyInput.type = 'text';
          bodyInput.inputMode = 'decimal';
          bodyInput.maxLength = 6;
          bodyInput.placeholder = 'Opcional';
          bodyInput.value = item.bodyKg ? formatNum(item.bodyKg) : '';
          bodyInput.oninput = () => { item.bodyKg = bodyInput.value; };
          bodyLabel.append(bodySpan, bodyInput);
          fields.append(bodyLabel);
        }

        if (details.load === 'pulley') {
          const pulleyLabel = document.createElement('label');
          pulleyLabel.className = 'draft-field';
          const pulleySpan = document.createElement('span');
          pulleySpan.textContent = 'Polea';
          const pulleySelect = document.createElement('select');
          pulleySelect.add(new Option('Desconocida', '0'));
          pulleySelect.add(new Option('1:1 · Directa', '1'));
          pulleySelect.add(new Option('2:1 · Mitad', '0.5'));
          pulleySelect.value = String(item.ratio || 0);
          pulleySelect.onchange = () => { item.ratio = Number(pulleySelect.value); };
          pulleyLabel.append(pulleySpan, pulleySelect);
          fields.append(pulleyLabel);
        }

        const notesLabel = document.createElement('label');
        notesLabel.className = 'draft-field draft-notes';
        const notesSpan = document.createElement('span');
        notesSpan.textContent = 'Notas del ejercicio';
        const notesInput = document.createElement('textarea');
        notesInput.maxLength = maxNotesLength;
        notesInput.placeholder = 'Agarre, ajustes de la máquina o recordatorios';
        notesInput.setAttribute('aria-label', 'Notas de ' + details.name + ' (' + (index + 1) + ')');
        notesInput.value = item.notes ?? '';
        notesInput.oninput = () => { item.notes = notesInput.value; };
        notesLabel.append(notesSpan, notesInput);
        fitNote(notesLabel, notesInput);
        row.append(top, fields, notesLabel);
        draftList.append(row);
      });
    }

    function resetDeleteState() {
      confirmDelete = false;
      deleteBtn.textContent = 'Eliminar';
      deleteBtn.classList.remove('confirming');
    }

    function openEditor(existing = null) {
      draft = existing
        ? { id: existing.id, name: existing.name, items: clone(existing.items) }
        : { id: null, name: '', items: [] };
      editorTitle.textContent = existing ? 'Editar rutina' : 'Nueva rutina';
      nameInput.value = draft.name;
      deleteBtn.hidden = !existing;
      resetDeleteState();
      showError('');
      renderDraft();
      dialog.showModal();
      if (!existing) nameInput.focus();
    }

    byId('newRoutine').onclick = () => openEditor(null);
    importButton.onclick = () => hevyFile.click();
    hevyFile.onchange = async () => {
      const file = hevyFile.files[0];
      if (!file) return;
      importButton.disabled = true;
      importStatus.hidden = false;
      importStatus.textContent = 'Importando rutinas…';
      try {
        const data = JSON.parse(await file.text());
        const result = await store.commit(store.importHevy(data));
        if (!result.ok) {
          importStatus.textContent = result.error;
          return;
        }
        const added = result.added === 1 ? '1 rutina importada.' : result.added + ' rutinas importadas.';
        const existing = result.existing === 1 ? ' 1 ya estaba guardada.' :
          result.existing ? ' ' + result.existing + ' ya estaban guardadas.' : '';
        importStatus.textContent = added + existing;
        render();
      } catch {
        importStatus.textContent = 'Selecciona un archivo JSON de rutinas de Hevy que se pueda leer.';
      } finally {
        hevyFile.value = '';
        importButton.disabled = false;
      }
    };
    byId('closeRoutineEditor').onclick = () => dialog.close();
    nameInput.oninput = () => {
      draft.name = nameInput.value;
      if (!errorEl.hidden) showError('');
    };

    byId('addRoutineExercise').onclick = () => {
      picker.open({
        title: 'Añadir ejercicio',
        onPick(id) {
          draft.items.push({
            exercise: id,
            goal: 0,
            sets: 3,
            kg: defaultKg(id),
            bodyKg: 0,
            ratio: 0,
          });
          showError('');
          renderDraft();
          draftList.lastElementChild?.scrollIntoView({ block: 'nearest' });
        },
      });
    };

    byId('saveRoutine').onclick = async () => {
      draft.name = nameInput.value;
      dialog.inert = true;
      const result = await store.commit(store.save(draft));
      dialog.inert = false;
      if (!result.ok) {
        showError(result.error);
        return;
      }
      dialog.close();
      if (!draft.id) selectedId = result.routine.id;
      render();
    };

    deleteBtn.onclick = async () => {
      if (!draft?.id) return;
      if (!confirmDelete) {
        confirmDelete = true;
        deleteBtn.textContent = '¿Confirmar?';
        deleteBtn.classList.add('confirming');
        return;
      }
      dialog.inert = true;
      const result = await store.commit(store.remove(draft.id));
      dialog.inert = false;
      if (!result.ok) {
        showError(result.error);
        resetDeleteState();
        return;
      }
      if (!store.getActiveId()) activeItemIndex = -1;
      dialog.close();
      if (detail) back();
      else render();
    };

    dialog.onclose = () => resetDeleteState();

    window.addEventListener('storage', event => {
      if ([storageKey, activeKey, logsKey, draftsKey, sessionKey, null].includes(event.key)) {
        store.load();
        if (!store.getActiveId()) activeItemIndex = -1;
        training.reload();
        journal.refresh();
        render();
      }
    });

    render();
    return {
      store,
      back,
      refreshWeek: journal.refreshWeek,
      targets: training.targets,
      attach: training.attach,
      setEffort: training.setEffort,
      active: training.active,
      reloadAll() {
        store.load();
        if (!store.getActiveId()) activeItemIndex = -1;
        training.reload();
        journal.refresh();
        render();
      },
      openActive(rowId) {
        openDetail(store.getActiveId(), false);
        if (rowId) requestAnimationFrame(() => training.reveal(rowId));
      },
      clearActiveItem() {
        if (activeItemIndex !== -1) {
          activeItemIndex = -1;
          updateChrome();
        }
      },
      onExerciseDeleted(exerciseId) {
        if (dialog.open && draft?.items?.some(item => item.exercise === exerciseId)) {
          draft.items = draft.items.filter(item => item.exercise !== exerciseId);
          renderDraft();
        }
        journal.refresh();
        render();
      },
      render,
    };
  }

  return { prepareStorage, createStore, validateDraft, mount, exerciseSlotKey, isUuid, rirOptions, storageKey, activeKey, logsKey, draftsKey, sessionKey };
})();
