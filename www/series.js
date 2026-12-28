globalThis.FormaSeries = (() => {
  const { estimateMax, gravity, summarize } = FormaPerformance;
  const el = id => document.getElementById(id);
  const number = (value, digits = 1) => value.toLocaleString('es-ES', { maximumFractionDigits: digits });
  const kg = value => number(value, 2) + ' kg';
  const date = time => new Date(time).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
  const demoRecords = new Map();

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
    const [label, hint, help] = loads[details.load ?? 'observe'];
    el('weightLabel').textContent = label;
    el('kg').setAttribute('aria-label', label + ' en kilos');
    el('weightHint').textContent = hint;
    el('loadHint').textContent = help + (details.moments ? ' Con 0 kg se omite el momento de la carga.' : '');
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

  function repText(rep, compact = false) {
    const p = rep.performance;
    if (!p?.acceleration) return p?.reason || 'Sin datos de movimiento';
    if (compact) return 'Picos · ' + (p.force ? number(p.force.max, 0) + ' N · ' : '') +
      number(p.acceleration.max, 2) + ' m/s²';
    const pair = (metric, unit, digits) => number(metric.mean, digits) + ' / ' + number(metric.max, digits) + ' ' + unit;
    return 'Media / máxima · ' + [p.force && pair(p.force, 'N', 0), pair(p.acceleration, 'm/s²', 2),
      pair(p.speed, 'm/s', 2)].filter(Boolean).join(' · ');
  }

  function modelNote(model, stats) {
    const { load, mass, ratio } = model;
    if (load === 'band' || load === 'assisted' || load === 'partial') return loads[load][2] + ' Sin estimación de fuerza ni de 1RM.';
    if (!mass) return load === 'system' ? 'Falta el peso corporal para estimar fuerza y 1RM.' : 'Con 0 kg se omiten la fuerza y el 1RM.';
    if (load === 'machine' || (load === 'pulley' && !ratio)) {
      return 'Peso nominal ' + number(mass * gravity, 0) + ' N. Sin una transmisión conocida no se estima la fuerza aplicada.';
    }
    const note = ratio ? 'Fuerza en el agarre de una polea ideal, con tirón recto.' :
      load === 'system' ? 'Fuerza vertical de soporte estimada con peso corporal y lastre, a partir del hombro.' :
        'Fuerza vertical estimada sobre la carga externa.';
    if (!stats.acceleration) return 'No hay trayectoria fiable. Comprueba el encuadre y mantén el móvil fijo.';
    const count = stats.force?.count ?? 0;
    return note + (count < stats.count ? ' Trayectoria válida para fuerza en ' + count + ' de ' + stats.count + ' repeticiones.' : '');
  }

  // Una clave por ejercicio, objetivo y transmisión. Las demos solo viven en memoria.
  function historyKey(exercise, goal, ratio) {
    return ['forma.series.v1', exercise, goal, ratio].join('.');
  }

  function read(key, demo) {
    if (demo) return demoRecords.get(key) ?? [];
    try {
      const records = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(records) ? records.filter(r => Number.isFinite(r?.at) && Number.isFinite(r.kg) &&
        Number.isFinite(r.count) && Number.isFinite(r.held) && (r.rm == null || Number.isFinite(r.rm))) : [];
    } catch { return []; }
  }

  function effortText(r) {
    const load = r.bodyKg ? kg(r.bodyKg) + ' + ' + kg(r.kg) : kg(r.kg);
    const effort = r.held ? number(r.held) + ' s' : r.count + ' rep. · RIR ' + r.rir;
    return load + ' · ' + effort;
  }

  function previousStats(r) {
    return [r.rm && '1RM ' + number(r.rm) + ' kg', r.force && 'Fuerza máx. ' + number(r.force.max, 0) + ' N',
      r.acceleration && 'Acel. máx. ' + number(r.acceleration.max, 2) + ' m/s²',
      r.speed && 'Rapidez media ' + number(r.speed.mean, 2) + ' m/s',
      r.count && r.matches + '/' + r.count + ' en objetivo', r.held && 'Mejor tramo ' + number(r.best) + ' s',
    ].filter(Boolean).join(' · ');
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
    const record = {
      ...stats, at: Date.now(), kg: s.kg, bodyKg: s.bodyKg, held: s.coach.heldMs / 1000,
      best: s.coach.bestHoldMs / 1000, matches: s.coach.reps.filter(rep => !rep.notes.length).length,
    };
    select.replaceChildren(...history.map((item, index) => new Option(date(item.at) + ' · ' + kg(item.kg), index)));
    el('comparison').hidden = !history.length;
    el('effort').hidden = hold;
    el('rmLabel').textContent = s.details.load === 'system' ? '1RM total estimado' :
      ['machine', 'pulley'].includes(s.details.load) ? '1RM en el equipo' : '1RM estimado';
    rir.value = '';
    rir.disabled = false;
    save.textContent = demo ? 'Guardar demo temporal' : 'Guardar serie';
    const storageHint = demo ? 'La demo solo se compara con otras demos hasta cerrar la app.' :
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
      el('saveStatus').textContent = !hold && record.rir == null ? 'Indica el RIR para guardar esta serie.' : storageHint;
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
      const records = [record, ...history].slice(0, 20);
      try {
        if (demo) demoRecords.set(key, records);
        else localStorage.setItem(key, JSON.stringify(records));
      } catch {
        el('saveStatus').textContent = 'No se pudo guardar en el dispositivo. Comprueba el almacenamiento.';
        return;
      }
      rir.disabled = save.disabled = true;
      save.textContent = demo ? 'Demo guardada' : 'Serie guardada';
      if (!demo) refreshHistory();
    };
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
      el('seriesTotals').textContent = s.kg ? 'Fuerza de sostén estática ≈ ' + number(s.kg * gravity, 0) + ' N' : 'Isometría sin carga indicada';
      el('modelNote').textContent = 'Durante la pausa se supone que el peso está quieto. No se estiman aceleraciones por repetición ni 1RM.';
    } else {
      el('seriesTotals').textContent = [
        model.mass && 'Volumen ' + kg(model.mass * stats.count),
        number(stats.tempo, 2) + ' s/rep.', number(stats.duration) + ' s en movimiento',
      ].filter(Boolean).join(' · ');
      el('trackingLabel').textContent = model.label + ' · ' + (stats.acceleration?.count ?? 0) + ' de ' + stats.count + ' rep. con trayectoria válida';
      for (const field of ['force', 'acceleration', 'speed']) {
        const digits = field === 'force' ? 0 : 2;
        el(field + 'Mean').textContent = stats[field] ? number(stats[field].mean, digits) : '—';
        el(field + 'Max').textContent = stats[field] ? number(stats[field].max, digits) : '—';
      }
      el('modelNote').textContent = modelNote(model, stats);
    }
    setupComparison(s, stats);
  }

  el('closeHistory').onclick = () => el('history').close();
  el('pulleyRatio').onchange = refreshHistory;
  return { configure, loadLabel, repText, show, refreshHistory };
})();
