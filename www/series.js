globalThis.FormaSeries = (() => {
  const { estimateMax, summarize } = FormaPerformance;
  const el = id => typeof document !== 'undefined' ? document.getElementById(id) : null;
  const number = (value, digits = 1) => value.toLocaleString('es-ES', { maximumFractionDigits: digits });
  const kg = value => number(value, 2) + ' kg';
  const date = time => new Date(time).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const demoRecords = new Map();
  const seriesPrefix = 'forma.series.v1.';
  const maxLocalSeriesPerKey = 50;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isUuid = value => typeof value === 'string' && uuidPattern.test(value);
  const saveListeners = new Set();

  function makeId() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
      const n = Math.floor(Math.random() * 16);
      return (ch === 'x' ? n : ((n & 0x3) | 0x8)).toString(16);
    });
  }

  function storageKeys(storage = globalThis.localStorage) {
    if (!storage) return [];
    const keys = [];
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(seriesPrefix)) keys.push(key);
      }
      return keys;
    }
    if (storage.data instanceof Map) {
      for (const key of storage.data.keys()) {
        if (key.startsWith(seriesPrefix)) keys.push(key);
      }
      return keys;
    }
    return Object.keys(storage).filter(key => key.startsWith(seriesPrefix));
  }

  function parseHistoryKey(key) {
    if (!key?.startsWith(seriesPrefix)) return null;
    const parts = key.slice(seriesPrefix.length).split('.');
    if (parts.length < 3) return null;
    const ratio = Number(parts.pop());
    const goal = Number(parts.pop());
    const exercise = parts.join('.');
    if (!exercise || ![0, 1].includes(goal) || ![0, 0.5, 1].includes(ratio)) return null;
    return { exercise, goal, ratio };
  }

  function normalizeSeriesRecord(r) {
    if (!r || !Number.isFinite(r.at) || !Number.isFinite(r.kg) ||
        !Number.isFinite(r.count) || !Number.isFinite(r.held) ||
        (r.rm != null && !Number.isFinite(r.rm))) return null;
    return {
      ...r,
      id: isUuid(r.id) ? r.id : makeId(),
      updatedAt: Number.isFinite(r.updatedAt) ? r.updatedAt : r.at,
      deletedAt: Number.isFinite(r.deletedAt) ? r.deletedAt : null,
      pendingSync: Boolean(r.pendingSync),
    };
  }

  function readRawRecords(key, storage = globalThis.localStorage) {
    if (!storage) return [];
    try {
      const records = JSON.parse(storage.getItem(key) || '[]');
      return Array.isArray(records) ? records.map(normalizeSeriesRecord).filter(Boolean) : [];
    } catch { return []; }
  }

  const loads = {
    free: ['Peso total', 'Carga externa', 'Suma la barra, los discos o ambas mancuernas. La fuerza vertical se estima sobre esa carga.'],
    system: ['Lastre', 'Peso añadido', 'Suma solo el lastre en este campo. Introduce también tu peso corporal para estimar la fuerza de soporte y el 1RM total.'],
    machine: ['Peso indicado', 'Según el equipo', 'Usa el peso marcado en el equipo. La geometría y transmisión pueden modificar la resistencia. Compara solo en el mismo aparato.'],
    pulley: ['Peso de placas', 'Antes de la reducción', 'Indica la relación si la conoces. En una polea 2:1, las placas recorren la mitad de la distancia del agarre.'],
    band: ['Resistencia', 'Referencia de la banda', 'La tensión varía al estirar la banda. Los kilos sirven como referencia.'],
    assisted: ['Asistencia', 'Peso de ayuda', 'Registra la ayuda de la máquina. Más asistencia reduce la carga soportada.'],
    partial: ['Lastre', 'Peso añadido', 'El reparto del peso corporal entre los apoyos es desconocido. Solo se registra el lastre.'],
    observe: ['Peso total', 'Opcional · registro', 'El peso es opcional y solo aparece en el resumen y en la vista en directo.'],
  };

  function configure(details) {
    const [label, hint, help] = loads[details.load] ?? loads.observe;
    el('weightLabel').textContent = label;
    el('kg').setAttribute('aria-label', label + ' en kilos');
    el('weightHint').textContent = hint;
    el('loadHint').textContent = details.hold ? 'Indica la carga total para comparar el tiempo en rango.' :
      help + (details.moments ? ' Con 0 kg se omite el momento de la carga.' : '');
    el('performanceHint').hidden = !!details.observe || !!details.hold;
    el('bodyRow').hidden = details.load !== 'system';
    el('pulleyRow').hidden = details.load !== 'pulley';
    el('pulleyRatio').value = '0';
    refreshHistory();
  }

  function loadLabel(s) {
    if (s.details.load === 'system') {
      return [s.bodyKg && kg(s.bodyKg) + ' corporal', s.kg && kg(s.kg) + ' de lastre'].filter(Boolean).join(' + ');
    }
    const ratio = s.ratio ? (s.ratio === 1 ? ' · 1:1' : ' · 2:1') : '';
    if (!s.kg) return '';
    return kg(s.kg) + (s.details.load === 'assisted' ? ' de ayuda' : '') + ratio;
  }

  const seconds = value => number(value, 2) + ' s';

  function phaseText(p) {
    if (p.reason) return p.reason;
    const pair = (metric, unit, digits) => number(metric.mean, digits) + ' / ' + number(metric.max, digits) + ' ' + unit;
    function line(label, phase) {
      const time = phase.tempo === undefined ? seconds(phase.duration) :
        phase.count ? seconds(phase.tempo) + '/rep.' : 'Sin fases detectadas';
      return [label, time, phase.reason, phase.force && pair(phase.force, 'N', 0),
        phase.acceleration && pair(phase.acceleration, 'm/s²', 2), phase.speed && pair(phase.speed, 'm/s', 2),
      ].filter(Boolean).join(' · ');
    }
    return [
      (p.concentric.speed || p.eccentric.speed) && 'Media / máxima',
      line('Concéntrica', p.concentric), line('Excéntrica', p.eccentric),
      p.pause && 'Pausa en el giro · ' + seconds(p.pause),
    ].filter(Boolean).join('\n');
  }

  function repText(rep, compact = false) {
    const p = rep.performance;
    if (!compact || p.reason) return phaseText(p);
    const c = p.concentric;
    if (!c.acceleration) return 'Concéntrica · ' + c.reason;
    return 'Picos conc. · ' + (c.force ? number(c.force.max, 0) + ' N · ' : '') +
      number(c.acceleration.max, 2) + ' m/s²';
  }

  function modelNote(model, stats) {
    const { load, mass, ratio } = model;
    if (load === 'band' || load === 'assisted' || load === 'partial') return loads[load][2] + ' Sin estimación de fuerza ni de 1RM.';
    if (!mass) return load === 'system' ? 'Falta el peso corporal para estimar fuerza y 1RM.' : 'Con 0 kg se omiten la fuerza y el 1RM.';
    if (load === 'machine' || (load === 'pulley' && !ratio)) {
      return 'Para estimar la fuerza aplicada se necesita conocer la transmisión del equipo.';
    }
    const note = ratio ? 'Fuerza en el agarre de una polea ideal, con tirón recto.' :
      load === 'system' ? 'Fuerza vertical de soporte estimada con peso corporal y lastre, a partir del hombro.' :
        'Fuerza vertical estimada sobre la carga externa.';
    if (!stats.concentric.acceleration) return 'Sin trayectoria concéntrica fiable. Comprueba el encuadre y mantén el móvil fijo.';
    const count = stats.concentric.force?.count ?? 0;
    return note + (count < stats.count ? ' Trayectoria válida para fuerza en ' + count + ' de ' + stats.count + ' repeticiones.' : '');
  }

  // Una clave por ejercicio, objetivo y transmisión. Las demos solo viven en memoria.
  function historyKey(exercise, goal, ratio) {
    return ['forma.series.v1', exercise, goal, ratio].join('.');
  }

  function read(key, demo, storage = globalThis.localStorage) {
    if (demo) return demoRecords.get(key) ?? [];
    return readRawRecords(key, storage).filter(r => r.deletedAt == null);
  }

  function effortText(r) {
    const load = r.bodyKg ? kg(r.bodyKg) + ' + ' + kg(r.kg) : kg(r.kg);
    const effort = r.held ? number(r.held) + ' s' : r.count + ' rep. · RIR ' + r.rir;
    return load + ' · ' + effort;
  }

  function previousStats(r) {
    const result = [r.rm && '1RM ' + number(r.rm) + ' kg',
      r.count && r.matches + '/' + r.count + ' en objetivo', r.held && 'Mejor tramo ' + number(r.best) + ' s',
    ].filter(Boolean).join(' · ');
    if (!r.count) return result;
    // Los registros anteriores solo tienen métricas del ciclo completo.
    return result + '\n' + (r.concentric && r.eccentric ? phaseText(r) : 'Registro anterior sin desglose por fases.');
  }

  function drawTrend(records) {
    const values = records.map(r => r.rm).filter(v => v > 0).reverse();
    el('trend').hidden = values.length < 2;
    if (values.length < 2) return;
    const min = Math.min(...values), max = Math.max(...values);
    const dots = el('trendDots');
    dots.replaceChildren();
    const points = values.map((v, i) => {
      const x = 5 + i * 290 / (values.length - 1);
      const y = 36 - (v - (min + max) / 2) * 52 / Math.max(max - min, max * 0.1);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
      dot.setAttribute('r', i === values.length - 1 ? 4 : 2.5);
      dots.append(dot);
      return x + ',' + y;
    });
    el('trendLine').setAttribute('points', points.join(' '));
    el('trendRange').textContent = number(values[0]) + ' → ' + number(values.at(-1)) + ' kg';
    el('trendLegend').textContent = values.length + ' series en orden cronológico · Mejor marca ' + number(max) + ' kg';
  }

  function refreshHistory() {
    const exercise = el('exercise').value;
    const details = FormaExercises[exercise];
    const goal = Number(document.querySelector('input[name="goal"]:checked').value);
    const ratio = Number(el('pulleyRatio').value);
    const records = read(historyKey(exercise, goal, ratio), false);
    el('openHistory').hidden = !records.length;
    el('openHistory').textContent = 'Ver series anteriores (' + records.length + ')';
    el('openHistory').onclick = () => {
      el('historyContext').textContent = details.name + ' · ' + details.goals[goal];
      drawTrend(records);
      const list = el('historyList');
      list.replaceChildren();
      for (const record of records) {
        const row = document.createElement('div');
        row.className = 'rep';
        const title = document.createElement('b');
        const text = document.createElement('p');
        title.textContent = date(record.at) + ' · ' + effortText(record);
        text.textContent = previousStats(record);
        row.append(title, text);
        if (record.repetitions?.length) {
          const breakdown = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = 'Ver por repetición';
          breakdown.append(summary);
          record.repetitions.forEach((p, index) => {
            const detail = document.createElement('small');
            detail.textContent = 'Rep. ' + (index + 1) + ' · ' + phaseText(p);
            breakdown.append(detail);
          });
          row.append(breakdown);
        }
        list.append(row);
      }
      el('history').showModal();
    };
  }

  function change(now, before, unit) {
    const delta = now - before;
    const signed = n => (n > 0 ? '+' : '') + number(n);
    return signed(delta) + ' ' + unit + (before ? ' (' + signed(delta * 100 / before) + ' %)' : '');
  }

  function comparison(now, before) {
    if (now.held) return 'Tiempo en rango ' + change(now.held, before.held, 's');
    if (now.rm && before.rm) return '1RM estimado ' + change(now.rm, before.rm, 'kg');
    if (before.rm && now.rir == null) return 'Elige el RIR para comparar el 1RM.';
    if (now.kg !== before.kg || now.bodyKg !== before.bodyKg || now.rir !== before.rir) return 'Carga o RIR diferentes. Compara los datos por separado.';
    return 'Repeticiones ' + change(now.count, before.count, 'rep.');
  }

  function setupComparison(s, stats) {
    const { mass } = s.coach.model;
    const { demo } = s;
    const hold = !!s.details.hold;
    const key = historyKey(s.exercise, s.goal, s.ratio);
    const history = read(key, demo);
    const select = el('compareWith');
    const save = el('saveSeries');
    const rir = el('rir');
    const now = Date.now();
    const record = {
      ...stats, id: makeId(), at: now, updatedAt: now, deletedAt: null, pendingSync: !demo,
      kg: s.kg, bodyKg: s.bodyKg, held: s.coach.heldMs / 1000,
      repetitions: s.coach.reps.map(rep => rep.performance),
      best: s.coach.bestHoldMs / 1000, matches: s.coach.reps.filter(rep => !rep.notes.length).length,
    };
    select.replaceChildren(...history.map((item, index) => new Option(date(item.at) + ' · ' + kg(item.kg), index)));
    el('comparison').hidden = !history.length;
    el('effort').hidden = hold;
    el('rmLabel').textContent = s.details.load === 'system' ? '1RM total estimado' :
      ['machine', 'pulley'].includes(s.details.load) ? '1RM en el equipo' : '1RM estimado';
    rir.value = s.target?.rir ?? '';
    rir.disabled = false;
    save.textContent = demo ? 'Guardar demo temporal' : s.target ? 'Guardar también en el comparador' : 'Guardar serie';
    const storageHint = demo ? 'La demo solo se compara con otras demos hasta cerrar la app.' :
      s.target ? 'El comparador guarda una copia de las métricas por separado.' :
      'Se guardan las últimas 20 series de este objetivo en el dispositivo, sin vídeo.';

    function update() {
      record.rir = rir.value === '' ? null : Number(rir.value);
      record.rm = estimateMax(mass, record.count, record.rir);
      el('rmValue').textContent = record.rm ? number(record.rm) + ' kg' : '—';
      const warnings = [];
      if (record.rm) {
        warnings.push(kg(mass) + ' × ' + record.count + ' rep. · RIR ' + record.rir + '.');
        if (record.count + record.rir > 10 || record.rir > 3) warnings.push('Mayor incertidumbre por las repeticiones o el RIR.');
      }
      if (record.matches < record.count) warnings.push('Incluye las repeticiones marcadas para revisar.');
      el('rmDetail').textContent = warnings.join(' ');
      save.disabled = rir.disabled || (!hold && record.rir == null);
      el('saveStatus').textContent = !hold && record.rir == null ?
        (s.target ? 'El RIR es opcional en el entrenamiento. Para guardar una copia en el comparador, elige un valor.' :
          'Indica el RIR para guardar esta serie.') : storageHint;
      const before = history[select.value];
      if (before) {
        el('difference').textContent = comparison(record, before);
        el('previousStats').textContent = effortText(before) + ' · ' + previousStats(before);
      }
    }

    rir.onchange = select.onchange = update;
    update();
    save.onclick = () => {
      if (save.disabled) return;
      const records = [record, ...history].slice(0, maxLocalSeriesPerKey);
      try {
        if (demo) demoRecords.set(key, records);
        else localStorage.setItem(key, JSON.stringify(records));
      } catch {
        el('saveStatus').textContent = 'No se pudo guardar en el dispositivo. Comprueba el almacenamiento.';
        return;
      }
      rir.disabled = save.disabled = true;
      save.textContent = demo ? 'Demo guardada' : 'Serie guardada';
      if (!demo) {
        refreshHistory();
        for (const listener of saveListeners) {
          try { listener(record); } catch {}
        }
      }
    };
  }

  function showMetric(id, metric, digits = 2) {
    el(id + 'Mean').textContent = metric ? number(metric.mean, digits) : '—';
    el(id + 'Max').textContent = metric ? number(metric.max, digits) : '—';
  }

  function show(s) {
    const stats = summarize(s.coach.reps);
    const model = s.coach.model;
    const hold = !!s.details.hold;
    const panel = el('performance');
    panel.hidden = !!s.details.observe || !(hold ? s.coach.heldMs : stats.count);
    if (panel.hidden) return;
    el('mathInfo').open = false;
    el('motionStats').hidden = el('mathInfo').hidden = hold;
    if (hold) {
      el('seriesTotals').textContent = 'Isometría' + (s.kg ? ' · ' + kg(s.kg) : '');
      el('modelNote').textContent = 'Se registra el tiempo en rango. La isometría carece de fase concéntrica.';
    } else {
      el('seriesTotals').textContent = [
        model.mass && 'Volumen ' + kg(model.mass * stats.count),
        seconds(stats.tempo) + '/rep.', seconds(stats.duration) + ' en total',
      ].filter(Boolean).join(' · ');
      el('trackingLabel').textContent = [
        model.label, stats.pause && 'Pausas en el giro ' + seconds(stats.pause),
        stats.concentric.count < stats.count && 'Fases identificadas en ' + stats.concentric.count + ' de ' + stats.count + ' rep.',
      ].filter(Boolean).join(' · ');
      for (const phase of ['concentric', 'eccentric']) {
        const part = stats[phase];
        el(phase + 'Time').textContent = part.count ? seconds(part.duration) + ' · ' + seconds(part.tempo) + '/rep.' : '—';
        el(phase + 'Count').textContent = (part.speed?.count ?? 0) + '/' + stats.count + ' trayectorias';
      }
      showMetric('force', stats.concentric.force, 0);
      showMetric('acceleration', stats.concentric.acceleration);
      showMetric('speed', stats.concentric.speed);
      showMetric('eccentricSpeed', stats.eccentric.speed);
      el('modelNote').textContent = modelNote(model, stats);
    }
    setupComparison(s, stats);
  }

  function exportForSync({ markAllPending = false, storage = globalThis.localStorage } = {}) {
    const out = [];
    for (const key of storageKeys(storage)) {
      const meta = parseHistoryKey(key);
      if (!meta) continue;
      let raw;
      try { raw = JSON.parse(storage.getItem(key) || '[]'); } catch { continue; }
      if (!Array.isArray(raw)) continue;
      let mutated = false;
      const normalized = [];
      for (const item of raw) {
        const clean = normalizeSeriesRecord(item);
        if (!clean) continue;
        if (!isUuid(item.id) || !Number.isFinite(item.updatedAt)) mutated = true;
        if (markAllPending && !clean.pendingSync) {
          clean.pendingSync = true;
          mutated = true;
        }
        normalized.push(clean);
        if (clean.pendingSync) out.push({ ...meta, key, record: clean });
      }
      if (mutated) {
        try { storage.setItem(key, JSON.stringify(normalized)); } catch {}
      }
    }
    return out;
  }

  function markSynced(entries, storage = globalThis.localStorage) {
    if (!Array.isArray(entries) || !entries.length) return;
    const byId = new Map(entries.map(e => [e.id, e]));
    for (const key of storageKeys(storage)) {
      const records = readRawRecords(key, storage);
      let changed = false;
      const next = records.map(rec => {
        const ack = byId.get(rec.id);
        if (!ack) return rec;
        changed = true;
        return {
          ...rec,
          updatedAt: Number.isFinite(ack.serverUpdatedAt) ? ack.serverUpdatedAt : rec.updatedAt,
          pendingSync: false,
        };
      });
      if (changed) {
        try { storage.setItem(key, JSON.stringify(next)); } catch {}
      }
    }
  }

  // Unión append-only sin duplicados por UUID (respeta borrados lógicos deleted_at).
  function mergeRemote(remoteRows, storage = globalThis.localStorage) {
    if (!Array.isArray(remoteRows) || !remoteRows.length || !storage) return { changed: false };
    const grouped = new Map();
    for (const row of remoteRows) {
      if (!row?.id || !isUuid(row.id)) continue;
      const exercise = row.exercise_id ?? row.exercise;
      const goal = Number(row.goal);
      const ratio = Number(row.pulley_ratio ?? row.ratio ?? 0);
      if (!exercise || ![0, 1].includes(goal) || ![0, 0.5, 1].includes(ratio)) continue;
      const key = historyKey(exercise, goal, ratio);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row);
    }
    let changed = false;
    for (const [key, rows] of grouped) {
      const byId = new Map(readRawRecords(key, storage).map(rec => [rec.id, rec]));
      for (const row of rows) {
        const performedAt = Number.isFinite(row.at) ? row.at : Date.parse(row.performed_at || '');
        if (!Number.isFinite(performedAt)) continue;
        const updatedAt = Number.isFinite(row.updatedAt) ? row.updatedAt : (Date.parse(row.updated_at || '') || performedAt);
        const deletedAt = row.deletedAt ?? (row.deleted_at ? Date.parse(row.deleted_at) : null);
        const metrics = row.metrics && typeof row.metrics === 'object' ? row.metrics : {};
        const rec = {
          id: row.id,
          at: performedAt,
          updatedAt,
          deletedAt: Number.isFinite(deletedAt) ? deletedAt : null,
          pendingSync: false,
          kg: Number(row.kg ?? 0),
          bodyKg: Number(row.body_kg ?? row.bodyKg ?? 0),
          count: Number(row.reps_count ?? row.count ?? 0),
          matches: Number(row.matches_count ?? row.matches ?? 0),
          rir: row.rir == null ? null : Number(row.rir),
          rm: row.estimated_1rm == null ? (row.rm ?? null) : Number(row.estimated_1rm),
          held: Number(row.held_seconds ?? row.held ?? 0),
          best: Number(row.best_hold_seconds ?? row.best ?? 0),
          duration: metrics.duration ?? row.duration ?? 0,
          tempo: metrics.tempo ?? row.tempo ?? 0,
          pause: metrics.pause ?? row.pause ?? 0,
          concentric: metrics.concentric ?? row.concentric ?? {},
          eccentric: metrics.eccentric ?? row.eccentric ?? {},
          repetitions: Array.isArray(metrics.repetitions) ? metrics.repetitions : (row.repetitions ?? []),
        };
        const prev = byId.get(rec.id);
        if (!prev || updatedAt >= (prev.updatedAt ?? 0)) {
          byId.set(rec.id, rec);
          changed = true;
        }
      }
      const merged = [...byId.values()]
        .filter(rec => rec.deletedAt == null)
        .sort((a, b) => b.at - a.at)
        .slice(0, maxLocalSeriesPerKey);
      try { storage.setItem(key, JSON.stringify(merged)); } catch {}
    }
    if (changed && el('exercise')) refreshHistory();
    return { changed };
  }

  function countLocal(storage = globalThis.localStorage) {
    let total = 0;
    for (const key of storageKeys(storage)) {
      total += read(key, false, storage).length;
    }
    return total;
  }

  function getPendingCount(storage = globalThis.localStorage) {
    let total = 0;
    for (const key of storageKeys(storage)) {
      for (const rec of readRawRecords(key, storage)) {
        if (rec.pendingSync) total++;
      }
    }
    return total;
  }

  function clearLocal(storage = globalThis.localStorage) {
    if (!storage) return;
    for (const key of storageKeys(storage)) {
      try { storage.removeItem(key); } catch {}
    }
    if (el('exercise')) refreshHistory();
  }

  function onSave(listener) {
    if (typeof listener !== 'function') return () => {};
    saveListeners.add(listener);
    return () => saveListeners.delete(listener);
  }

  if (el('closeHistory')) el('closeHistory').onclick = () => el('history').close();
  if (el('pulleyRatio')) el('pulleyRatio').onchange = refreshHistory;
  return {
    configure, loadLabel, repText, phaseText, show, refreshHistory,
    historyKey, exportForSync, markSynced, mergeRemote, countLocal, getPendingCount, clearLocal, onSave,
  };
})();
