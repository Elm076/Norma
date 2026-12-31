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

  function setTable(sets, exercise, rowsBySet) {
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
      rowsBySet?.set(set, row);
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

  function mount({ store, exercises, makeStepVisual, buildSetPlan, onWorkoutUpdated }) {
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
    const editBtn = byId('editWorkoutBtn');
    const closeBtn = byId('closeWorkoutHistory');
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
    closeBtn.onclick = () => dialog.close();
    dialog.onclose = () => {
      editBtn.hidden = true;
      editBtn.onclick = null;
    };

    function askConfirm(title, text, action, onAccept, danger = false) {
      const confirmDialog = byId('workoutConfirm');
      byId('workoutConfirmTitle').textContent = title;
      byId('workoutConfirmText').textContent = text;
      const commentWrap = byId('workoutCommentWrap');
      if (commentWrap) commentWrap.hidden = true;
      const accept = byId('workoutAccept');
      accept.textContent = action;
      accept.className = danger ? 'workout-red' : 'workout-blue';
      accept.onclick = () => {
        confirmDialog.close();
        onAccept();
      };
      confirmDialog.showModal();
    }

    async function executeDeleteWorkout(workout, onError) {
      dialog.inert = true;
      const result = await store.commit(store.deleteWorkout(workout.id));
      dialog.inert = false;
      if (!result.ok) {
        onError?.(result.error);
        return;
      }
      if (result.removedVideos?.length && globalThis.FormaWorkoutMedia?.remove) {
        await Promise.allSettled(result.removedVideos.map(key => FormaWorkoutMedia.remove(key)));
      }
      dialog.close();
      refresh();
      onWorkoutUpdated?.();
      const status = byId('workoutResult');
      if (status) {
        status.textContent = 'Entrenamiento eliminado del historial.';
        status.hidden = false;
      }
    }

    function requestDeleteWorkout(workout, onError) {
      if (!workout?.id) return;
      askConfirm(
        '¿Eliminar entrenamiento?',
        workout.name + ' · ' + fullDate.format(workout.at) + ' (' + series(workout.count) + '). Se quitará de tu historial y se actualizarán tus estadísticas y marcas.',
        'Continuar',
        () => {
          askConfirm(
            '¿Confirmas que quieres eliminarlo?',
            'Esta acción eliminará «' + workout.name + '» de forma permanente junto con sus vídeos asociados y no se puede deshacer.',
            'Sí, eliminar',
            () => executeDeleteWorkout(workout, onError),
            true
          );
        },
        true
      );
    }

    function deleteWorkoutButton(workout, onError) {
      const box = node('div', 'history-danger-zone');
      const btn = node('button', 'history-delete-workout');
      btn.type = 'button';
      btn.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>Eliminar entrenamiento';
      btn.onclick = () => requestDeleteWorkout(workout, onError);
      box.append(btn);
      return box;
    }

    function editWorkout(workout) {
      editBtn.hidden = true;
      editBtn.onclick = null;

      const resolveTracking = item => {
        const details = exercises[item.exercise];
        if (details?.custom) return details.trackingType || 'weight_reps';
        if (item.sets.length && item.sets.every(set => set.km != null && set.seconds != null)) return 'distance_duration';
        if (item.sets.length && item.sets.every(set => set.km != null)) return 'weight_distance';
        if (item.sets.length && item.sets.every(set => set.seconds != null && set.kg == null)) return 'duration';
        if (item.sets.length && item.sets.every(set => set.seconds != null)) return 'weight_duration';
        if (item.sets.length && item.sets.every(set => set.reps != null && set.kg == null)) return 'bodyweight_reps';
        return 'weight_reps';
      };

      const hasDuration = Number.isFinite(workout.durationMs);
      const totalSeconds = hasDuration ? Math.max(0, Math.floor(workout.durationMs / 1000)) : null;
      const draft = {
        hours: hasDuration ? String(Math.floor(totalSeconds / 3600)) : '',
        minutes: hasDuration ? String(Math.floor((totalSeconds % 3600) / 60)) : '',
        seconds: hasDuration ? String(totalSeconds % 60) : '',
        comment: workout.comment || '',
        items: workout.items.map(item => {
          const trackingType = resolveTracking(item);
          return {
            slot: item.slot,
            exercise: item.exercise,
            notes: item.notes || '',
            trackingType,
            sets: item.sets.map(set => ({
              ...(set.kg != null || ['weight_reps', 'weighted_bodyweight', 'weight_duration', 'weight_distance'].includes(trackingType)
                ? { kg: set.kg == null ? '' : String(set.kg).replace('.', ',') } : {}),
              ...(set.reps != null || ['weight_reps', 'bodyweight_reps', 'weighted_bodyweight'].includes(trackingType)
                ? { reps: set.reps == null ? '' : String(set.reps) } : {}),
              ...(set.seconds != null || ['duration', 'weight_duration', 'distance_duration'].includes(trackingType)
                ? { seconds: set.seconds == null ? '' : (set.seconds >= 60 ? FormaWorkout.clock(set.seconds * 1000) : String(set.seconds)) } : {}),
              ...(set.km != null || ['distance_duration', 'weight_distance'].includes(trackingType)
                ? { km: set.km == null ? '' : String(set.km).replace('.', ',') } : {}),
              rir: set.rir == null ? '' : String(set.rir),
              goal: set.goal,
              analysis: set.analysis,
            })),
          };
        }),
      };

      const form = node('div', 'history-edit-form');
      form.append(node('p', 'history-date', 'Editando · ' + fullDate.format(workout.at)));

      // Duración del entrenamiento
      const durationSection = node('section', 'history-edit-section');
      durationSection.append(node('h3', '', 'Duración del entrenamiento'));
      const durationGrid = node('div', 'history-duration-grid');
      const durationFields = [
        ['hours', 'Horas', '0'],
        ['minutes', 'Minutos', '00'],
        ['seconds', 'Segundos', '00'],
      ];
      for (const [key, labelText, placeholder] of durationFields) {
        const label = node('label', 'history-duration-field');
        label.append(node('span', '', labelText));
        const input = document.createElement('input');
        input.type = 'text';
        input.name = key;
        input.className = 'set-input';
        input.inputMode = 'numeric';
        input.maxLength = 2;
        input.autocomplete = 'off';
        input.placeholder = placeholder;
        input.value = draft[key];
        input.setAttribute('aria-label', labelText + ' de duración');
        input.oninput = () => {
          input.removeAttribute('aria-invalid');
          draft[key] = input.value;
          showError('');
        };
        input.onfocus = () => input.select();
        label.append(input);
        durationGrid.append(label);
      }
      durationSection.append(durationGrid, node('small', 'history-edit-hint', 'Deja los tres campos vacíos si prefieres no registrar duración.'));
      form.append(durationSection);

      // Comentario del entrenamiento
      const commentSection = node('section', 'history-edit-section');
      const commentLabel = node('label', 'workout-comment-field');
      commentLabel.append(node('span', '', 'Comentario del entrenamiento'));
      const commentInput = document.createElement('textarea');
      commentInput.className = 'history-edit-comment';
      commentInput.maxLength = 4000;
      commentInput.rows = 3;
      commentInput.placeholder = 'Sensaciones, energía, molestias o notas de la sesión…';
      commentInput.value = draft.comment;
      commentInput.oninput = () => {
        draft.comment = commentInput.value;
        showError('');
      };
      commentLabel.append(commentInput);
      commentSection.append(commentLabel);
      form.append(commentSection);

      // Aviso de deshacer borrado temporal antes de guardar
      const undoBar = node('div', 'history-edit-undo');
      undoBar.hidden = true;
      const undoText = node('span');
      const undoBtn = node('button', '', 'Deshacer');
      undoBtn.type = 'button';
      undoBar.append(undoText, undoBtn);
      form.append(undoBar);

      function showUndo(text, restore) {
        undoBar.hidden = !text;
        undoText.textContent = text;
        undoBtn.onclick = restore ? () => {
          undoBar.hidden = true;
          restore();
        } : null;
      }

      const exercisesBox = node('div', 'history-edit-exercises');
      form.append(exercisesBox);

      const errorEl = node('p', 'history-edit-error');
      errorEl.id = 'workoutEditError';
      errorEl.setAttribute('role', 'alert');
      errorEl.hidden = true;
      form.append(errorEl);

      function showError(message = '') {
        errorEl.hidden = !message;
        errorEl.textContent = message;
      }

      form.append(deleteWorkoutButton(workout, showError));

      function renderExercises() {
        exercisesBox.replaceChildren();
        if (!draft.items.length) {
          exercisesBox.append(node('p', 'history-edit-empty', 'No quedan ejercicios. Deshaz el cambio o cancela para conservar el entrenamiento original.'));
          return;
        }
        draft.items.forEach((item, exIndex) => {
          const card = node('section', 'history-edit-exercise');
          const head = node('div', 'history-edit-exercise-head');
          const exName = name(item.exercise);
          const titleWrap = node('div', 'history-edit-exercise-title');
          titleWrap.append(makeStepVisual(item.exercise, exIndex, 'draft-thumb'), node('b', '', exName));

          const delEx = node('button', 'icon-btn danger history-delete-exercise');
          delEx.type = 'button';
          delEx.setAttribute('aria-label', 'Eliminar ' + exName);
          delEx.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>';
          delEx.onclick = () => {
            const removed = draft.items.splice(exIndex, 1)[0];
            showError('');
            showUndo('Ejercicio eliminado', () => {
              draft.items.splice(exIndex, 0, removed);
              renderExercises();
            });
            renderExercises();
          };
          head.append(titleWrap, delEx);
          card.append(head);

          const table = node('div', 'history-edit-sets');
          const type = item.trackingType || 'weight_reps';
          const editCols = type === 'duration' ? ['seconds']
            : type === 'bodyweight_reps' ? ['reps', 'rir']
            : type === 'weight_duration' ? ['kg', 'seconds']
            : type === 'distance_duration' ? ['km', 'seconds']
            : type === 'weight_distance' ? ['kg', 'km']
            : ['kg', 'reps', 'rir'];
          const totalCols = editCols.length + 2;
          const colLabels = {
            kg: type === 'weighted_bodyweight' ? '+kg' : 'kg',
            reps: 'Reps',
            seconds: 'Tiempo',
            km: 'km',
            rir: 'RIR',
          };
          const rowHead = node('div', 'history-edit-row history-edit-row-head');
          rowHead.dataset.cols = String(totalCols);
          rowHead.setAttribute('aria-hidden', 'true');
          for (const col of ['Serie', ...editCols.map(c => colLabels[c]), '']) rowHead.append(node('span', '', col));
          table.append(rowHead);

          item.sets.forEach((set, setIndex) => {
            const row = node('div', 'history-edit-row');
            row.dataset.cols = String(totalCols);
            row.dataset.item = String(exIndex);
            row.dataset.set = String(setIndex);
            row.append(node('span', 'history-edit-num', String(setIndex + 1)));

            const makeField = field => {
              if (field === 'rir') {
                const rirSelect = document.createElement('select');
                rirSelect.name = 'rir';
                rirSelect.className = 'set-select';
                rirSelect.setAttribute('aria-label', 'RIR · serie ' + (setIndex + 1) + ' de ' + exName);
                rirSelect.add(new Option('–', ''));
                for (const option of FormaRoutines.rirOptions) {
                  rirSelect.add(new Option(option.label, option.value));
                }
                rirSelect.value = set.rir ?? '';
                rirSelect.onchange = () => {
                  rirSelect.removeAttribute('aria-invalid');
                  set.rir = rirSelect.value;
                  showError('');
                };
                return rirSelect;
              }
              const input = document.createElement('input');
              input.type = 'text';
              input.name = field;
              input.className = 'set-input';
              input.autocomplete = 'off';
              if (field === 'kg') {
                input.inputMode = 'decimal';
                input.maxLength = 6;
                input.placeholder = '0';
                input.setAttribute('aria-label', (type === 'weighted_bodyweight' ? 'Peso añadido en kg' : 'Peso en kg') + ' · serie ' + (setIndex + 1) + ' de ' + exName);
              } else if (field === 'km') {
                input.inputMode = 'decimal';
                input.maxLength = 6;
                input.placeholder = '0,0';
                input.setAttribute('aria-label', 'Kilómetros · serie ' + (setIndex + 1) + ' de ' + exName);
              } else if (field === 'seconds') {
                input.inputMode = 'text';
                input.maxLength = 8;
                input.placeholder = '00:45';
                input.setAttribute('aria-label', 'Duración · serie ' + (setIndex + 1) + ' de ' + exName);
              } else {
                input.inputMode = 'numeric';
                input.maxLength = 3;
                input.placeholder = '–';
                input.setAttribute('aria-label', 'Repeticiones · serie ' + (setIndex + 1) + ' de ' + exName);
              }
              input.value = set[field] ?? '';
              input.oninput = () => {
                input.removeAttribute('aria-invalid');
                set[field] = input.value;
                showError('');
              };
              input.onfocus = () => input.select();
              return input;
            };

            const delSet = node('button', 'icon-btn danger history-delete-set');
            delSet.type = 'button';
            delSet.setAttribute('aria-label', 'Eliminar serie ' + (setIndex + 1) + ' de ' + exName);
            delSet.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>';
            delSet.onclick = () => {
              const removedSet = item.sets.splice(setIndex, 1)[0];
              const removedExercise = !item.sets.length ? draft.items.splice(exIndex, 1)[0] : null;
              showError('');
              showUndo(removedExercise ? 'Ejercicio eliminado al quitar su última serie' : 'Serie eliminada', () => {
                if (removedExercise) {
                  removedExercise.sets.splice(setIndex, 0, removedSet);
                  draft.items.splice(exIndex, 0, removedExercise);
                } else {
                  item.sets.splice(setIndex, 0, removedSet);
                }
                renderExercises();
              });
              renderExercises();
            };

            row.append(...editCols.map(makeField), delSet);
            table.append(row);
          });

          card.append(table);
          exercisesBox.append(card);
        });
      }

      renderExercises();

      const actions = node('div', 'workout-actions history-edit-actions');
      const cancelBtn = node('button', 'workout-light', 'Cancelar');
      cancelBtn.type = 'button';
      cancelBtn.onclick = () => showWorkout(workout);

      const saveBtn = node('button', 'workout-blue', 'Guardar cambios');
      saveBtn.type = 'button';
      saveBtn.onclick = async () => {
        showError('');
        const hRaw = draft.hours.trim();
        const mRaw = draft.minutes.trim();
        const sRaw = draft.seconds.trim();
        let durationMs = null;
        if (hRaw || mRaw || sRaw) {
          const parsePart = (text, max) => {
            if (!text) return 0;
            if (!/^\d{1,2}$/.test(text)) return NaN;
            const value = Number(text);
            return value <= max ? value : NaN;
          };
          const h = parsePart(hRaw, 99);
          const m = parsePart(mRaw, 59);
          const s = parsePart(sRaw, 59);
          if (Number.isNaN(h) || Number.isNaN(m) || Number.isNaN(s)) {
            const badKey = Number.isNaN(h) ? 'hours' : Number.isNaN(m) ? 'minutes' : 'seconds';
            showError('Revisa la duración: usa horas (0–99), minutos (0–59) y segundos (0–59).');
            const badInput = durationGrid.querySelector('[name="' + badKey + '"]');
            badInput?.setAttribute('aria-invalid', 'true');
            badInput?.focus();
            return;
          }
          durationMs = (h * 3600 + m * 60 + s) * 1000;
        }

        dialog.inert = true;
        const result = await store.commit(store.updateWorkout(workout.id, {
          durationMs,
          comment: draft.comment,
          items: draft.items,
        }));
        dialog.inert = false;

        if (!result.ok) {
          showError(result.error);
          if (result.itemIndex != null && result.setIndex != null && result.field) {
            const invalid = exercisesBox.querySelector(
              '.history-edit-row[data-item="' + result.itemIndex + '"][data-set="' + result.setIndex + '"] [name="' + result.field + '"]'
            );
            invalid?.setAttribute('aria-invalid', 'true');
            invalid?.focus();
          }
          return;
        }

        if (result.removedVideos?.length && globalThis.FormaWorkoutMedia?.remove) {
          await Promise.allSettled(result.removedVideos.map(key => FormaWorkoutMedia.remove(key)));
        }
        refresh();
        onWorkoutUpdated?.();
        const updated = history.find(entry => entry.id === workout.id);
        if (updated) showWorkout(updated);
        else dialog.close();
      };

      actions.append(cancelBtn, saveBtn);
      form.append(actions);

      content.replaceChildren(form);
      show(workout.name);
    }

    function showWorkout(workout, scroll = 0) {
      editBtn.hidden = !workout.id;
      editBtn.onclick = workout.id ? () => editWorkout(workout) : null;
      content.replaceChildren(node('p', 'history-date', fullDate.format(workout.at)), metrics(workout));
      if (workout.comment) {
        const commentBox = node('section', 'history-workout-comment');
        commentBox.append(node('h3', '', 'Comentario del entrenamiento'), node('p', '', workout.comment));
        content.append(commentBox);
      }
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
      if (workout.id) {
        const detailError = node('p', 'history-edit-error');
        detailError.setAttribute('role', 'alert');
        detailError.hidden = true;
        const showDetailError = msg => {
          detailError.hidden = !msg;
          detailError.textContent = msg;
        };
        content.append(detailError, deleteWorkoutButton(workout, showDetailError));
      }
      show(workout.name);
      dialog.scrollTop = scroll;
    }

    function showExercise(item, back) {
      editBtn.hidden = true;
      editBtn.onclick = null;
      const marks = marksText(store.getBests()[item.exercise]);
      content.replaceChildren(node('h3', '', 'Mejores marcas'), node('p', 'history-records', marks || 'Aún no hay marcas guardadas.'));
      if (back) {
        const button = node('button', 'history-back', 'Volver al entrenamiento');
        button.type = 'button';
        button.onclick = back;
        content.prepend(button);
      }
      if (item.plan) content.append(buildSetPlan(item.plan));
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
      const card = node('article', 'workout-block history-entry');
      const top = node('button', 'history-entry-top');
      top.type = 'button';
      top.onclick = () => showWorkout(workout);
      const heading = node('span');
      heading.append(node('small', 'history-date', fullDate.format(workout.at)), node('b', '', workout.name));
      const arrow = node('span', 'history-arrow');
      arrow.innerHTML = '<svg aria-hidden="true"><use href="#chevron"/></svg>';
      top.append(heading, arrow);
      card.append(top, metrics(workout));
      if (workout.comment) {
        card.append(node('span', 'history-comment-snippet', workout.comment));
      }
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
      card.append(preview);
      return card;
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
        normalize(workout.comment || '').includes(query) ||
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

  return { mount, marksText, kg, series, showSet, setTable };
})();
