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
    return { id, name, items, createdAt, updatedAt };
  }

  function makeId() {
    return 'rt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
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
    deviceStorage = await FormaWorkoutStorage.open([storageKey, initialImportKey, logsKey, draftsKey, sessionKey, activeKey]);
  }

  function createStore(storage = deviceStorage ?? globalThis.localStorage, exercises = globalThis.FormaExercises) {
    let routines = [];
    let activeId = null;
    let drafts = {};
    let logs = {};
    let bests = null;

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
      activeId = routines.some(r => r.id === savedActive) ? savedActive : null;
      drafts = readJsonObject(draftsKey);
      logs = readJsonObject(logsKey);
      // Fija el nombre de los entrenos antiguos antes de poder renombrar o eliminar su plantilla.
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
      if (renamed) writeRaw(logsKey, JSON.stringify(logs));
      bests = null;
      const session = getSession();
      if (session) activeId = session.routineId;
      return list();
    }

    function list() {
      return clone(routines);
    }

    function get(id) {
      const found = routines.find(r => r.id === id);
      return found ? clone(found) : null;
    }

    function getActiveId() {
      return routines.some(r => r.id === activeId) ? activeId : null;
    }

    function setActiveId(id) {
      const next = routines.some(r => r.id === id) ? id : null;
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
      };
      const next = existing
        ? routines.map((r, i) => (i === index ? record : r))
        : [record, ...routines];
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar la rutina en el dispositivo. Comprueba el almacenamiento.' };
      }
      routines = next;
      return { ok: true, routine: clone(record) };
    }

    function remove(id) {
      if (getSession()?.routineId === id) {
        return { ok: false, error: 'Finaliza o descarta el entrenamiento en curso antes de eliminar esta rutina.' };
      }
      const next = routines.filter(r => r.id !== id);
      if (next.length === routines.length) return { ok: false, error: 'Rutina no encontrada.' };
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo actualizar el almacenamiento del dispositivo.' };
      }
      routines = next;
      if (activeId === id) setActiveId(null);
      if (Object.hasOwn(drafts, id)) {
        delete drafts[id];
        writeRaw(draftsKey, JSON.stringify(drafts));
      }
      return { ok: true };
    }

    function updateItemNotes(routineId, itemIndex, rawNotes) {
      const idx = routines.findIndex(r => r.id === routineId);
      if (idx < 0 || !routines[idx].items[itemIndex]) return { ok: false, error: 'Ejercicio no encontrado.' };
      const cleanNotes = typeof rawNotes === 'string' ? rawNotes.slice(0, maxNotesLength) : '';
      const next = routines.map((routine, rIdx) => {
        if (rIdx !== idx) return routine;
        return {
          ...routine,
          updatedAt: Date.now(),
          items: routine.items.map((item, iIdx) => (
            iIdx === itemIndex ? { ...item, notes: cleanNotes } : item
          )),
        };
      });
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar el comentario en el dispositivo.' };
      }
      routines = next;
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
      if (!routines.some(routine => routine.id === routineId)) return null;
      const listForRoutine = logs?.[routineId];
      if (!Array.isArray(listForRoutine) || !listForRoutine.length) return null;
      return clone(listForRoutine[0]);
    }

    function getPreviousSet(routineId, slotKey, setIndex) {
      const last = logs?.[routineId]?.[0];
      const entries = last?.setsBySlot?.[slotKey];
      if (!Array.isArray(entries)) return null;
      const entry = entries[0]?.number != null ? entries.find(row => row?.number === setIndex + 1) : entries[setIndex];
      if (!entry || typeof entry !== 'object') return null;
      return {
        reps: typeof entry.reps === 'number' && Number.isFinite(entry.reps) ? entry.reps : null,
        kg: typeof entry.kg === 'number' && Number.isFinite(entry.kg) ? entry.kg : null,
        rir: sanitizeRir(entry.rir),
        ...(entry.seconds > 0 && { seconds: entry.seconds }),
      };
    }

    function saveWorkout(routineId) {
      const routine = routines.find(r => r.id === routineId);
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
      const existingLogs = Array.isArray(logs[routineId]) ? logs[routineId] : [];
      const nextLogs = {
        ...logs,
        [routineId]: [workout, ...existingLogs],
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
      return { ok: true, workout: clone(workout), recordedSets: recordedCount };
    }

    function getBests() {
      bests ??= FormaWorkout.history(logs);
      return clone(bests);
    }

    function getHistory() {
      return FormaWorkout.timeline(logs, routines);
    }

    function getSession() {
      const raw = readJsonObject(sessionKey);
      if (!raw.id || logs[raw.routineId]?.[0]?.id === raw.id || !routines.some(r => r.id === raw.routineId)) return null;
      return FormaWorkout.readSession(raw, exercises);
    }

    function persistSession(session, onFailure) {
      if (!writeRaw(sessionKey, JSON.stringify(session))) return false;
      if (activeId !== session.routineId) setActiveId(session.routineId);
      if (onFailure && storage?.flush) storage.flush().then(ok => { if (!ok) onFailure(); });
      return true;
    }

    function finishSession(session, now = Date.now()) {
      if (!session || getSession()?.id !== session.id) {
        return { ok: false, error: 'Esta sesión ya no está activa.' };
      }
      const previous = getBests();
      const stats = FormaWorkout.summarize(session, previous);
      if (!stats.count) return { ok: false, error: 'Marca al menos una serie como realizada antes de finalizar.' };
      const notes = Object.fromEntries(session.items.filter(item => item.notes && stats.setsBySlot[item.slot])
        .map(item => [item.slot, item.notes]));
      const result = appendWorkout({
        id: session.id, routineId: session.routineId, name: session.name, notes, startedAt: session.startedAt, savedAt: now,
        durationMs: FormaWorkout.elapsed(session, now), ...stats,
      }, stats.count);
      if (!result.ok) return result;
      writeRaw(sessionKey, null);
      setActiveId(null);
      return result;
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
      const known = new Set(routines.map(routine => routine.id));
      const imported = [];
      const now = Date.now();
      for (const candidate of candidates) {
        if (known.has(candidate.id)) continue;
        const checked = validateDraft(candidate, exercises);
        if (checked.error) return { ok: false, error: candidate.name + ' · ' + checked.error };
        imported.push({ id: candidate.id, ...checked, createdAt: now, updatedAt: now });
        known.add(candidate.id);
      }
      const next = [...routines, ...imported];
      if (imported.length && !writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudieron guardar las rutinas en el dispositivo.' };
      }
      routines = next;
      return { ok: true, added: imported.length, existing: candidates.length - imported.length };
    }

    function importInitialHevy(data) {
      if (!data || readRaw(initialImportKey)) return;
      const result = importHevy(data);
      if (result.ok) writeRaw(initialImportKey, '1');
      return result;
    }

    load();
    return {
      load, list, get, save, remove, commit, importHevy, importInitialHevy, getActiveId, setActiveId,
      updateItemNotes, getDraftSet, updateDraftSet, getLastWorkout, getPreviousSet, saveWorkout,
      getBests, getHistory, getSession, persistSession, finishSession, discardSession,
    };
  }

  function itemSummary(item, exercises) {
    const details = exercises[item.exercise];
    const parts = [item.sets + (item.sets === 1 ? ' serie' : ' series')];
    if (item.kg > 0) parts.push(formatNum(item.kg) + ' kg');
    if (details?.load === 'system' && item.bodyKg > 0) parts.push(formatNum(item.bodyKg) + ' kg corp.');
    if (details?.load === 'pulley' && item.ratio) parts.push(item.ratio === 1 ? '1:1' : '2:1');
    if (details?.goals?.[item.goal]) parts.push(details.goals[item.goal]);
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
      const thumb = globalThis.FormaSearch?.exerciseThumb?.(exerciseId);
      if (thumb) {
        thumbEl.dataset.thumb = thumb.key;
        thumbEl.style.backgroundPosition = thumb.position;
      }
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

    const journal = FormaWorkoutHistory.mount({ store, exercises, makeStepVisual, buildHevyPlan });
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
        const title = document.createElement('b');
        title.textContent = details.name;
        const sub = document.createElement('small');
        sub.textContent = details.group + ' · ' + (details.observe ? 'Medición libre' : details.hold ? 'Isometría' : 'Análisis');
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

        const kgLabel = document.createElement('label');
        kgLabel.className = 'draft-field';
        const kgSpan = document.createElement('span');
        kgSpan.textContent = details.load === 'system' ? 'Lastre (kg)' : item.plan ? 'Peso inicial (kg)' : 'Peso (kg)';
        const kgInput = document.createElement('input');
        kgInput.type = 'text';
        kgInput.inputMode = 'decimal';
        kgInput.maxLength = 6;
        kgInput.placeholder = '0';
        kgInput.value = formatNum(item.kg);
        kgInput.oninput = () => { item.kg = kgInput.value; };
        kgLabel.append(kgSpan, kgInput);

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

        fields.append(goalLabel, setsLabel, kgLabel, restLabel);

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
      back,
      refreshWeek: journal.refreshWeek,
      targets: training.targets,
      attach: training.attach,
      setEffort: training.setEffort,
      active: training.active,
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
      render,
    };
  }

  return { prepareStorage, createStore, validateDraft, mount, exerciseSlotKey, rirOptions, storageKey, activeKey, logsKey, draftsKey, sessionKey };
})();
