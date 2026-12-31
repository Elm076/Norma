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

    function reward() {
      unlock();
      if (!context) return;
      const start = context.currentTime;
      const ping = context.createOscillator();
      const gain = context.createGain();
      ping.frequency.setValueAtTime(740, start);
      ping.frequency.exponentialRampToValueAtTime(1470, start + 0.095);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.18, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.55);
      ping.connect(gain).connect(context.destination);
      ping.start(start);
      ping.stop(start + 0.56);
    }

    return { unlock, sync, reward, release() { scheduled = null; } };
  }

  function enableSwipe(strip, remove) {
    const row = strip.querySelector('.set-row');
    let drag;
    strip.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || strip.closest('.paused')) return;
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

  function mount({ store, exercises, picker, makeStepVisual, fitNote, journal, onAnalyze, onResume, onEnd, beforeExit }) {
    const view = byId('workoutView');
    const list = byId('workoutExercises');
    const dock = byId('workoutDock');
    const pause = byId('pauseWorkout');
    const restPanel = byId('restPanel');
    const restBar = byId('restProgress');
    const notice = byId('workoutNotice');
    const undo = notice.querySelector('button');
    const confirm = byId('workoutConfirm');
    const commentWrap = byId('workoutCommentWrap');
    const commentInput = byId('workoutCommentInput');
    const audio = restSound();
    const ongoing = byId('ongoing');
    const toast = byId('awardToast');
    const media = FormaWorkoutMedia;
    let toastTimer;
    const controls = new WeakMap();
    let session, bests, ticker, messageTimeout, ending = false;

    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--ongoing-height', ongoing.offsetHeight + 'px');
    }).observe(ongoing);

    function celebrate(item, records) {
      audio.reward();
      clearTimeout(toastTimer);
      toast.querySelector('b').textContent = Object.keys(records).length > 1 ? '¡Nuevos récords!' : '¡Récord personal!';
      toast.querySelector(':scope > div > span').textContent = exercises[item.exercise].name;
      toast.querySelector('small').textContent = FormaWorkoutHistory.marksText(records);
      toast.hidden = false;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        toast.getAnimations().forEach(animation => animation.cancel());
        toast.animate([
          { opacity: 0, transform: 'translateY(-14px) scale(.96)' },
          { opacity: 1, transform: 'none', offset: 0.12 },
          { opacity: 1, transform: 'none', offset: 0.86 },
          { opacity: 0, transform: 'translateY(-8px)' },
        ], { duration: 2000, easing: 'ease-out', fill: 'forwards' });
      }
      toastTimer = setTimeout(() => { toast.hidden = true; }, 2000);
    }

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
      if (!session) return false;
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

    function ask(title, text, action, callback, options = false) {
      const danger = typeof options === 'object' ? !!options.danger : !!options;
      const withComment = typeof options === 'object' && !!options.comment;
      byId('workoutConfirmTitle').textContent = title;
      byId('workoutConfirmText').textContent = text;
      commentWrap.hidden = !withComment;
      if (withComment) {
        commentInput.value = session?.comment ?? '';
        commentInput.oninput = () => {
          if (session) session.comment = commentInput.value;
        };
      } else {
        commentInput.value = '';
        commentInput.oninput = null;
      }
      const accept = byId('workoutAccept');
      accept.textContent = action;
      accept.className = danger ? 'workout-red' : 'workout-blue';
      accept.onclick = () => {
        const note = withComment ? commentInput.value : '';
        confirm.close();
        callback(note);
      };
      confirm.showModal();
    }
    confirm.onclose = () => {
      if (confirm.open) return;
      commentWrap.hidden = true;
      commentInput.oninput = null;
    };
    byId('workoutCancel').onclick = () => confirm.close();
    byId('workoutHelpButton').onclick = () => byId('workoutHelp').showModal();
    byId('workoutHelp').querySelector('button').onclick = () => byId('workoutHelp').close();

    function tick() {
      if (!session || ending) return;
      const now = Date.now();
      const time = W.clock(W.elapsed(session, now));
      if (time !== byId('ongoingTime').textContent || time !== byId('workoutClock').textContent) {
        byId('workoutClock').textContent = byId('workoutElapsed').textContent = byId('ongoingTime').textContent = time;
      }
      if (W.expireRest(session, now)) {
        audio.release();
        save();
        message('Descanso terminado');
      }
      restPanel.hidden = byId('ongoingRest').hidden = !session.rest;
      if (!session.rest) return;
      const left = W.remaining(session, now);
      const ratio = Math.min(1, left / session.rest.duration);
      const countdown = W.clock(left, true);
      if (byId('restRemaining').textContent !== countdown) {
        byId('restRemaining').textContent = byId('ongoingRest').querySelector('b').textContent = countdown;
      }
      restBar.firstElementChild.style.transform = 'scaleX(' + ratio + ')';
      restBar.setAttribute('aria-valuenow', String(Math.ceil(ratio * 100)));
    }

    function updateTicker() {
      clearInterval(ticker);
      ongoing.hidden = !session;
      if (session) {
        byId('ongoingName').textContent = session.name;
        stats();
        showPause();
      }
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

    async function end(discard, comment = '') {
      if (ending || !session) return;
      ending = true;
      view.inert = ongoing.inert = true;
      audio.sync(null);
      const result = await store.commit(discard ? store.discardSession(session) : store.finishSession(session, Date.now(), comment));
      if (result.ok && session.hasVideos) await media.prune(session.id, result.workout).catch(() => {
        console.warn('No se pudieron eliminar los vídeos descartados.');
      });
      ending = false;
      view.inert = ongoing.inert = false;
      if (!result.ok) {
        updateTicker();
        onResume(session.routineId);
        return message(result.error);
      }
      toast.hidden = true;
      session = null;
      list.replaceChildren();
      updateTicker();
      message('');
      restPanel.hidden = true;
      onEnd(result.workout);
    }

    function requestEnd(discard) {
      if (!session || ending || !beforeExit()) return;
      const { count, total } = W.summarize(session, bests);
      if (!discard && !count) {
        ask('No hay series completadas', 'Marca al menos una serie como realizada antes de finalizar.',
          'Volver al entrenamiento', () => onResume(session.routineId));
        return;
      }
      const action = discard ? 'Descartar' : 'Finalizar';
      const pending = session.items.some(item => item.rows.some(row => !row.done && row.analysis));
      const warning = pending ? ' Hay grabaciones en series pendientes que se perderán.' : '';
      ask('¿' + action + ' entrenamiento?', session.name + ' · ' + count + ' de ' + series(total) +
        (discard ? '. Se eliminará esta sesión.' : '. Solo se guardarán las series marcadas.' + warning),
        'Continuar', () => {
          ask(discard ? '¿Confirmas que quieres descartarlo?' : '¿Guardar y cerrar la sesión?',
            discard ? 'Perderás las series, métricas y vídeos de este entrenamiento. Esta acción es irreversible.' :
              'Se guardarán ' + series(count) + ' en tu historial.' + warning,
            discard ? 'Sí, descartar' : 'Sí, finalizar',
            note => end(discard, note),
            { danger: discard, comment: !discard });
        }, discard);
    }
    byId('discardWorkout').onclick = byId('ongoingDiscard').onclick = () => requestEnd(true);
    byId('finishWorkout').onclick = byId('ongoingFinish').onclick = () => requestEnd(false);

    function showPause() {
      const paused = session.pausedAt != null;
      view.classList.toggle('paused', paused);
      ongoing.classList.toggle('paused', paused);
      byId('ongoingName').textContent = (paused ? 'En pausa · ' : '') + session.name;
      byId('addWorkoutExercise').disabled = paused;
      // Durante una pausa siguen disponibles las marcas y los vídeos guardados.
      for (const field of list.querySelectorAll('button, input, select, textarea')) {
        if (field.matches('.award-button, .set-insight, .set-camera.analyzed, .exercise-history')) continue;
        if (paused && !field.disabled) {
          field.disabled = true;
          field.dataset.paused = 'true';
        } else if (!paused && field.dataset.paused) {
          field.disabled = false;
          delete field.dataset.paused;
        }
      }
      byId('restLess').disabled = byId('restMore').disabled = paused;
      byId('restLabel').textContent = paused ? 'Descanso en pausa' : 'Descanso';
      byId('workoutState').textContent = paused ? 'Entrenamiento en pausa' : 'Entrenamiento en curso';
      for (const button of [pause, byId('ongoingPause')]) {
        button.setAttribute('aria-label', paused ? 'Reanudar entrenamiento' : 'Pausar entrenamiento');
        button.querySelector('use').setAttribute('href', paused ? '#play' : '#pause');
      }
    }
    pause.onclick = byId('ongoingPause').onclick = () => {
      if (session.rest) audio.unlock();
      W.togglePause(session);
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
    byId('skipRest').onclick = byId('ongoingRest').querySelector('button').onclick = () => {
      W.skipRest(session);
      save();
      tick();
    };

    function stats() {
      const summary = W.summarize(session, bests);
      byId('ongoingCount').textContent = byId('workoutCount').textContent = summary.count + '/' + series(summary.total);
      for (const item of session.items) {
        const sets = summary.setsBySlot[item.slot] ?? [];
        item.rows.forEach((row, i) => controls.get(row)?.update(sets.find(set => set.number === i + 1)));
      }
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

    function analyzeRow(item, candidate) {
      if (!candidate) {
        message('Añade otra serie para grabar una nueva toma.');
        return;
      }
      const load = Number(candidate.kg.replace(',', '.'));
      onAnalyze({ ...item, kg: Number.isFinite(load) && load >= 0 && load <= 999 ? load : item.kg },
        session.items.indexOf(item), candidate.id);
    }

    function formatPrevious(previous, typeId) {
      if (!previous) return '–';
      if (typeId === 'distance_duration') {
        return previous.km != null && previous.seconds
          ? kg(previous.km) + ' km · ' + W.formatDuration(previous.seconds) : '–';
      }
      if (typeId === 'weight_distance') {
        if (previous.km == null) return '–';
        return (previous.kg > 0 ? kg(previous.kg) + ' kg · ' : '') + kg(previous.km) + ' km';
      }
      if (typeId === 'duration') {
        return previous.seconds ? W.formatDuration(previous.seconds) : '–';
      }
      if (typeId === 'weight_duration') {
        if (!previous.seconds) return '–';
        return (previous.kg > 0 ? kg(previous.kg) + ' kg · ' : '') + W.formatDuration(previous.seconds);
      }
      if (typeId === 'bodyweight_reps') {
        return previous.reps != null ? previous.reps + ' reps' : '–';
      }
      if (typeId === 'weighted_bodyweight') {
        if (previous.reps == null) return '–';
        return (previous.kg > 0 ? '+' + kg(previous.kg) + ' × ' : '') + previous.reps;
      }
      return previous.seconds ? previous.seconds + ' s' : (previous.kg != null || previous.reps != null)
        ? kg(previous.kg) + ' × ' + (previous.reps ?? '–') : '–';
    }

    function buildRow(item, data, index) {
      const wrap = instantiate('workoutSet');
      const strip = wrap.querySelector('.set-row');
      const number = wrap.querySelector('.set-index');
      const done = wrap.querySelector('.set-done');
      const details = exercises[item.exercise];
      const isCustom = !!details?.custom;
      const typeId = W.trackingFor(item);
      const customType = isCustom ? globalThis.FormaCustomExercises?.getTrackingType?.(typeId) : null;
      const name = 'serie ' + (index + 1) + ' de ' + details.name;
      const previous = store.getPreviousSet(session.routineId, item.slot, index);
      const prev = wrap.querySelector('.set-prev');
      prev.textContent = formatPrevious(previous, isCustom ? typeId : 'weight_reps');
      prev.setAttribute('aria-label', 'Anterior · ' + prev.textContent);
      number.textContent = index + 1;
      number.setAttribute('aria-label', 'Eliminar ' + name);
      const removeRow = () => ask('¿Eliminar serie?', 'Se quitará la ' + name + ' de esta sesión.',
        'Eliminar', () => remove(item, data), true);
      wrap.dataset.row = data.id;
      let camera = wrap.querySelector('.set-camera');
      const showDetails = () => FormaWorkoutHistory.showSet(item.exercise, { number: index + 1, analysis: data.analysis, records: control.records });
      const control = {
        update(set) {
          control.records = set?.records;
          const won = !!control.records;
          number.classList.toggle('award-button', won);
          number.setAttribute('aria-label', (won ? 'Ver récords de la ' : 'Eliminar ') + name);
          number.onclick = won ? showDetails : removeRow;
          if (won) number.innerHTML = '<svg aria-hidden="true"><use href="#trophy"/></svg>';
          else number.textContent = index + 1;
          if (camera) {
            camera.classList.toggle('analyzed', !!data.analysis);
            camera.setAttribute('aria-label', (data.analysis ? 'Ver análisis de la ' : 'Grabar ') + name);
            camera.querySelector('use').setAttribute('href', data.analysis?.video ? '#play' : data.analysis ? '#tempo' : '#camera');
          }
        },
      };
      controls.set(data, control);
      if (isCustom) {
        camera?.remove();
        camera = null;
      } else {
        camera.onclick = () => data.analysis ? showDetails() : analyzeRow(item, data);
      }
      if (data.analysis) {
        const info = document.createElement('button');
        info.type = 'button';
        info.className = 'set-insight';
        const part = data.analysis.stats.concentric;
        const metrics = [data.analysis.video ? 'Vídeo y métricas' : 'Ver análisis',
          part.force && Math.round(part.force.max) + ' N', part.speed && kg(part.speed.max) + ' m/s'];
        info.textContent = metrics.filter(Boolean).join(' · ') + '  ›';
        info.onclick = showDetails;
        wrap.append(info);
      }
      enableSwipe(wrap, () => remove(item, data));

      const kgEl = wrap.querySelector('[name="kg"]');
      const repsEl = wrap.querySelector('[name="reps"]');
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

      if (isCustom && customType) {
        const makeInput = (fieldName, inputmode, maxLength, placeholder) => {
          const el = document.createElement('input');
          el.type = 'text';
          el.className = 'set-input';
          el.name = fieldName;
          el.inputMode = inputmode;
          el.maxLength = maxLength;
          el.autocomplete = 'off';
          el.placeholder = placeholder;
          return el;
        };
        kgEl.remove();
        repsEl.remove();
        rir.remove();
        const inputs = [];
        for (const fieldName of customType.fields) {
          if (fieldName === 'kg') inputs.push(makeInput('kg', 'decimal', 6, '0'));
          else if (fieldName === 'reps') inputs.push(makeInput('reps', 'numeric', 3, '–'));
          else if (fieldName === 'seconds') inputs.push(makeInput('seconds', 'text', 8, '00:45'));
          else if (fieldName === 'km') inputs.push(makeInput('km', 'decimal', 6, '0,0'));
        }
        if (customType.rir) inputs.push(rir);
        for (const el of inputs) strip.insertBefore(el, done);
      } else {
        const target = item.plan?.sets[index]?.rep_range;
        if (target) repsEl.placeholder = target.start + '–' + target.end;
        if (item.timed) {
          repsEl.name = 'seconds';
          repsEl.maxLength = 5;
        }
      }

      const fields = wrap.querySelectorAll('input, select');
      const labels = {
        kg: customType?.id === 'weighted_bodyweight' ? 'Peso añadido en kg' : 'Peso en kg',
        reps: 'Repeticiones',
        seconds: 'Duración (segundos o mm:ss)',
        km: 'Distancia en kilómetros',
        rir: 'RIR',
      };
      for (const field of fields) {
        field.setAttribute('aria-label', labels[field.name] + ' · ' + name);
        field.value = data[field.name] ?? '';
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
        for (const field of fields) field.disabled = data.done || (!isCustom && item.timed && field === rir);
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
        if (data.done && control.records) celebrate(item, control.records);
      };
      reflect();
      return wrap;
    }

    function buildExercise(item, index) {
      const card = instantiate('workoutExercise');
      const details = exercises[item.exercise];
      const isCustom = !!details?.custom;
      const typeId = W.trackingFor(item);
      const customType = isCustom ? globalThis.FormaCustomExercises?.getTrackingType?.(typeId) : null;
      if (isCustom) card.dataset.tracking = typeId;
      card.querySelector('.workout-exercise-head').prepend(makeStepVisual(item.exercise, index, 'draft-thumb'));
      card.querySelector('h2').textContent = details.name;
      card.querySelector('small').textContent = isCustom
        ? details.group + ' · ' + customType.label
        : (details.goals?.[item.goal] || details.group);
      const analyze = card.querySelector('.routine-step-go');
      if (isCustom) {
        analyze.hidden = true;
      } else {
        analyze.setAttribute('aria-label', 'Analizar ' + details.name);
        analyze.onclick = () => analyzeRow(item, item.rows.find(row => !row.done && !row.analysis) ??
          item.rows.find(row => !row.analysis));
      }
      const notes = card.querySelector('textarea');
      notes.value = item.notes ?? '';
      notes.setAttribute('aria-label', 'Comentario de ' + details.name);
      fitNote(card.querySelector('.step-comment-box'), notes);
      notes.oninput = () => {
        item.notes = notes.value;
        save();
      };

      const history = card.querySelector('.exercise-history');
      const marks = bests[item.exercise];
      let bestHeading = '1RM ';
      let label = marks?.rm ? kg(marks.rm) + ' kg' : '—';
      if (isCustom) {
        if (typeId === 'bodyweight_reps') {
          bestHeading = 'Máx. ';
          label = marks?.reps ? marks.reps + ' reps' : '—';
        } else if (typeId === 'duration' || typeId === 'weight_duration') {
          bestHeading = 'Mejor ';
          label = marks?.seconds ? W.formatDuration(marks.seconds) : '—';
        } else if (typeId === 'distance_duration' || typeId === 'weight_distance') {
          bestHeading = 'Mejor ';
          label = marks?.km ? kg(marks.km) + ' km' : '—';
        }
      }
      const span = history.querySelector('span');
      const out = history.querySelector('output');
      out.textContent = label;
      span.firstChild.textContent = bestHeading;
      history.setAttribute('aria-label', 'Historial de ' + details.name + ' · ' + bestHeading.trim() + ' ' + label);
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
      const head = card.querySelector('.set-row-head');
      if (isCustom && customType) {
        const headers = ['Serie', 'Anterior'];
        for (const fieldName of customType.fields) {
          if (fieldName === 'kg') headers.push(customType.kgLabel || 'kg');
          else if (fieldName === 'reps') headers.push('Reps');
          else if (fieldName === 'seconds') headers.push('Tiempo');
          else if (fieldName === 'km') headers.push('km');
        }
        if (customType.rir) headers.push('RIR');
        headers.push('Hecha');
        head.replaceChildren(...headers.map(text => {
          const el = document.createElement('span');
          el.textContent = text;
          return el;
        }));
      } else if (item.timed) {
        head.children[3].textContent = 'Seg.';
      }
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
      stats();
      showPause();
    }

    function targets(exercise) {
      if (!session) return [];
      return session.items.flatMap((item, index) => {
        if (item.exercise !== exercise) return [];
        return item.rows.flatMap((row, i) => row.analysis ? [] : [{
          sessionId: session.id, exercise, rowId: row.id, slot: item.slot, number: i + 1,
          position: index + 1, done: row.done, kg: row.kg, rir: row.rir, goal: item.goal, ratio: item.ratio, bodyKg: item.bodyKg,
        }]);
      });
    }

    async function attach(target, analysis, clip) {
      const found = media.locate(session, target);
      if (!found || ending || store.getSession()?.id !== session.id) return false;
      const { row } = found;
      const previous = { ...row };
      if (clip) {
        if (row.analysis?.at !== analysis.at || row.analysis.video) return false;
        const key = await media.save(session.id, row.id, clip);
        if (media.locate(session, target)?.row !== row || ending) {
          await media.remove(key);
          return false;
        }
        row.analysis = { ...row.analysis, video: key };
        session.hasVideos = true;
      } else if (!media.link(session, target, analysis)) return false;
      const result = await store.commit({ ok: save() });
      if (!result.ok) {
        if (clip) await media.remove(row.analysis.video);
        delete row.analysis;
        Object.assign(row, previous);
        return false;
      }
      render();
      return true;
    }

    function setEffort(target, rir) {
      const { row } = media.locate(session, target) ?? {};
      if (ending || !row?.analysis || row.done || row.seconds != null) return;
      row.rir = rir;
      save();
      render();
    }

    function reveal(rowId) {
      const node = [...list.querySelectorAll('.set-swipe')].find(el => el.dataset.row === rowId);
      if (node) {
        node.scrollIntoView({ block: 'center' });
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          node.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 460 });
        }
      }
    }

    reload();
    return { begin, reload, render, targets, attach, setEffort, reveal, active: () => !!session };
  }

  return { mount };
})();
