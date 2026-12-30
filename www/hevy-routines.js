globalThis.FormaHevyRoutines = (() => {
  const normalizeTitle = title => title.trim().normalize('NFD')
    .replace(/\p{Mark}/gu, '').toLowerCase().replace(/\s+/g, ' ');
  const templateIds = new Map(FormaHevy.flatMap(row =>
    (row.templates ?? []).map(([id]) => [id, row.key ?? row.templates[0][0]])));
  const measurements = ['weight_kg', 'reps', 'duration_seconds', 'distance_meters', 'custom_metric'];
  const types = new Set(['normal', 'warmup', 'failure', 'dropset']);
  const numberOrNull = value => Number.isFinite(value) && value >= 0 ? value : null;

  function normalizePlan(plan) {
    if (!Array.isArray(plan?.sets) || !plan.sets.length) return undefined;
    const sets = plan.sets.map(set => {
      const clean = Object.fromEntries(measurements.map(key => [key, numberOrNull(set?.[key])]));
      const start = numberOrNull(set?.rep_range?.start);
      const end = numberOrNull(set?.rep_range?.end);
      return {
        ...clean,
        type: types.has(set?.type) ? set.type : 'normal',
        rep_range: start !== null && end !== null && start <= end ? { start, end } : null,
      };
    });
    return { sets, restSeconds: numberOrNull(plan.restSeconds) };
  }

  function convert(data, exercises) {
    const source = Array.isArray(data) ? data : data?.routines;
    if (!Array.isArray(source) || !source.length) {
      throw new Error('El archivo no contiene rutinas de Hevy.');
    }
    const idsByTitle = new Map();
    for (const [id, exercise] of Object.entries(exercises)) {
      for (const title of [exercise.name, ...exercise.aliases]) {
        const key = normalizeTitle(title);
        if (!idsByTitle.has(key)) idsByTitle.set(key, new Set());
        idsByTitle.get(key).add(id);
      }
    }
    return source.map(routine => {
      if (typeof routine?.id !== 'string' || !routine.id.trim() ||
          typeof routine.title !== 'string' || !Array.isArray(routine.exercises)) {
        throw new Error('El archivo contiene una rutina de Hevy con un formato inválido.');
      }
      const items = routine.exercises.map(entry => {
        const title = typeof entry?.title === 'string' ? entry.title : '';
        const byTemplate = templateIds.get(entry?.exercise_template_id);
        const byTitle = idsByTitle.get(normalizeTitle(title));
        const exercise = byTemplate ?? (byTitle?.size === 1 ? [...byTitle][0] : null);
        if (!exercise || !Object.hasOwn(exercises, exercise)) {
          throw new Error('No se pudo identificar en Norma el ejercicio «' + (title || 'sin nombre') + '».');
        }
        const pinned = Array.isArray(entry.pinned_notes) ? entry.pinned_notes.map(note => note?.content) : [];
        const notes = [...new Set([entry.notes, ...pinned]
          .filter(note => typeof note === 'string').map(note => note.trim()).filter(Boolean))].join('\n\n');
        const plan = normalizePlan({ sets: entry.sets, restSeconds: entry.rest_seconds });
        const sets = plan?.sets ?? [];
        const first = sets.find(set => set.type !== 'warmup') ?? sets[0];
        return { exercise, sets: sets.length || 1, kg: first?.weight_kg ?? 0, notes, plan,
          restSeconds: numberOrNull(entry.rest_seconds) ?? 0 };
      });
      return { id: 'hevy-' + routine.id.trim(), name: routine.title, items };
    });
  }

  return { convert, normalizePlan };
})();
