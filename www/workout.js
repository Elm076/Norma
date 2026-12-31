// Modelo de una sesión. El reloj avanza con el tiempo transcurrido, incluso si se suspenden los callbacks.
globalThis.FormaWorkout = (() => {
  const round = value => Math.round(value * 100) / 100;
  const maxRestSeconds = 86400;
  const decimal = value => String(value ?? '').replace('.', ',');
  const nextId = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);

  function elapsed(session, now = Date.now()) {
    return Math.max(0, (session.pausedAt ?? now) - session.startedAt - session.pausedMs);
  }

  function togglePause(session, now = Date.now()) {
    if (session.pausedAt == null) session.pausedAt = now;
    else {
      session.pausedMs += Math.max(0, now - session.pausedAt);
      session.pausedAt = null;
    }
  }

  function clock(ms, countdown = false) {
    const total = Math.max(0, countdown ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const fields = [Math.floor(total / 60) % 60, total % 60];
    if (hours) fields.unshift(hours);
    return fields.map(field => String(field).padStart(2, '0')).join(':');
  }

  function remaining(session, now = Date.now()) {
    const rest = session.rest;
    return rest ? Math.max(0, rest.start + rest.duration - elapsed(session, now)) : 0;
  }

  function adjustRest(session, delta, now = Date.now()) {
    const rest = session.rest;
    if (!rest || session.pausedAt != null) return;
    const spent = Math.max(0, elapsed(session, now) - rest.start);
    if (spent >= rest.duration) return;
    // Si quedan menos de 15 s, el aviso se programa para ahora y no para un instante pasado.
    rest.duration = Math.max(spent, Math.min(maxRestSeconds * 1000, rest.duration + delta * 1000));
  }

  // Sólo la transición a cero consume el descanso y dispara un único aviso.
  function expireRest(session, now = Date.now()) {
    if (!session.rest || session.pausedAt != null || remaining(session, now) > 0) return false;
    session.rest = null;
    return true;
  }

  function skipRest(session) {
    session.rest = null;
  }

  function trackingFor(itemOrId) {
    if (!itemOrId) return 'weight_reps';
    if (typeof itemOrId === 'string') {
      return globalThis.FormaExercises?.[itemOrId]?.trackingType || 'weight_reps';
    }
    if (itemOrId.trackingType) return itemOrId.trackingType;
    const fromCatalog = globalThis.FormaExercises?.[itemOrId.exercise]?.trackingType;
    if (fromCatalog) return fromCatalog;
    return itemOrId.timed ? 'weight_duration' : 'weight_reps';
  }

  function addSet(item, defaults = {}) {
    const type = trackingFor(item);
    const last = item.rows.at(-1);
    const row = { id: nextId(), done: false };
    if (['weight_reps', 'weighted_bodyweight', 'weight_duration', 'weight_distance'].includes(type)) {
      row.kg = decimal(defaults.kg ?? last?.kg ?? item.kg ?? 0);
    }
    if (['weight_reps', 'bodyweight_reps', 'weighted_bodyweight'].includes(type)) {
      row.reps = String(defaults.reps ?? last?.reps ?? '');
      row.rir = defaults.rir ?? '';
    }
    if (['duration', 'weight_duration', 'distance_duration'].includes(type)) {
      row.seconds = String(defaults.seconds ?? last?.seconds ?? '');
    }
    if (['distance_duration', 'weight_distance'].includes(type)) {
      row.km = decimal(defaults.km ?? last?.km ?? '');
    }
    item.rows.push(row);
    return row;
  }

  function addExercise(session, source, store) {
    const slot = source.exercise + '#' + (session.occurrences[source.exercise] ?? 0);
    session.occurrences[source.exercise] = (session.occurrences[source.exercise] ?? 0) + 1;
    const item = { ...source, slot, rows: [], restSeconds: source.restSeconds ?? source.plan?.restSeconds ?? 0 };
    const plan = source.plan?.sets;
    const details = globalThis.FormaExercises?.[source.exercise];
    item.timed = !!plan?.length && plan.every(set => set.duration_seconds > 0 && !set.reps && !set.rep_range);
    item.trackingType = details?.trackingType || (item.timed ? 'weight_duration' : 'weight_reps');
    const initial = plan?.find(set => set.type !== 'warmup') ?? plan?.[0];
    for (let i = 0; i < source.sets; i++) {
      const draft = store.getDraftSet(session.routineId, slot, i);
      const previous = store.getPreviousSet(session.routineId, slot, i);
      const set = plan?.[i];
      const kg = initial?.weight_kg === source.kg ? set?.weight_kg : source.kg;
      addSet(item, {
        kg: draft.kg || (kg ?? source.kg ?? previous?.kg ?? 0),
        reps: draft.reps || (set?.reps ?? previous?.reps ?? ''),
        seconds: set?.duration_seconds ?? previous?.seconds,
        km: previous?.km ?? '',
        rir: draft.rir,
      });
    }
    session.items.push(item);
    return item;
  }

  function start(routine, store, now = Date.now()) {
    const session = {
      id: nextId(), routineId: routine.id, name: routine.name,
      startedAt: now, pausedAt: null, pausedMs: 0, rest: null,
      occurrences: {}, items: [],
    };
    for (const item of routine.items) addExercise(session, item, store);
    return session;
  }

  function readSession(raw, exercises) {
    if (!raw?.id || !raw.routineId || !Array.isArray(raw.items) || !raw.occurrences ||
        !Number.isFinite(raw.startedAt) || !Number.isFinite(raw.pausedMs) ||
        (raw.pausedAt != null && !Number.isFinite(raw.pausedAt))) return null;
    if (!raw.items.every(item => item?.slot && Object.hasOwn(exercises, item.exercise) &&
        Array.isArray(item.rows) && item.rows.every(row => row?.id && typeof row.done === 'boolean'))) return null;
    if (raw.rest && (!Number.isFinite(raw.rest.start) || !Number.isFinite(raw.rest.duration) ||
        !raw.items.some(item => item.rows.some(row => row.id === raw.rest.rowId && row.done)))) raw.rest = null;
    return raw;
  }

  function parseKg(input) {
    const text = String(input ?? '').trim().replace(',', '.');
    if (!text) return 0;
    return /^(?:\d+|\d*\.\d{1,2})$/.test(text) ? Number(text) : NaN;
  }

  function parseKm(input) {
    const text = String(input ?? '').trim().replace(',', '.');
    if (!text || !/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return NaN;
    const value = Number(text);
    return Number.isFinite(value) && value > 0 && value <= 999.99 ? round(value) : NaN;
  }

  function parseDuration(input) {
    const text = String(input ?? '').trim();
    if (!text) return NaN;
    let total = NaN;
    if (/^\d+$/.test(text)) {
      total = Number(text);
    } else {
      const mmss = text.match(/^(\d{1,3}):([0-5]\d)$/);
      const hhmmss = text.match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/);
      if (mmss) total = Number(mmss[1]) * 60 + Number(mmss[2]);
      else if (hhmmss) total = Number(hhmmss[1]) * 3600 + Number(hhmmss[2]) * 60 + Number(hhmmss[3]);
    }
    return Number.isInteger(total) && total >= 1 && total <= 86400 ? total : NaN;
  }

  function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return '—';
    return seconds < 60 ? seconds + ' s' : clock(seconds * 1000);
  }

  function inferRowType(row) {
    if (row.km != null && row.seconds != null) return 'distance_duration';
    if (row.km != null) return 'weight_distance';
    if (row.seconds != null && row.kg === undefined) return 'duration';
    if (row.seconds != null) return 'weight_duration';
    if (row.kg === undefined && row.reps != null) return 'bodyweight_reps';
    return 'weight_reps';
  }

  function measure(row, explicitType = null) {
    const type = explicitType || inferRowType(row);
    const needsKg = ['weight_reps', 'weighted_bodyweight', 'weight_duration', 'weight_distance'].includes(type);
    const needsReps = ['weight_reps', 'bodyweight_reps', 'weighted_bodyweight'].includes(type);
    const needsSeconds = ['duration', 'weight_duration', 'distance_duration'].includes(type);
    const needsKm = ['distance_duration', 'weight_distance'].includes(type);

    let kg = null;
    if (needsKg) {
      kg = parseKg(row.kg);
      if (!Number.isFinite(kg) || kg > 999) return { error: 'Revisa el peso en kg (0–999).', field: 'kg' };
    }
    let km = null;
    if (needsKm) {
      km = parseKm(row.km);
      if (!Number.isFinite(km)) return { error: 'Indica una distancia válida en kilómetros (ej. 5,2).', field: 'km' };
    }
    let seconds = null;
    if (needsSeconds) {
      seconds = parseDuration(row.seconds);
      if (!Number.isFinite(seconds)) {
        return { error: 'Indica la duración en segundos o formato mm:ss (ej. 45 o 12:30).', field: 'seconds' };
      }
    }
    if (!needsReps) {
      return {
        kg,
        reps: null,
        rir: '',
        rm: null,
        ...(seconds != null ? { seconds } : {}),
        ...(km != null ? { km } : {}),
      };
    }
    const repsText = String(row.reps ?? '').trim();
    const reps = Number(repsText);
    if (!/^\d{1,3}$/.test(repsText) || reps < 1) {
      return { error: 'Indica de 1 a 999 repeticiones.', field: 'reps' };
    }
    const rir = row.rir ?? '';
    if (rir !== '' && !/^([0-9]|10)$/.test(String(rir))) return { error: 'Revisa el RIR.', field: 'rir' };
    const estimate = kg != null ? FormaPerformance.estimateMax(kg, reps, Number(rir)) : null;
    return { reps, kg, rir: String(rir), rm: estimate ? round(estimate) : null };
  }

  function toggleSet(session, item, row, now = Date.now()) {
    if (session.pausedAt != null) return { error: 'Reanuda el entrenamiento para modificar series.' };
    if (row.done) {
      row.done = false;
      delete row.order;
      if (session.rest?.rowId === row.id) session.rest = null;
    } else {
      const result = measure(row, trackingFor(item));
      if (result.error) return result;
      row.done = true;
      session.sequence = (session.sequence || 0) + 1;
      row.order = session.sequence;
      session.rest = item.restSeconds > 0 ? {
        rowId: row.id, slot: item.slot, start: elapsed(session, now), duration: item.restSeconds * 1000,
      } : null;
    }
    return { ok: true };
  }

  function remove(session, item, row = null) {
    const list = row ? item.rows : session.items;
    const index = list.indexOf(row ?? item);
    if (index < 0) return;
    const [removed] = list.splice(index, 1);
    if (row ? session.rest?.rowId === row.id : session.rest?.slot === item.slot) session.rest = null;
    return () => list.splice(index, 0, removed);
  }

  // Las marcas se agrupan por ID de catálogo, incluso si el ejercicio se repite en otra rutina.
  function updateBests(bests, exercise, entry) {
    if (!entry || !Object.hasOwn(FormaExercises, exercise)) return;
    const details = FormaExercises[exercise];
    const apply = candidates => {
      let marks = bests[exercise];
      for (const [key, value] of Object.entries(candidates)) {
        if (Number.isFinite(value) && value > 0 && round(value) > (marks?.[key] ?? 0)) {
          marks ??= (bests[exercise] = {});
          marks[key] = round(value);
        }
      }
    };
    if (details.custom) {
      const type = details.trackingType || 'weight_reps';
      if (type === 'bodyweight_reps') {
        if (entry.reps > 0) apply({ reps: entry.reps });
        return;
      }
      if (type === 'duration') {
        if (entry.seconds > 0) apply({ seconds: entry.seconds });
        return;
      }
      if (type === 'weight_duration') {
        apply({ kg: Number(entry.kg) || 0, seconds: Number(entry.seconds) || 0 });
        return;
      }
      if (type === 'distance_duration') {
        apply({ km: Number(entry.km) || 0, seconds: Number(entry.seconds) || 0 });
        return;
      }
      if (type === 'weight_distance') {
        apply({ kg: Number(entry.kg) || 0, km: Number(entry.km) || 0 });
        return;
      }
    }
    if (!(entry.reps > 0)) return;
    const kg = Number(entry.kg) || 0;
    const rm = entry.rm ?? FormaPerformance.estimateMax(kg, entry.reps, Number(entry.rir ?? ''));
    apply({ rm, kg, volume: kg * entry.reps });
  }

  function history(logs) {
    const bests = {};
    for (const workouts of Object.values(logs)) {
      if (!Array.isArray(workouts)) continue;
      for (const workout of workouts) {
        for (const [slot, rows] of Object.entries(workout?.setsBySlot ?? {})) {
          if (!Array.isArray(rows)) continue;
          const exercise = slot.replace(/#\d+$/, '');
          for (const row of rows) updateBests(bests, exercise, row);
        }
      }
    }
    return bests;
  }

  // Los registros anteriores a las sesiones cronometradas solo contienen setsBySlot.
  function timeline(logs, routines) {
    const names = new Map(routines.map(routine => [routine.id, routine.name]));
    const result = [];
    for (const [routineId, workouts] of Object.entries(logs)) {
      if (!Array.isArray(workouts)) continue;
      for (const workout of workouts) {
        if (!Number.isFinite(workout?.savedAt) || !workout.setsBySlot) continue;
        const items = [];
        let count = 0, volume = 0;
        for (const [slot, rows] of Object.entries(workout.setsBySlot)) {
          if (!Array.isArray(rows)) continue;
          const exercise = slot.replace(/#\d+$/, '');
          const sets = [];
          rows.forEach((row, i) => {
            if (!row || (!Number.isFinite(row.kg) && !Number.isFinite(row.reps) && !Number.isFinite(row.seconds) && !Number.isFinite(row.km))) return;
            const estimate = row.seconds != null || row.km != null || row.kg == null
              ? null
              : FormaPerformance.estimateMax(row.kg, row.reps, Number(row.rir ?? ''));
            sets.push({ number: i + 1, ...row, rm: row.rm ?? (estimate ? round(estimate) : null) });
            if (row.reps > 0 && row.kg > 0) volume += row.kg * row.reps;
            count++;
          });
          if (sets.length) items.push({ slot, exercise, sets, notes: workout.notes?.[slot] });
        }
        if (items.length) result.push({
          id: workout.id, routineId, name: workout.name || names.get(routineId) || 'Entrenamiento anterior',
          at: workout.startedAt ?? workout.savedAt, savedAt: workout.savedAt, durationMs: workout.durationMs,
          comment: typeof workout.comment === 'string' ? workout.comment : '',
          count, volume: round(volume), items, records: workout.records ?? {}, recordCount: workout.recordCount ?? 0,
        });
      }
    }
    return result.sort((a, b) => b.at - a.at);
  }

  function evaluateSets(setsBySlot, previous = {}) {
    let count = 0, volume = 0, recordCount = 0;
    const bests = {}, records = {};
    for (const [slot, rows] of Object.entries(setsBySlot ?? {})) {
      if (!Array.isArray(rows)) continue;
      const exercise = slot.replace(/#\d+$/, '');
      for (const entry of rows) {
        if (!entry || typeof entry !== 'object') continue;
        delete entry.records;
        count++;
        if (entry.reps && entry.kg > 0) volume += entry.kg * entry.reps;
        const before = { ...bests[exercise] };
        updateBests(bests, exercise, entry);
        for (const [key, value] of Object.entries(bests[exercise] || {})) {
          if (value > Math.max(before[key] || 0, previous[exercise]?.[key] || 0)) {
            (entry.records ??= {})[key] = value;
          }
        }
      }
    }
    for (const [id, marks] of Object.entries(bests)) {
      for (const [key, value] of Object.entries(marks)) {
        if (value > (previous[id]?.[key] ?? 0)) {
          (records[id] ??= {})[key] = value;
          recordCount++;
        }
      }
    }
    return { count, total: count, volume: round(volume), recordCount, records, setsBySlot };
  }

  function summarize(session, previous = {}) {
    let count = 0, total = 0, volume = 0, recordCount = 0;
    const bests = {}, records = {}, setsBySlot = {}, completed = [];
    for (const item of session.items) {
      total += item.rows.length;
      const type = trackingFor(item);
      item.rows.forEach((row, index) => {
        if (!row.done) return;
        const entry = measure(row, type);
        if (entry.error) return;
        entry.number = index + 1;
        if (row.analysis) entry.analysis = row.analysis;
        if ((row.analysis?.goal ?? item.goal) === 1) entry.goal = 1;
        (setsBySlot[item.slot] ??= []).push(entry);
        completed.push({ entry, exercise: item.exercise, order: row.order ?? 0 });
        count++;
        if (entry.reps && entry.kg > 0) volume += entry.kg * entry.reps;
      });
    }
    // Los récords consecutivos pertenecen a la serie en que se consiguieron, incluso fuera de orden.
    completed.sort((a, b) => a.order - b.order);
    for (const { exercise, entry } of completed) {
      const before = { ...bests[exercise] };
      updateBests(bests, exercise, entry);
      for (const [key, value] of Object.entries(bests[exercise] || {})) {
        if (value > Math.max(before[key] || 0, previous[exercise]?.[key] || 0)) {
          (entry.records ??= {})[key] = value;
        }
      }
    }
    for (const [id, marks] of Object.entries(bests)) {
      for (const [key, value] of Object.entries(marks)) {
        if (value > (previous[id]?.[key] ?? 0)) {
          (records[id] ??= {})[key] = value;
          recordCount++;
        }
      }
    }
    return { count, total, volume: round(volume), recordCount, records, setsBySlot };
  }

  return { maxRestSeconds, trackingFor, parseDuration, formatDuration, parseKm, start, readSession, elapsed, clock, togglePause, remaining, adjustRest,
    expireRest, skipRest, addSet, addExercise, remove, measure, toggleSet, updateBests, evaluateSets, history, timeline, summarize };
})();
