globalThis.FormaWorkoutView = (() => {
  const byId = id => document.getElementById(id);
  const W = FormaWorkout;
  const { kg, series, marksText } = FormaWorkoutHistory;
  const instantiate = id => byId(id).content.firstElementChild.cloneNode(true);

  // El reloj de audio puede seguir funcionando mientras el sistema aplaza los timers de la vista.
  // Se programa el tono al marcar la serie y se cancela al pausar, desmarcar o cambiar el descanso.
  function restSound() {
    let context, scheduled;

    function unlock() {
      try {
        context ??= new AudioContext();
        if (context.state !== 'running') context.resume().catch(() => {});
      } catch { /* La cuenta atrás visual sigue disponible sin audio. */ }
    }

    function sync(session) {
      const rest = session?.pausedAt == null && session?.rest;
      const end = rest && session.startedAt + session.pausedMs + rest.start + rest.duration;
      if (scheduled && rest && scheduled.end === end && scheduled.id === rest.rowId) return;
      if (scheduled) {
        scheduled.tone.stop();
        scheduled.volume.disconnect();
        scheduled = null;
      }
      if (!rest || !context || end < Date.now() - 1000) return;
      const t = context.currentTime + Math.max(0, end - Date.now()) / 1000;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = 880;
      volume.gain.setValueAtTime(0, t);
      for (const offset of [0, 0.22]) {
        volume.gain.linearRampToValueAtTime(0.35, t + offset + 0.012);
        volume.gain.setValueAtTime(0.35, t + offset + 0.12);
        volume.gain.linearRampToValueAtTime(0, t + offset + 0.17);
        volume.gain.setValueAtTime(0, t + offset + 0.22);
      }
      tone.connect(volume).connect(context.destination);
      tone.start(t);
      tone.stop(t + 0.46);
      scheduled = { tone, volume, end, id: rest.rowId };
    }

    return { unlock, sync, release() { scheduled = null; } };
  }

  function enableSwipe(strip, remove) {
    const row = strip.querySelector('.set-row');
    let drag;
    strip.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || strip.closest('fieldset').disabled) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, swiping: false };
    });
    strip.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      const dx = drag.x - event.clientX;
      const dy = Math.abs(drag.y - event.clientY);
      if (!drag.swiping) {
        if ((dy > 8 && dy >= dx) || dx < -8) { drag = null; return; }
        if (dx < 9 || dx < dy * 1.4) return;
        drag.swiping = true;
        strip.setPointerCapture(event.pointerId);
        strip.classList.add('swiping');
      }
      row.style.transform = 'translateX(-' + Math.max(0, dx) + 'px)';
    });
    function end(event) {
      if (drag?.id !== event.pointerId) return;
      // Al capturar el gesto, el elemento hijo pierde su captura táctil implícita.
      if (event.type === 'lostpointercapture' && event.target !== strip) return;
      if (drag.swiping) {
        const distance = drag.x - event.clientX;
        strip.classList.remove('swiping');
        row.style.transform = '';
        if (event.type === 'pointerup' && distance >= Math.min(100, strip.clientWidth * 0.27)) remove();
      }
      drag = null;
    }
    strip.addEventListener('pointerup', end);
    strip.addEventListener('pointercancel', end);
    strip.addEventListener('lostpointercapture', end);
  }

  function mount({ store, exercises, picker, makeStepVisual, fitNote, journal, onAnalyze, onResume, onEnd }) {
    const view = byId('workoutView');
    const list = byId('workoutExercises');
    const dock = byId('workoutDock');
    const pause = byId('pauseWorkout');
    const restPanel = byId('restPanel');
    const restBar = byId('restProgress');
    const notice = byId('workoutNotice');
    const undo = notice.querySelector('button');
    const confirm = byId('workoutConfirm');
    const audio = restSound();
    let session, bests, ticker, messageTimeout, ending = false;

    // Algunos teclados reducen la ventana completa y otros solo su parte visible.
    const bar = view.querySelector('.workout-bar');
    let frame;
    function fitViewport() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!view.getClientRects().length) return;
        const viewport = window.visualViewport;
        const offset = viewport?.scale === 1 ? viewport.offsetTop : 0;
        const keyboard = viewport?.scale === 1 ? Math.max(0, innerHeight - viewport.height - offset) : 0;
        view.style.setProperty('--keyboard-height', keyboard + 'px');
        view.style.setProperty('--viewport-top', offset + 'px');
        const focus = document.activeElement;
        if (!list.contains(focus) || !focus.matches('input, textarea, select')) return;
        const rect = focus.getBoundingClientRect();
        const top = bar.getBoundingClientRect().bottom + 10;
        const bottom = dock.getBoundingClientRect().top - 10;
        if (rect.height > bottom - top) return;
        if (rect.bottom > bottom) window.scrollBy(0, Math.ceil(rect.bottom - bottom));
        else if (rect.top < top) window.scrollBy(0, Math.floor(rect.top - top));
      });
    }
    list.addEventListener('focusin', fitViewport);
    window.visualViewport?.addEventListener('resize', fitViewport);
    window.visualViewport?.addEventListener('scroll', fitViewport);
    new ResizeObserver(() => {
      view.style.setProperty('--dock-height', dock.offsetHeight + 'px');
      fitViewport();
    }).observe(dock);

    function message(text, restore) {
      clearTimeout(messageTimeout);
      notice.hidden = !text;
      notice.querySelector('span').textContent = text;
      undo.hidden = !restore;
      undo.onclick = restore ? () => {
        restore();
        message('');
        save();
        render();
      } : null;
      if (text) messageTimeout = setTimeout(() => { notice.hidden = true; }, 6000);
    }

    function save() {
      audio.sync(session);
      const current = session;
      const failed = () => {
        if (session === current) message('No se pudo guardar el progreso. Comprueba el espacio disponible.');
      };
      if (!store.persistSession(session, failed)) {
        failed();
        return false;
      }
      return true;
    }

    function ask(title, text, action, callback, danger = false) {
      byId('workoutConfirmTitle').textContent = title;
      byId('workoutConfirmText').textContent = text;
      const accept = byId('workoutAccept');
      accept.textContent = action;
      accept.className = danger ? 'workout-red' : 'workout-blue';
      accept.onclick = () => {
        confirm.close();
        callback();
      };
      confirm.showModal();
    }
    byId('workoutCancel').onclick = () => confirm.close();
    byId('workoutHelpButton').onclick = () => byId('workoutHelp').showModal();
    byId('workoutHelp').querySelector('button').onclick = () => byId('workoutHelp').close();

    function tick() {
      if (!session || ending) return;
      const now = Date.now();
      const time = W.clock(W.elapsed(session, now));
      if (time !== byId('workoutClock').textContent) {
        byId('workoutClock').textContent = byId('workoutElapsed').textContent = time;
      }
      if (W.expireRest(session, now)) {
        audio.release();
        save();
        message('Descanso terminado');
      }
      restPanel.hidden = !session.rest;
      if (!session.rest) return;
      const left = W.remaining(session, now);
      const ratio = Math.min(1, left / session.rest.duration);
      const countdown = W.clock(left, true);
      if (byId('restRemaining').textContent !== countdown) byId('restRemaining').textContent = countdown;
      restBar.firstElementChild.style.transform = 'scaleX(' + ratio + ')';
      restBar.setAttribute('aria-valuenow', String(Math.ceil(ratio * 100)));
    }

    function updateTicker() {
      clearInterval(ticker);
      audio.sync(session);
      tick();
      if (session && session.pausedAt == null) ticker = setInterval(tick, 100);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    document.addEventListener('pointerdown', () => {
      if (session?.rest && session.pausedAt == null) {
        audio.unlock();
        audio.sync(session);
      }
    });

    function reload() {
      session = store.getSession();
      bests = store.getBests();
      updateTicker();
    }

    function begin(routine) {
      if (session && session.routineId !== routine.id) {
        ask('Hay un entrenamiento en curso', 'Finaliza o descarta «' + session.name + '» antes de empezar otra rutina.',
          'Volver al entrenamiento', () => onResume(session.routineId));
        return false;
      }
      if (session?.rest) audio.unlock();
      if (!session) {
        session = W.start(routine, store);
        if (!save()) {
          session = null;
          const status = byId('hevyImportStatus');
          status.textContent = 'No se pudo iniciar el entrenamiento. Comprueba el almacenamiento.';
          status.hidden = false;
          return false;
        }
        bests = store.getBests();
        byId('workoutRecords').open = false;
        message('');
      }
      updateTicker();
      return true;
    }

    async function end(discard) {
      if (ending || !session) return;
      ending = true;
      view.inert = true;
      audio.sync(null);
      const result = await store.commit(discard ? store.discardSession(session) : store.finishSession(session));
      ending = false;
      view.inert = false;
      if (!result.ok) {
        updateTicker();
        return message(result.error);
      }
      session = null;
      updateTicker();
      message('');
      restPanel.hidden = true;
      onEnd(result.workout);
    }

    byId('discardWorkout').onclick = () => {
      ask('¿Descartar entrenamiento?', 'Se perderán las series de esta sesión. La rutina y el historial se conservarán.',
        'Descartar', () => end(true), true);
    };
    byId('finishWorkout').onclick = () => {
      const { count, total } = W.summarize(session, bests);
      if (count && count < total) {
        ask('¿Finalizar entrenamiento?', 'Has completado ' + count + ' de ' + total +
          ' series. Solo se guardarán las series marcadas.', 'Guardar y finalizar', () => end(false));
      } else end(false);
    };

    function showPause() {
      const paused = session.pausedAt != null;
      view.classList.toggle('paused', paused);
      list.disabled = byId('addWorkoutExercise').disabled = paused;
      byId('restLess').disabled = byId('restMore').disabled = paused;
      byId('restLabel').textContent = paused ? 'Descanso en pausa' : 'Descanso';
      byId('workoutState').textContent = paused ? 'Entrenamiento en pausa' : 'Entrenamiento en curso';
      pause.setAttribute('aria-label', paused ? 'Reanudar entrenamiento' : 'Pausar entrenamiento');
      pause.querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
    }
    pause.onclick = () => {
      if (session.rest) audio.unlock();
      W.togglePause(session);
      showPause();
      save();
      updateTicker();
    };

    function adjustCurrent(delta) {
      audio.unlock();
      W.adjustRest(session, delta);
      save();
      tick();
    }
    byId('restLess').onclick = () => adjustCurrent(-15);
    byId('restMore').onclick = () => adjustCurrent(15);

    function stats() {
      const summary = W.summarize(session, bests);
      byId('workoutCount').textContent = summary.count + '/' + series(summary.total);
      byId('workoutCompleted').textContent = summary.count;
      byId('workoutVolume').textContent = kg(summary.volume);
      const records = byId('workoutRecords');
      records.hidden = !summary.recordCount;
      records.querySelector('summary span').textContent = summary.recordCount +
        (summary.recordCount === 1 ? ' récord personal' : ' récords personales');
      const recordList = byId('workoutRecordList');
      recordList.replaceChildren();
      for (const [id, marks] of Object.entries(summary.records)) {
        const row = document.createElement('p');
        const title = document.createElement('b');
        title.textContent = exercises[id].name;
        row.append(title, marksText(marks));
        recordList.append(row);
      }
      tick();
    }

    function remove(item, row = null) {
      const restore = W.remove(session, item, row);
      message(row ? 'Serie eliminada' : 'Ejercicio eliminado', restore);
      save();
      render();
    }

    function buildRow(item, data, index) {
      const wrap = instantiate('workoutSet');
      const strip = wrap.querySelector('.set-row');
      const number = wrap.querySelector('.set-index');
      const done = wrap.querySelector('.set-done');
      const name = 'serie ' + (index + 1) + ' de ' + exercises[item.exercise].name;
      const previous = store.getPreviousSet(session.routineId, item.slot, index);
      const prev = wrap.querySelector('.set-prev');
      prev.textContent = previous?.seconds ? previous.seconds + ' s' : previous && (previous.kg != null || previous.reps != null)
        ? kg(previous.kg) + ' × ' + (previous.reps ?? '–') : '–';
      prev.setAttribute('aria-label', 'Anterior · ' + prev.textContent);
      number.textContent = index + 1;
      number.setAttribute('aria-label', 'Eliminar ' + name);
      number.onclick = () => ask('¿Eliminar serie?', 'Se quitará la ' + name + ' de esta sesión.',
        'Eliminar', () => remove(item, data), true);
      enableSwipe(wrap, () => remove(item, data));

      const rir = wrap.querySelector('[name="rir"]');
      for (const option of FormaRoutines.rirOptions) {
        const choice = new Option(option.value, option.value);
        choice.title = option.label;
        rir.add(choice);
      }
      if (rir.showPicker) {
        rir.onmousedown = event => {
          if (event.button === 0) event.preventDefault();
        };
        rir.onclick = event => {
          if (event.detail && !rir.disabled) rir.showPicker();
        };
      }
      const fields = wrap.querySelectorAll('input, select');
      const labels = { kg: 'Peso en kg', reps: 'Repeticiones', seconds: 'Duración en segundos', rir: 'RIR' };
      const reps = wrap.querySelector('[name="reps"]');
      const target = item.plan?.sets[index]?.rep_range;
      if (target) reps.placeholder = target.start + '–' + target.end;
      if (item.timed) {
        reps.name = 'seconds';
        reps.maxLength = 5;
      }
      for (const field of fields) {
        field.setAttribute('aria-label', labels[field.name] + ' · ' + name);
        field.value = data[field.name];
        field.oninput = () => {
          field.removeAttribute('aria-invalid');
          data[field.name] = field.value;
          save();
        };
        if (field.tagName === 'INPUT') field.onfocus = () => field.select();
      }

      function reflect() {
        strip.classList.toggle('completed', data.done);
        done.setAttribute('aria-pressed', String(data.done));
        done.setAttribute('aria-label', (data.done ? 'Desmarcar ' : 'Completar ') + name);
        for (const field of fields) field.disabled = data.done || (item.timed && field === rir);
      }
      done.onclick = () => {
        const result = W.toggleSet(session, item, data);
        if (result.error) {
          message(result.error);
          const invalid = wrap.querySelector('[name="' + result.field + '"]');
          invalid?.setAttribute('aria-invalid', 'true');
          invalid?.focus();
          return;
        }
        if (session.rest) audio.unlock();
        message('');
        reflect();
        save();
        stats();
      };
      reflect();
      return wrap;
    }

    function buildExercise(item, index) {
      const card = instantiate('workoutExercise');
      const details = exercises[item.exercise];
      card.querySelector('.workout-exercise-head').prepend(makeStepVisual(item.exercise, index, 'draft-thumb'));
      card.querySelector('h2').textContent = details.name;
      card.querySelector('small').textContent = details.goals?.[item.goal] || details.group;
      const analyze = card.querySelector('.routine-step-go');
      analyze.setAttribute('aria-label', 'Analizar ' + details.name);
      analyze.onclick = () => {
        const candidate = item.rows.find(row => !row.done) ?? item.rows.at(-1);
        const load = Number(candidate?.kg?.replace(',', '.'));
        onAnalyze({ ...item, kg: Number.isFinite(load) && load >= 0 && load <= 999 ? load : item.kg }, index);
      };
      const notes = card.querySelector('textarea');
      notes.value = item.notes ?? '';
      notes.setAttribute('aria-label', 'Comentario de ' + details.name);
      fitNote(card.querySelector('.step-comment-box'), notes);
      notes.oninput = () => {
        item.notes = notes.value;
        save();
      };

      const history = card.querySelector('.exercise-history');
      const rm = bests[item.exercise]?.rm;
      const label = rm ? kg(rm) + ' kg' : '—';
      history.querySelector('output').textContent = label;
      history.setAttribute('aria-label', 'Historial de ' + details.name + ' · Mejor 1RM ' + label);
      history.onclick = () => journal.showExercise(item);
      const rest = card.querySelector('.exercise-rest');
      const minus = rest.querySelector('.rest-less');
      const plus = rest.querySelector('.rest-more');
      rest.setAttribute('aria-label', 'Próximo descanso de ' + details.name);
      minus.setAttribute('aria-label', 'Quitar 15 segundos al próximo descanso de ' + details.name);
      plus.setAttribute('aria-label', 'Añadir 15 segundos al próximo descanso de ' + details.name);
      function showRest() {
        rest.querySelector('b').textContent = item.restSeconds ? W.clock(item.restSeconds * 1000) : 'Sin descanso';
        minus.disabled = !item.restSeconds;
        plus.disabled = item.restSeconds >= W.maxRestSeconds;
      }
      function changeRest(delta) {
        item.restSeconds = Math.max(0, Math.min(W.maxRestSeconds, item.restSeconds + delta));
        showRest();
        save();
      }
      minus.onclick = () => changeRest(-15);
      plus.onclick = () => changeRest(15);
      showRest();

      const rows = card.querySelector('.workout-rows');
      if (item.timed) card.querySelector('.set-row-head').children[3].textContent = 'Seg.';
      item.rows.forEach((row, i) => rows.append(buildRow(item, row, i)));
      card.querySelector('.add-set').onclick = () => {
        const row = W.addSet(item);
        const strip = buildRow(item, row, item.rows.length - 1);
        rows.append(strip);
        save();
        stats();
        strip.scrollIntoView({ block: 'nearest' });
      };
      card.querySelector('.remove-exercise').onclick = () => remove(item);
      return card;
    }

    byId('addWorkoutExercise').onclick = () => picker.open({
      title: 'Añadir al entrenamiento',
      onPick(exercise) {
        const item = W.addExercise(session, { exercise, sets: 1, kg: 0, goal: 0, notes: '' }, store);
        const card = buildExercise(item, session.items.length - 1);
        list.append(card);
        save();
        stats();
        card.scrollIntoView({ block: 'nearest' });
      },
    });

    function render() {
      if (!session) return;
      byId('workoutTitle').textContent = session.name;
      list.replaceChildren(...session.items.map(buildExercise));
      showPause();
      stats();
    }

    reload();
    return { begin, reload, render };
  }

  return { mount };
})();
