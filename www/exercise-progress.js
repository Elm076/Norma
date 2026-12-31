// El historial conserva cada aparición en una sesión. La gráfica usa un solo máximo por sesión.
globalThis.FormaExerciseProgress = (() => {
  const valid = value => Number.isFinite(value) && value >= 0;

  function sessions(history, exercise) {
    const matches = [];
    for (const { id, name, at, items } of history) {
      const slots = items.filter(item => item.exercise === exercise && item.sets.length);
      if (!slots.length || !Number.isFinite(at)) continue;
      const best = {};
      function consider(metric, value, set) {
        if (valid(value) && (!best[metric] || value > best[metric].value)) best[metric] = { set, value };
      }
      for (const item of slots) {
        for (const set of item.sets) {
          // timeline ya recupera el 1RM de las series antiguas usando su RIR original.
          if (set.rm > 0) consider('rm', set.rm, set);
          consider('kg', set.kg, set);
          if (valid(set.kg) && set.reps > 0) {
            consider('volume', Math.round(set.kg * set.reps * 100) / 100, set);
          }
        }
      }
      matches.push({ id, name, at, slots, best });
    }
    return matches.sort((a, b) => b.at - a.at);
  }

  // Restar meses desde el día 1 evita que el 31 de marzo desborde febrero.
  function since(range, now) {
    if (range === 'all') return -Infinity;
    const date = new Date(now);
    const day = date.getDate();
    date.setHours(0, 0, 0, 0);
    date.setMonth(date.getMonth() - Number(range), 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
    return date.getTime();
  }

  function points(entries, metric, range, now = Date.now()) {
    const start = since(range, now);
    const series = [];
    for (const entry of entries) {
      const peak = entry.best[metric];
      if (peak && entry.at >= start && entry.at <= now) series.push({ entry, ...peak });
    }
    return series.reverse();
  }

  // Ejes lineales, con un margen para marcas constantes y una única sesión.
  function axes(points) {
    const start = points[0].entry.at, end = points.at(-1).entry.at;
    let low = Infinity, high = 0;
    for (const { value } of points) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    const minStep = Math.max((high - low) / 3, high * .015, .01);
    const base = 10 ** Math.floor(Math.log10(minStep));
    const step = [1, 2, 2.5, 5, 10].map(n => n * base).find(n => n >= minStep);
    const min = Math.max(0, Math.floor(low / step) * step - (high === low ? step * 2 : 0));
    const ticks = Array.from({ length: 5 }, (_, i) => min + i * step);
    return {
      ticks, start, end,
      x: at => end === start ? .5 : (at - start) / (end - start),
      y: value => (ticks[4] - value) / (step * 4),
    };
  }

  return { sessions, since, points, axes };
})();
