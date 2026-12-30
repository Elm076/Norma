// Historial local de entrenamientos completos, independiente de las series de cámara.
globalThis.FormaWorkoutHistory = (() => {
  const byId = id => document.getElementById(id);
  const kg = value => value == null ? '—' : value.toLocaleString('es-ES', { maximumFractionDigits: 2 });
  const series = n => n + (n === 1 ? ' serie' : ' series');
  const shortDate = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' });
  const fullDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
  const dayName = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
  const stamp = at => new Date(at).toDateString();
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu, '').trim();
  const labels = {
    rm: '1RM',
    kg: 'Peso máximo',
    volume: 'Volumen de serie',
    reps: 'Máx. repeticiones',
    seconds: 'Mayor duración',
    km: 'Mayor distancia',
  };

  function formatMark(key, value) {
    if (key === 'reps') return value + ' reps';
    if (key === 'seconds') return FormaWorkout.formatDuration(value);
    if (key === 'km') return kg(value) + ' km';
    return kg(value) + ' kg';
  }

  function node(tag, className = '', value = '') {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = value;
    return el;
  }

  function metric(icon, text) {
    const span = node('span', 'history-metric');
    span.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>';
    span.append(text);
    return span;
  }

  function metrics(workout) {
    const group = node('span', 'history-metrics');
    if (Number.isFinite(workout.durationMs)) group.append(metric('tempo', FormaWorkout.clock(workout.durationMs)));
    group.append(metric('tick', series(workout.count)), metric('material-barbell', kg(workout.volume) + ' kg'));
    if (workout.recordCount) {
      const badge = metric('trophy', workout.recordCount + (workout.recordCount === 1 ? ' récord' : ' récords'));
      badge.classList.add('personal-record');
      group.append(badge);
    }
    return group;
  }

  function marksText(marks) {
    return Object.entries(labels).filter(([key]) => marks?.[key] > 0)
      .map(([key, label]) => label + ' ' + formatMark(key, marks[key])).join(' · ');
  }

  function muscleChart(parts, compact = false) {
    const group = node(compact ? 'details' : 'section', 'muscle-chart');
    if (!parts.length) return group;
    const heading = node(compact ? 'summary' : 'h3', '', compact ? 'Grupos trabajados' : 'Reparto muscular');
    if (compact) {
      const icons = node('span', 'muscle-preview');
      for (const { key } of parts.slice(0, 3)) {
        const icon = node('span', 'muscle-figure');
        icon.style.backgroundPosition = FormaSearch.musclePosition(key);
        icon.title = FormaSearch.muscles[key];
        icons.append(icon);
      }
      if (parts.length > 3) icons.append('+' + (parts.length - 3));
      heading.append(icons);
    }
    group.append(heading);
    for (const { key, count, percent } of parts) {
      const line = node('div', 'muscle-line');
      const track = node('span', 'muscle-track');
      const bar = node('span');
      bar.style.width = percent + '%';
      track.append(bar);
      line.append(node('b', '', FormaSearch.muscles[key]), node('small', '', kg(count) + (count === 1 ? ' serie' : ' series')),
        node('strong', '', kg(percent) + ' %'), track);
      group.append(line);
    }
    group.append(node('p', '', 'Cada serie suma 1 al grupo principal y 0,5 a cada secundario. El porcentaje usa el total ponderado.'));
    return group;
  }

  function showWeek(workouts) {
    const range = byId('periodOptions').querySelector('[aria-pressed=true]').dataset.period;
    const { today, first, recent, duration, untimed, muscles } = FormaInsights.period(workouts, range);
    byId('periodTitle').textContent = { week: 'Últimos 7 días', month: 'Este mes', year: 'Este año', all: 'Histórico total' }[range];
    byId('trainingHours').querySelector('strong').textContent = duration == null ? '—' :
      duration > 0 && duration < 60000 ? '< 1 min' :
      Math.floor(duration / 3600000) + ' h ' + String(Math.floor(duration / 60000) % 60).padStart(2, '0') + ' min';
    byId('missingDuration').hidden = !untimed;
    const chart = byId('periodMuscles');
    const expanded = !!chart.querySelector('details[open]');
    chart.replaceChildren();
    if (muscles.length) {
      const next = muscleChart(muscles, true);
      next.open = expanded;
      chart.append(next);
    }
    const days = byId('weekDays');
    days.replaceChildren();
    days.hidden = range !== 'week';
    byId('weekRange').textContent = range === 'all' ?
      (recent.length ? 'Desde ' + new Date(recent.at(-1).at).toLocaleDateString('es-ES') : '') :
      range === 'year' ? today.getFullYear() : shortDate.format(first) + ' – ' + shortDate.format(today);
    for (let i = 0; i < 7; i++) {
      const date = new Date(first);
      date.setDate(first.getDate() + i);
      const n = recent.filter(row => stamp(row.at) === stamp(date)).length;
      const li = node('li', n ? 'trained' : '');
      if (i === 6) li.setAttribute('aria-current', 'date');
      li.setAttribute('aria-label', shortDate.format(date) + ' · ' + n + (n === 1 ? ' entrenamiento' : ' entrenamientos'));
      li.append(node('span', '', dayName.format(date).replace('.', '')), node('b', '', date.getDate()));
      days.append(li);
    }
    byId('weekSessions').textContent = recent.length;
    byId('weekSets').textContent = recent.reduce((sum, workout) => sum + workout.count, 0);
    byId('weekVolume').textContent = kg(recent.reduce((sum, workout) => sum + workout.volume, 0));
  }

  function detailButton(exercise, set, record) {
    const button = node('button', record ? 'award-button' : 'metrics-link');
    button.type = 'button';
    button.setAttribute('aria-label', (record ? 'Ver récords' : 'Ver análisis') + ' de la serie ' + set.number);
    button.append(metric(record ? 'trophy' : set.analysis.video ? 'play' : 'tempo',
      record ? '' : set.analysis.video ? 'Vídeo y métricas' : 'Ver métricas'));
    button.onclick = () => showSet(exercise, set);
    return button;
  }

  let playback;
  async function showSet(exercise, set) {
    const modal = byId('setDetails');
    const content = byId('setContent');
    const details = FormaExercises[exercise];
    byId('setDetailsTitle').textContent = (details?.name || 'Ejercicio') + ' · Serie ' + set.number;
    content.replaceChildren();
    if (set.records) {
      content.append(node('h3', 'gold-heading', 'Récord personal'));
      for (const [key, value] of Object.entries(set.records)) {
        const line = node('div', 'mark-detail');
        line.append(metric('trophy', labels[key]), node('b', '', formatMark(key, value)));
        content.append(line);
      }
    }
    const a = set.analysis;
    modal.showModal();
    modal.scrollTop = 0;
    if (!a) return;
    const state = node('p', 'video-state', 'Abriendo vídeo…');
    const replay = a.video && FormaReplay.savedPlayer(a.duration, state);
    const video = replay?.video;
    if (replay) content.append(replay.panel, state);
    const summary = a.stats;
    const lines = [details?.goals[a.goal], FormaWorkout.clock(a.duration), kg(a.kg) + ' kg'];
    if (a.bodyKg) lines.push(kg(a.bodyKg) + ' kg corporales');
    if (a.ratio) lines.push(a.ratio === 1 ? 'Polea 1:1' : 'Polea 2:1');
    content.append(node('p', 'capture-info', lines.filter(Boolean).join(' · ')));
    if (summary.count) {
      content.append(node('h3', '', a.reps.filter(rep => !rep.notes.length).length + ' de ' + summary.count + ' en objetivo'));
      const table = node('table', 'logged-sets analysis-table');
      for (const [phase, part] of [['Concéntrica', summary.concentric], ['Excéntrica', summary.eccentric]]) {
        const h = table.insertRow();
        for (const text of [phase, 'Media', 'Máx.']) h.append(node('th', '', text));
        for (const [key, unit] of [['force', 'Fuerza · N'], ['speed', 'Rapidez · m/s'], ['acceleration', 'Acel. · m/s²']]) {
          if (!part[key]) continue;
          const tr = table.insertRow();
          for (const value of [unit, kg(part[key].mean), kg(part[key].max)]) tr.insertCell().textContent = value;
        }
        const tr = table.insertRow();
        tr.insertCell().textContent = 'Tiempo total';
        const cell = tr.insertCell();
        cell.colSpan = 2;
        cell.textContent = part.count ? kg(part.duration) + ' s' : 'Sin datos';
      }
      content.append(table, node('small', '', 'Estimaciones de cámara. Solo se muestran métricas disponibles.'));
      for (const [i, rep] of a.reps.entries()) {
        const box = node('details', 'analysis-rep');
        box.append(node('summary', '', 'Rep. ' + (i + 1) + ' · ' + (rep.notes.length ? 'Revisar' : 'En objetivo')));
        if (rep.notes.length) box.append(node('p', '', rep.notes.join(' ')));
        if (rep.performance) box.append(node('p', '', FormaSeries.phaseText(rep.performance)));
        const peak = a.peaks.find(peak => peak.rep === i + 1);
        if (peak && a.video) {
          const seek = node('button', 'metrics-link', 'Ver pico · ' + FormaVideo.stamp(peak.time));
          seek.onclick = () => {
            if (!video.src) return;
            video.currentTime = Math.max(0, peak.time / 1000 - 0.4);
            replay.panel.scrollIntoView({ block: 'nearest' });
            replay.play();
          };
          box.append(seek);
        }
        content.append(box);
      }
    } else {
      const text = a.heldMs ? 'Tiempo en rango · ' + kg(a.heldMs / 1000) + ' s · Mejor tramo ' + kg(a.bestHoldMs / 1000) + ' s' :
        a.minAngle != null ? 'Recorrido · ' + kg(a.minAngle) + '° – ' + kg(a.maxAngle) + '°' : 'Sin repeticiones detectadas.';
      content.append(node('p', 'capture-info', text));
    }
    if (!a.video) return;
    try {
      const clip = await FormaWorkoutMedia.read(a.video);
      if (!modal.open || !video.isConnected) return;
      if (!clip) throw Error();
      playback = URL.createObjectURL(clip);
      video.onerror = () => { state.hidden = false; state.textContent = 'El dispositivo no puede reproducir este vídeo.'; };
      video.src = playback;
      replay.panel.hidden = false;
      state.hidden = true;
    } catch { state.textContent = 'Vídeo no disponible en este dispositivo.'; }
  }

  function setTable(sets, exercise) {
    const table = node('table', 'logged-sets');
    const head = table.createTHead().insertRow();
    const details = FormaExercises[exercise];
    const tracking = details?.custom
      ? (details.trackingType || 'weight_reps')
      : sets.every(set => set.km != null && set.seconds != null) ? 'distance_duration'
      : sets.every(set => set.km != null) ? 'weight_distance'
      : sets.every(set => set.seconds != null && set.kg == null) ? 'duration'
      : sets.every(set => set.reps != null && set.kg == null) ? 'bodyweight_reps'
      : null;

    let columns;
    let extract;
    if (tracking === 'distance_duration') {
      columns = ['Serie', 'km', 'Duración'];
      extract = set => [set.number, kg(set.km), FormaWorkout.formatDuration(set.seconds)];
    } else if (tracking === 'weight_distance') {
      columns = ['Serie', 'kg', 'km'];
      extract = set => [set.number, kg(set.kg), kg(set.km)];
    } else if (tracking === 'duration') {
      columns = ['Serie', 'Duración'];
      extract = set => [set.number, FormaWorkout.formatDuration(set.seconds)];
    } else if (tracking === 'weight_duration') {
      columns = ['Serie', 'kg', 'Duración'];
      extract = set => [set.number, kg(set.kg), FormaWorkout.formatDuration(set.seconds)];
    } else if (tracking === 'bodyweight_reps') {
      columns = ['Serie', 'Reps', 'RIR'];
      extract = set => [set.number, set.reps ?? '—', set.rir || '—'];
    } else {
      const measure = sets.every(set => set.seconds) ? 'Seg.' : 'Reps';
      const kgTitle = tracking === 'weighted_bodyweight' ? '+kg' : 'kg';
      columns = ['Serie', kgTitle, measure, 'RIR', '1RM (kg)'];
      extract = set => [set.number, kg(set.kg), set.seconds ?? set.reps ?? '—', set.rir || '—', kg(set.rm)];
    }

    for (const title of columns) head.append(node('th', '', title));
    const body = table.createTBody();
    for (const set of sets) {
      const row = body.insertRow();
      for (const value of extract(set)) row.insertCell().textContent = value;
      if (set.records) row.cells[0].replaceChildren(detailButton(exercise, set, true));
      if (set.analysis) {
        const cell = body.insertRow().insertCell();
        cell.colSpan = columns.length;
        cell.append(detailButton(exercise, set, false));
      }
    }
    return table;
  }

  function mount({ store, exercises, makeStepVisual, buildHevyPlan }) {
    const modal = byId('setDetails');
    modal.querySelector('button').onclick = () => modal.close();
    modal.onclose = () => {
      byId('setContent').querySelector('video')?.pause();
      if (playback) URL.revokeObjectURL(playback);
      playback = null;
      byId('setContent').replaceChildren();
    };
    const feed = byId('workoutFeed');
    const more = byId('moreWorkouts');
    const filter = byId('workoutSearch');
    const find = byId('findWorkouts');
    const dialog = byId('workoutHistory');
    const content = byId('workoutHistoryContent');
    const name = id => exercises[id]?.name || 'Ejercicio anterior';
    let history = [];
    let filtered = [];
    let visible = 0;

    const periods = byId('periodOptions').querySelectorAll('button');
    for (const button of periods) button.onclick = () => {
      for (const other of periods) other.setAttribute('aria-pressed', String(other === button));
      showWeek(history);
    };

    function show(title) {
      byId('workoutHistoryTitle').textContent = title;
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    }
    dialog.querySelector('button').onclick = () => dialog.close();

    function showWorkout(workout, scroll = 0) {
      content.replaceChildren(node('p', 'history-date', fullDate.format(workout.at)), metrics(workout));
      content.append(muscleChart(FormaInsights.distribution([workout])));
      const displayed = new Set();
      workout.items.forEach((item, index) => {
        const section = node('section', 'logged-exercise');
        const title = node('h3');
        const exercise = node('button', 'logged-exercise-link');
        exercise.type = 'button';
        exercise.setAttribute('aria-label', 'Ver historial de ' + name(item.exercise));
        exercise.append(makeStepVisual(item.exercise, index, 'draft-thumb'), name(item.exercise));
        exercise.onclick = () => {
          const position = dialog.scrollTop;
          showExercise(item, () => showWorkout(workout, position));
        };
        title.append(exercise);
        section.append(title);
        const records = marksText(workout.records[item.exercise]);
        if (records && !displayed.has(item.exercise)) {
          section.append(node('p', 'history-records', records));
          displayed.add(item.exercise);
        }
        if (item.notes) section.append(node('p', 'step-preview-notes', item.notes));
        section.append(setTable(item.sets, item.exercise));
        content.append(section);
      });
      show(workout.name);
      dialog.scrollTop = scroll;
    }

    function showExercise(item, back) {
      const marks = marksText(store.getBests()[item.exercise]);
      content.replaceChildren(node('h3', '', 'Mejores marcas'), node('p', 'history-records', marks || 'Aún no hay marcas guardadas.'));
      if (back) {
        const button = node('button', 'history-back', 'Volver al entrenamiento');
        button.type = 'button';
        button.onclick = back;
        content.prepend(button);
      }
      if (item.plan) content.append(buildHevyPlan(item.plan));
      content.append(node('h3', '', 'Series anteriores'));
      let matches = 0;
      for (const workout of history) {
        const slots = workout.items.filter(entry => entry.exercise === item.exercise);
        if (!slots.length) continue;
        matches++;
        const label = fullDate.format(workout.at) + ' · ' + workout.name;
        content.append(node('p', 'history-date', label));
        for (const slot of slots) content.append(setTable(slot.sets, slot.exercise));
      }
      if (!matches) content.append(node('p', '', 'Tu historial aparecerá cuando finalices el entrenamiento.'));
      show(name(item.exercise));
    }

    function entry(workout) {
      const button = node('button', 'workout-block history-entry');
      button.type = 'button';
      const top = node('span', 'history-entry-top');
      const heading = node('span');
      heading.append(node('small', 'history-date', fullDate.format(workout.at)), node('b', '', workout.name));
      const arrow = node('span', 'history-arrow');
      arrow.innerHTML = '<svg aria-hidden="true"><use href="#chevron"/></svg>';
      top.append(heading, arrow);
      button.append(top, metrics(workout));
      const preview = node('span', 'history-preview');
      const items = workout.items.slice(0, 3);
      for (const item of items) {
        const row = node('span');
        const thumb = makeStepVisual(item.exercise, 0, 'history-thumb').firstElementChild;
        row.append(thumb, node('b', '', name(item.exercise)), node('small', '', series(item.sets.length)));
        preview.append(row);
      }
      const extra = workout.items.length - items.length;
      if (extra) preview.append(node('small', 'history-extra', '+ ' + extra + (extra === 1 ? ' ejercicio' : ' ejercicios')));
      button.append(preview);
      button.onclick = () => showWorkout(workout);
      return button;
    }

    function showMore(limit = 10) {
      for (const workout of filtered.slice(visible, visible + limit)) {
        feed.append(entry(workout));
        visible++;
      }
      more.hidden = visible >= filtered.length;
    }
    more.onclick = () => showMore();

    function filterWorkouts() {
      const query = normalize(filter.value);
      filtered = query ? history.filter(workout => normalize(workout.name).includes(query) ||
        workout.items.some(item => normalize(name(item.exercise)).includes(query))) : history;
      byId('workoutTotal').textContent = filtered.length;
      byId('noMatchingWorkouts').hidden = !query || filtered.length > 0;
      visible = 0;
      feed.replaceChildren();
      showMore();
    }

    filter.oninput = filterWorkouts;
    find.onclick = () => {
      filter.hidden = !filter.hidden;
      find.setAttribute('aria-expanded', String(!filter.hidden));
      find.setAttribute('aria-label', filter.hidden ? 'Buscar en el historial' : 'Cerrar búsqueda');
      find.querySelector('use').setAttribute('href', filter.hidden ? '#search' : '#close');
      if (filter.hidden) {
        filter.value = '';
        filterWorkouts();
      } else filter.focus();
    };

    function refresh() {
      history = store.getHistory();
      showWeek(history);
      byId('workoutEmpty').hidden = !!history.length;
      find.hidden = !history.length;
      if (!filter.hidden) find.click();
      else filterWorkouts();
    }
    refresh();
    return { refresh, showExercise, refreshWeek: () => showWeek(history) };
  }

  return { mount, marksText, kg, series, showSet };
})();
