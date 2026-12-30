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
  const labels = { rm: '1RM', kg: 'Peso máximo', volume: 'Volumen de serie' };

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
      .map(([key, label]) => label + ' ' + kg(marks[key]) + ' kg').join(' · ');
  }

  function showWeek(workouts) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const first = new Date(today);
    first.setDate(today.getDate() - 6);
    const recent = workouts.filter(row => row.at >= first && row.at <= Date.now());
    const days = byId('weekDays');
    days.replaceChildren();
    byId('weekRange').textContent = shortDate.format(first) + ' – ' + shortDate.format(today);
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

  function setTable(sets) {
    const table = node('table', 'logged-sets');
    const head = table.createTHead().insertRow();
    const measure = sets.every(set => set.seconds) ? 'Seg.' : 'Reps';
    for (const title of ['Serie', 'kg', measure, 'RIR', '1RM (kg)']) head.append(node('th', '', title));
    const body = table.createTBody();
    for (const set of sets) {
      const row = body.insertRow();
      const values = [set.number, kg(set.kg), set.seconds ?? set.reps ?? '—', set.rir || '—', kg(set.rm)];
      for (const value of values) row.insertCell().textContent = value;
    }
    return table;
  }

  function mount({ store, exercises, makeStepVisual, buildHevyPlan }) {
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

    function show(title) {
      byId('workoutHistoryTitle').textContent = title;
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
    }
    dialog.querySelector('button').onclick = () => dialog.close();

    function showWorkout(workout, scroll = 0) {
      content.replaceChildren(node('p', 'history-date', fullDate.format(workout.at)), metrics(workout));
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
        section.append(setTable(item.sets));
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
        for (const slot of slots) content.append(setTable(slot.sets));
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

  return { mount, marksText, kg, series };
})();
