(async () => {
  const { Analyzer, exercises } = FormaMotion;
  const { Capture, canRecord, native } = FormaCapture;
  const byId = id => document.getElementById(id);
  const number = value => String(value).replace('.', ',');
  const sections = ['homeView', 'setup', 'routinesView', 'profileView', 'live', 'summary'];
  const tabs = { home: 'homeView', routines: 'routinesView', profile: 'profileView' };
  const navButtons = [...document.querySelectorAll('#bottomNav [data-tab]')];
  let session;
  let savingClip = false;
  let targets = [];
  let linkedRow;

  function show(section) {
    for (const id of sections) byId(id).hidden = id !== section;
    byId('openAnalysis').hidden = section === 'live' || section === 'setup';
    byId('cancel').hidden = section !== 'live';
    byId('bottomNav').hidden = section === 'live';
    if (section !== 'homeView') byId('workoutResult').hidden = true;
    if (section === 'homeView') routines?.refreshWeek();
    if (section === 'profileView') profile?.refresh();
    const matchedTab = section === 'setup' ? 'home' : Object.keys(tabs).find(key => tabs[key] === section) || null;
    for (const btn of navButtons) {
      if (btn.dataset.tab === matchedTab) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
  }

  function switchTab(tab) {
    if (session || savingClip) return;
    if (!byId('summary').hidden) FormaReplay.reset();
    show(tabs[tab] || 'homeView');
  }

  function error(message) {
    byId('error').hidden = !message;
    byId('error').textContent = message;
  }

  function jointLabel(details, value) {
    return details.span ? number(value.toFixed(2)) + '×' : Math.round(value) + '°';
  }

  function guide() {
    const exercise = byId('exercise').value;
    const details = exercises[exercise];
    const goal = Number(document.querySelector('input[name="goal"]:checked').value);
    const canvas = byId('guidePose');
    const photo = document.querySelector('.photo');
    byId('guideTag').textContent = details.observe ? 'Medición libre' : 'Referencia';
    photo.hidden = !details.moments;
    canvas.hidden = byId('guideMeasure').hidden = !!details.moments;
    if (details.moments) {
      const bench = exercise === 'bench';
      byId('benchPose').style.display = bench ? '' : 'none';
      byId('squatPose').style.display = bench ? 'none' : '';
      photo.classList.toggle('squat', !bench);
      return;
    }
    const preview = new FormaOverlay(canvas, exercise, true);
    for (let t = 800; t <= 2120; t += 60) {
      preview.draw(FormaDemo.frame(exercise, goal, t), t, false);
    }
    byId('guideJoint').textContent = details.observe ? details.goals[goal] : details.joint;
    byId('guideRange').textContent = details.observe ? 'Sin puntuación' : details.hold ? details.variants[goal] :
      details.range.map(value => jointLabel(details, value)).join(' → ');
  }

  function criteria(exercise, details) {
    if (details.observe) return 'El resumen muestra los ángulos mínimo y máximo observados en la imagen. La demo ilustra cómo se mide el ángulo. Este ejercicio no tiene una referencia de técnica ni cuenta repeticiones.';
    if (exercise === 'bench') return 'Comparamos la distancia entre muñecas con la anchura de hombros. Para pectoral usamos de 1,25 a 2 veces esa anchura y para tríceps de 0,78 a 1,24. También observamos el ángulo de los codos y el desnivel de las manos.';
    if (exercise === 'squat') return 'Comparamos la inclinación del tronco y la tibia en la parte baja. Para cuádriceps buscamos una diferencia de hasta 5° y para glúteos de 10° o más. También observamos el ángulo de la rodilla.';
    if (details.hold) return 'Sumamos el tiempo con el brazo dentro del rango de hombro elegido y medimos cuánto dura el tramo continuo más largo.';
    const measurement = details.span
      ? (details.span[0] === 15 ? 'Distancia entre muñecas dividida por la anchura de hombros' :
        'Distancia entre rodillas dividida por la anchura de caderas')
      : 'Ángulo de ' + details.joint.toLowerCase() + ' en la imagen';
    return measurement + ' · ' + byId('guideRange').textContent +
      '. Vuelve al inicio para contar la repetición. Se revisan los recorridos inferiores al 90 % de la referencia. Con Ritmo también se comprueba que el ciclo dure al menos 2,5 s.';
  }

  const weights = new Map([['bench', '20'], ['squat', '20']]);
  let selected;

  function selectExercise() {
    const exercise = byId('exercise').value;
    const details = exercises[exercise];
    if (selected) weights.set(selected, byId('kg').value);
    selected = exercise;
    byId('exerciseName').textContent = details.name;
    FormaExerciseDetail.thumbnail(byId('selectedThumb'), exercise);
    byId('kg').value = weights.get(exercise) ?? '0';
    byId('view').textContent = details.view;
    byId('demoLabel').textContent = details.observe ? 'Probar medición' : 'Probar demo';
    byId('goalTitle').textContent = details.observe ? 'Articulación que quieres observar' : details.hold ? 'Ángulo de hombro' :
      details.range ? 'Objetivo · ' + details.group : 'Objetivo muscular';
    const icons = details.icons || (details.hold ? ['focus', 'focus'] : ['focus', 'tempo']);
    for (const i of [0, 1]) {
      byId('goal' + i).textContent = details.goals[i];
      byId('variant' + i).textContent = details.variants[i];
      const icon = byId('muscle' + i);
      icon.setAttribute('href', '#' + icons[i]);
      icon.parentElement.setAttribute('class', details.moments ? 'anatomy' : 'criterion');
    }
    document.querySelector('input[name="goal"][value="0"]').checked = true;
    guide();
    byId('setupHeading').textContent = details.name;
    byId('setupHint').textContent = details.setup;
    byId('startHint').textContent = details.start;
    if (!details.observe && !details.hold) {
      byId('startHint').textContent += details.eccentricFirst ?
        ' La primera fase es excéntrica y la vuelta es concéntrica.' :
        ' La primera fase es concéntrica y la vuelta es excéntrica.';
    }
    byId('criteria').textContent = criteria(exercise, details);
    FormaSeries.configure(details);
    configureTargets();
    error('');
  }

  function weight(field = 'kg') {
    const value = byId(field).value.trim().replace(',', '.');
    const kg = Number(value);
    return /^\d*(\.\d{0,2})?$/.test(value) && kg >= 0 && kg <= 999 ? kg : NaN;
  }

  function changeWeight(delta) {
    const kg = weight();
    const next = Math.min(999, Math.max(0, (Number.isFinite(kg) ? kg : 0) + delta));
    byId('kg').value = number(Math.round(next * 100) / 100);
    error('');
  }

  function timer(ms) {
    return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
  }

  function metricLabel(exercise, value) {
    if (exercises[exercise].hold) return number(value.toFixed(1)) + ' s';
    if (exercises[exercise].range) return Math.min(100, Math.round(value)) + ' %';
    const ratio = Math.round(value * 100) / 100;
    return exercise === 'bench' ? number(ratio.toFixed(2)) + '×' : Math.round(value) + '°';
  }

  function variantLabel(s, rep) {
    if (s.details.range) return 'Recorrido ' + metricLabel(s.exercise, rep.metric);
    if (rep.variant === null) return 'Fuera de las dos referencias';
    return s.details.variants[rep.variant] + ' · ' + s.details.goals[rep.variant];
  }

  function setHint(title, message, warning = false) {
    if (byId('phase').textContent !== title) byId('phase').textContent = title;
    if (byId('hint').textContent !== message) byId('hint').textContent = message;
    document.querySelector('.feedback').classList.toggle('warn', warning);
  }

  function displaySample(s, sample) {
    byId('angle').textContent = sample ? jointLabel(s.details, sample.angle) : '—';
    if (s.details.observe) {
      byId('count').textContent = s.running && s.coach.minAngle != null ? jointLabel(s.details, s.coach.minAngle) : '—';
      byId('metric').textContent = s.running && s.coach.maxAngle != null ? jointLabel(s.details, s.coach.maxAngle) : '—';
    } else if (s.details.hold) {
      const current = s.running ? s.coach.currentHoldMs : 0;
      const total = s.running ? s.coach.heldMs : 0;
      byId('count').textContent = metricLabel(s.exercise, current / 1000);
      byId('metric').textContent = metricLabel(s.exercise, total / 1000);
    } else {
      byId('metric').textContent = sample ? metricLabel(s.exercise, sample.metric) : '—';
    }
    if (!s.details.moments) return;
    for (const i of [0, 1]) {
      const moment = sample?.moments?.[i];
      byId('meter' + i).value = moment ?? 0;
      byId('moment' + i).textContent = moment == null ? '—' : Math.round(moment) + ' N·m';
    }
  }

  function analyze(s, frame, time) {
    const { sample, phase, hint, rep, warning, moving } = s.coach.update(frame, time);
    // Evita que el panel parpadee si solo falla una detección.
    if (sample) s.lastSample = time;
    else if (time - s.lastSample < 120) return;
    displaySample(s, sample);
    if (!s.running) {
      setHint(sample ? 'Encuadre listo' : 'Ajusta el encuadre', sample ? 'Inicia la serie cuando estés preparado.' : hint, !sample);
      return;
    }
    if (rep) {
      byId('count').textContent = rep.number;
      byId('lastRep').hidden = false;
      byId('lastRep').textContent = 'Rep. ' + rep.number + ' · ' + FormaSeries.repText(rep, true);
      s.resultUntil = time + 4000;
      setHint('Rep. ' + rep.number + ' · ' + variantLabel(s, rep),
        rep.notes[0] || 'Coincide con tu objetivo.', !!rep.notes.length);
    } else if (!sample || moving || time > s.resultUntil) {
      setHint(phase, hint, !sample || warning);
    }
  }

  function tick(s, time) {
    if (session !== s || s.finishing) return;
    const elapsed = Math.max(0, time - s.started);
    if (s.running) {
      const clock = byId('clock');
      const label = timer(elapsed);
      if (clock.textContent !== label) clock.textContent = label;
      if (elapsed >= (s.demo ? FormaDemo.duration : 180000)) {
        finish();
        return;
      }
    }
    try {
      const frame = s.demo ? FormaDemo.frame(s.exercise, s.goal, elapsed) : s.capture.read(time);
      s.overlay.draw(frame, time, s.capture?.mirrored);
      if (s.running) s.capture?.recording?.draw(elapsed);
      if (frame) {
        s.lastFrame = time;
        analyze(s, frame, time);
      } else if (time - s.lastFrame > 800) {
        s.coach.resetTracking();
        displaySample(s, null);
        setHint('Esperando vídeo', 'Comprueba la cámara y el encuadre.', true);
      }
    } catch (reason) {
      console.error(reason);
      interrupt(s, 'Error al analizar el vídeo. Prueba de nuevo con otro encuadre o navegador.');
      return;
    }
    s.animation = requestAnimationFrame(now => tick(s, now));
  }

  function beginSeries(s) {
    s.coach = new Analyzer(s.exercise, s.goal, s.kg, s.bodyKg, s.ratio);
    s.running = true;
    s.started = performance.now();
    s.overlay.clearTrails();
    byId('cancel').hidden = true;
    byId('record').hidden = true;
    byId('flip').hidden = true;
    byId('stop').hidden = false;
    byId('clock').hidden = false;
    const mode = s.details.hold ? 'Isometría' : s.details.observe ? 'Medición libre' : null;
    const recording = !s.demo && s.capture.startRecording(byId('skeleton'), mode);
    if (recording) {
      s.started = performance.now();
      if (!mode) {
        s.timeline = new FormaVideo.Timeline(s.started);
        s.coach.onPhase = (number, part) => s.timeline.add(number, part);
      }
    }
    byId('status').classList.toggle('recording', recording);
    byId('status').textContent = s.demo ? 'Demo' : recording ? 'Grabando' : 'En directo';
    byId('liveNote').textContent = s.demo ? (s.details.observe ? 'Ejemplo de medición del ángulo' :
      s.details.hold ? 'Simulación de una serie isométrica' : 'Simulación de 3 repeticiones') :
      recording ? 'Vídeo con esqueleto · Sin audio · Máximo 3 min' : 'Grabación no disponible. Análisis en directo sin guardar vídeo.';
    if (s.details.hold || s.details.observe) displaySample(s, null);
    setHint('Serie iniciada', s.details.start);
  }

  async function preview(s) {
    cancelAnimationFrame(s.animation);
    byId('flip').hidden = true;
    byId('record').hidden = true;
    byId('loading').hidden = false;
    s.coach.resetTracking();
    s.lastSample = -Infinity;
    s.overlay.clear();
    displaySample(s, null);
    try {
      await s.capture.open(s.facing);
      if (session !== s) return;
      byId('loading').hidden = true;
      byId('flip').hidden = false;
      byId('record').hidden = false;
      byId('recordLabel').textContent = canRecord() ? 'Grabar serie' : 'Iniciar serie';
      byId('liveNote').textContent = canRecord() ? 'Vídeo sin audio · Máximo 3 min' : 'El navegador solo permite analizar en directo.';
      s.lastFrame = performance.now();
      s.animation = requestAnimationFrame(time => tick(s, time));
    } catch (reason) {
      const messages = {
        NotAllowedError: 'Permite el acceso a la cámara en los ajustes del navegador y vuelve a intentarlo.',
        NotFoundError: 'No se encontró una cámara. Puedes probar la demo.',
        NotReadableError: 'No se pudo abrir la cámara. Cierra las aplicaciones que la estén usando.',
      };
      interrupt(s, messages[reason.name] || reason.message || 'No se pudo iniciar la cámara.');
    }
  }

  function start(demo) {
    if (session) return;
    const kg = weight();
    if (!Number.isFinite(kg)) {
      error('Indica un peso entre 0 y 999 kg, con hasta dos decimales.');
      byId('kg').focus();
      return;
    }
    error('');
    const exercise = byId('exercise').value;
    const goal = Number(document.querySelector('input[name="goal"]:checked').value);
    const details = exercises[exercise];
    const bodyKg = details.load === 'system' ? weight('bodyKg') : 0;
    if (!Number.isFinite(bodyKg)) {
      error('Revisa el peso corporal. Usa kilos con hasta dos decimales o deja el campo vacío.');
      byId('bodyKg').focus();
      return;
    }
    const ratio = details.load === 'pulley' ? Number(byId('pulleyRatio').value) : 0;
    const s = {
      exercise, goal, kg, bodyKg, ratio, demo, details, facing: 'environment',
      target: !demo && targets.find(target => target.rowId === byId('targetSet').value),
      overlay: new FormaOverlay(byId('skeleton'), exercise, demo),
      coach: new Analyzer(exercise, goal, kg, bodyKg, ratio),
      resultUntil: 0, running: false, finishing: false,
    };
    session = s;
    show('live');
    byId('liveTitle').textContent = details.name;
    const info = [details.goals[goal], details.variants[goal]];
    const load = FormaSeries.loadLabel(s);
    if (load) info.push(load);
    byId('lastRep').hidden = true;
    byId('sessionInfo').textContent = info.join(' · ');
    byId('countName').textContent = details.observe ? 'Mínimo' : details.hold ? 'Tramo actual' : 'Repeticiones';
    byId('angleName').textContent = details.observe ? details.goals[goal] : details.joint;
    byId('metricName').textContent = details.observe ? 'Máximo' : details.metric;
    byId('loadPanel').hidden = !kg || !details.moments;
    for (const [i, joint] of (details.moments ?? []).entries()) {
      byId('joint' + i).textContent = joint;
      byId('meter' + i).max = Math.max(1, kg * 9.81 / 2 * 0.6);
    }
    byId('status').textContent = 'Vista previa';
    byId('status').classList.remove('recording');
    byId('count').textContent = details.hold ? '0 s' : '0';
    byId('clock').textContent = '00:00';
    byId('clock').hidden = true;
    byId('stop').hidden = true;
    byId('stop').disabled = false;
    byId('loading').hidden = demo;
    byId('cameraView').hidden = demo;
    byId('liveNote').textContent = '';
    setHint('Coloca la cámara', details.setup);
    if (demo) {
      beginSeries(s);
      s.animation = requestAnimationFrame(time => tick(s, time));
    } else {
      s.capture = new Capture(byId('cameraView'), reason => interrupt(s, reason));
      preview(s);
    }
  }

  function interrupt(s, message) {
    if (!s || session !== s || s.finishing) return;
    if (s.running) {
      finish(message);
      return;
    }
    session = null;
    cancelAnimationFrame(s.animation);
    s.capture?.close();
    show('setup');
    error(message);
  }

  function showResults(s) {
    const reps = s.coach.reps;
    const matches = reps.filter(rep => !rep.notes.length).length;
    byId('summaryTitle').textContent = s.demo ? 'Resultado de la demo' : 'Resumen de la serie';
    byId('summaryInfo').textContent = s.details.name + ' · ' + byId('sessionInfo').textContent;
    const list = byId('repList');
    list.replaceChildren();
    FormaSeries.show(s);
    if (s.details.observe) {
      const { minAngle, maxAngle } = s.coach;
      byId('score').textContent = minAngle == null ? '—' :
        jointLabel(s.details, minAngle) + ' – ' + jointLabel(s.details, maxAngle);
      byId('verdict').textContent = minAngle == null ? 'No se pudo medir el ángulo.' :
        'Ángulo mínimo y máximo de ' + s.details.goals[s.goal].toLowerCase() + '.';
      byId('repHeading').textContent = 'Medición libre';
      list.textContent = minAngle == null ? s.details.setup : 'Duración ' + byId('clock').textContent +
        ' · Sin conteo de repeticiones ni valoración de técnica.';
      return;
    }
    byId('repHeading').textContent = s.details.hold ? 'Mejor tramo continuo' : 'Por repetición';
    if (s.details.hold) {
      byId('score').textContent = metricLabel(s.exercise, s.coach.heldMs / 1000);
      byId('verdict').textContent = 'Tiempo total en el rango de ' + s.details.variants[s.goal] + '.';
      list.textContent = metricLabel(s.exercise, s.coach.bestHoldMs / 1000);
      return;
    }
    byId('score').textContent = matches + ' de ' + reps.length;
    let verdict = 'Repeticiones dentro de la referencia para ' + s.details.goals[s.goal].toLowerCase() + '.';
    if (s.details.range) {
      verdict = s.goal === 0 ? 'Repeticiones que alcanzaron el recorrido de referencia.' :
        'Repeticiones que cumplieron el recorrido y el ritmo elegidos.';
    }
    byId('verdict').textContent = reps.length ? verdict : 'Sin repeticiones completas. ' + s.details.start;
    if (!reps.length) list.textContent = s.details.setup;
    for (const rep of reps) {
      const row = document.createElement('div');
      row.className = rep.notes.length ? 'rep warn' : 'rep';
      const title = document.createElement('b');
      title.textContent = 'Rep. ' + rep.number + (rep.notes.length ? ' · Revisar' : ' · En objetivo');
      const variant = document.createElement('p');
      variant.textContent = variantLabel(s, rep);
      const detail = document.createElement('small');
      const measurement = s.details.range ? s.details.joint + ' ' + jointLabel(s.details, rep.angle) :
        s.details.joint + ' mín. ' + jointLabel(s.details, rep.angle) + ' · ' + s.details.metric + ' ' + metricLabel(s.exercise, rep.metric);
      detail.textContent = measurement + ' · ' + number(rep.duration.toFixed(1)) + ' s';
      row.append(title, variant, detail);
      const performance = document.createElement('small');
      performance.textContent = FormaSeries.repText(rep);
      row.append(performance);
      if (rep.peaks) {
        const loads = document.createElement('small');
        loads.textContent = 'Momento máximo del ciclo por lado · ' + rep.peaks.map((moment, i) =>
          s.details.moments[i] + ' ' + Math.round(moment) + ' N·m').join(' · ');
        row.append(loads);
      }
      if (rep.notes.length) {
        const notes = document.createElement('p');
        notes.textContent = rep.notes.join(' ');
        row.append(notes);
      }
      list.append(row);
    }
  }

  async function finish(message = '') {
    const s = session;
    if (!s || s.finishing) return;
    s.finishing = true;
    cancelAnimationFrame(s.animation);
    byId('stop').disabled = true;
    const duration = Math.max(1, performance.now() - s.started);
    const video = await s.capture?.close();
    const analysis = s.target && FormaWorkoutMedia.snapshot(s, duration);
    const attached = analysis && await routines.attach(s.target, analysis);
    session = null;
    showResults(s);
    let demoHint = 'Movimiento simulado con cambio de variante en la segunda repetición.';
    if (s.details.observe) demoHint = 'Ángulos simulados para ilustrar la medición.';
    else if (s.details.hold) demoHint = 'Simulación de una elevación lateral sostenida.';
    else if (s.details.range) demoHint = s.goal === 0 ?
      'La segunda repetición simulada tiene menos recorrido.' : 'La segunda repetición simulada es más rápida.';
    const note = video ? '' : s.demo ? demoHint : 'No se generó un vídeo.';
    show('summary');
    linkedRow = attached ? s.target.rowId : null;
    byId('rir').oninput = attached ? event => routines.setEffort(s.target, event.target.value) : null;
    byId('linkedResult').hidden = !analysis;
    if (analysis) {
      byId('linkedName').textContent = s.details.name + ' · Serie ' + s.target.number;
      byId('linkedStatus').textContent = attached ?
        'Análisis vinculado.' + (s.target.done ? '' : ' Revisa los datos y marca la serie al volver para incluirla en el historial.') :
        'No se pudo vincular el análisis. Comprueba el espacio disponible y la serie seleccionada.';
      byId('backToSet').onclick = () => returnToWorkout(linkedRow);
    }
    const handlers = attached && video ? offerVideo(s.target, analysis) : undefined;
    FormaReplay.show(video, s.timeline, duration, [message, note].filter(Boolean).join(' '), handlers);
    s.coach.onPhase = s.timeline = null;
  }

  function offerVideo(target, analysis) {
    const button = byId('attachVideo');
    const status = byId('clipStatus');
    let clip;
    button.hidden = button.disabled = false;
    button.textContent = 'Guardar vídeo con la serie';
    status.hidden = true;
    function waiting(active) {
      savingClip = active;
      byId('backToSet').disabled = byId('again').disabled = active;
      button.textContent = active ? 'Cancelar guardado' : 'Guardar vídeo con la serie';
      status.hidden = !active;
      status.textContent = active ? 'Mantén la app abierta. El vídeo se guardará cuando termine de prepararse.' : '';
    }
    button.onclick = async () => {
      if (!clip) {
        waiting(!savingClip);
        return;
      }
      waiting(true);
      button.disabled = true;
      button.textContent = 'Guardando vídeo…';
      status.hidden = true;
      try {
        if (!await routines.attach(target, analysis, clip)) throw Error();
        waiting(false);
        button.textContent = 'Vídeo guardado en la serie';
        byId('videoNote').textContent = 'Vídeo anotado guardado solo en este dispositivo.';
        button.onclick = null;
      } catch {
        waiting(false);
        button.disabled = false;
        button.textContent = 'Reintentar guardado';
        status.hidden = false;
        status.textContent = 'No se pudo guardar el vídeo. Comprueba el espacio disponible. El análisis sigue vinculado.';
      }
    };
    return {
      ready(video) {
        clip = video;
        if (savingClip) button.click();
      },
      failed() {
        waiting(false);
        status.textContent = 'Se interrumpió el vídeo. Pulsa «Reintentar vídeo» antes de guardarlo.';
        status.hidden = false;
      },
    };
  }

  function reset() {
    if (savingClip) return;
    FormaReplay.reset();
    configureTargets();
    show('setup');
  }

  let routines;
  let cloud;
  let profile;
  const customExercises = FormaCustomExercises.createStore(globalThis.localStorage);
  let exerciseCreator;

  function askCustomConfirm(title, text, action, onAccept, danger = false) {
    const dialog = byId('workoutConfirm');
    byId('workoutConfirmTitle').textContent = title;
    byId('workoutConfirmText').textContent = text;
    const commentWrap = byId('workoutCommentWrap');
    if (commentWrap) commentWrap.hidden = true;
    const accept = byId('workoutAccept');
    accept.textContent = action;
    accept.className = danger ? 'workout-red' : 'workout-blue';
    accept.onclick = () => {
      dialog.close();
      onAccept();
    };
    dialog.showModal();
  }

  function requestDeleteCustomExercise(exercise) {
    if (!exercise?.id) return;
    const refs = routines?.store?.countExerciseReferences?.(exercise.id) ?? { activeSession: false, routineCount: 0, emptiedRoutines: 0 };
    if (refs.activeSession) {
      askCustomConfirm(
        'Ejercicio en uso',
        'Finaliza o descarta el entrenamiento en curso antes de eliminar «' + exercise.name + '».',
        'Entendido',
        () => {},
        false
      );
      return;
    }
    const routineNotice = refs.routineCount
      ? ' También se quitará de ' + refs.routineCount + (refs.routineCount === 1 ? ' rutina' : ' rutinas') +
        (refs.emptiedRoutines ? ' (y se eliminarán las que queden vacías)' : '') + '.'
      : '';
    askCustomConfirm(
      '¿Eliminar ejercicio?',
      '«' + exercise.name + '» se eliminará de tu catálogo personal.' + routineNotice,
      'Continuar',
      () => {
        askCustomConfirm(
          '¿Confirmas que quieres eliminarlo?',
          'Esta acción eliminará «' + exercise.name + '» de forma permanente y no se puede deshacer.',
          'Sí, eliminar',
          async () => {
            if (routines?.store?.removeExerciseReferences) {
              const refRes = await routines.store.commit(routines.store.removeExerciseReferences(exercise.id));
              if (!refRes.ok) {
                askCustomConfirm('No se pudo eliminar', refRes.error, 'Entendido', () => {}, false);
                return;
              }
            }
            const res = await customExercises.commit(customExercises.remove(exercise.id));
            if (!res.ok) {
              askCustomConfirm('No se pudo eliminar', res.error, 'Entendido', () => {}, false);
              return;
            }
            if (byId('exercise').value === exercise.id) {
              byId('exercise').value = 'bench';
              selectExercise();
            }
            picker.forget(exercise.id);
            picker.refresh();
            routines?.onExerciseDeleted?.(exercise.id);
            const status = byId('routinesStatus');
            if (status && !byId('routinesView').hidden) {
              status.textContent = 'Ejercicio «' + exercise.name + '» eliminado.';
              status.hidden = false;
            }
          },
          true
        );
      },
      true
    );
  }

  const picker = FormaPicker(() => {
    selectExercise();
    routines?.clearActiveItem();
  }, {
    onCreateExercise: opts => exerciseCreator?.open(opts),
    onDeleteExercise: requestDeleteCustomExercise,
  });
  exerciseCreator = FormaCustomExercises.mountCreator({
    store: customExercises,
    onSaved() {
      picker.refresh();
    },
    onRequestDelete: requestDeleteCustomExercise,
  });
  const newCustomExerciseBtn = byId('newCustomExercise');
  if (newCustomExerciseBtn) {
    newCustomExerciseBtn.onclick = () => exerciseCreator.open({
      onCreated(exercise) {
        const status = byId('routinesStatus');
        if (status) {
          status.textContent = 'Ejercicio «' + exercise.name + '» creado y disponible en tu catálogo.';
          status.hidden = false;
        }
      },
    });
  }

  function applyRoutineItem(item) {
    const details = exercises[item.exercise];
    if (!details) return;
    byId('exercise').value = item.exercise;
    selectExercise();
    const goalRadio = document.querySelector('input[name="goal"][value="' + item.goal + '"]');
    if (goalRadio) goalRadio.checked = true;
    guide();
    byId('kg').value = number(item.kg);
    weights.set(item.exercise, byId('kg').value);
    if (details.load === 'system') {
      byId('bodyKg').value = item.bodyKg > 0 ? number(item.bodyKg) : '';
    }
    if (details.load === 'pulley') {
      byId('pulleyRatio').value = String(item.ratio || 0);
    }
    FormaSeries.refreshHistory();
    error('');
  }
  function updateRoutineChrome() {
    profile?.refresh();
  }

  for (const btn of navButtons) {
    btn.onclick = () => switchTab(btn.dataset.tab);
  }
  function configureTargets(preferred) {
    const field = byId('targetSet');
    const exercise = byId('exercise').value;
    targets = routines?.targets(exercise) ?? [];
    byId('cameraTarget').hidden = !routines?.active();
    field.replaceChildren(...targets.map(t => new Option('Ejercicio ' + t.position + ' · Serie ' + t.number +
      (t.done ? ' · Hecha' : '') + ' · ' + (t.kg || '0') + ' kg', t.rowId)));
    field.add(new Option('Sin vincular al entrenamiento', ''));
    field.value = preferred || targets.find(t => !t.done)?.rowId || '';
    byId('targetHint').textContent = targets.length ?
      'La grabación vincula las métricas automáticamente. Podrás guardar el vídeo al terminar. Las demos son temporales.' :
      'No hay series disponibles para este ejercicio. Puedes añadir una desde el entrenamiento.';
    field.onchange = () => {
      const t = targets.find(t => t.rowId === field.value);
      if (!t) return;
      byId('kg').value = t.kg;
      byId('bodyKg').value = t.bodyKg ? number(t.bodyKg) : '';
      byId('pulleyRatio').value = String(t.ratio || 0);
      document.querySelector('input[name="goal"][value="' + t.goal + '"]').checked = true;
      guide();
      FormaSeries.refreshHistory();
    };
    if (field.value) field.onchange();
  }

  function beforeExit() {
    if (savingClip || session?.finishing) return false;
    if (session?.running) {
      const dialog = byId('workoutConfirm');
      byId('workoutConfirmTitle').textContent = 'Hay una serie en curso';
      byId('workoutConfirmText').textContent = 'Finaliza la serie para revisar el análisis y elegir si guardas el vídeo antes de salir.';
      byId('workoutCommentWrap').hidden = true;
      const accept = byId('workoutAccept');
      accept.textContent = 'Finalizar serie';
      accept.className = 'workout-blue';
      accept.onclick = () => { dialog.close(); finish(); };
      dialog.showModal();
      return false;
    }
    if (session) interrupt(session, '');
    return true;
  }

  function returnToWorkout(rowId) {
    if (!beforeExit()) return;
    switchTab('routines');
    routines.openActive(rowId);
  }
  byId('openAnalysis').onclick = () => {
    if (session || savingClip || !beforeExit()) return;
    if (!byId('summary').hidden) FormaReplay.reset();
    configureTargets();
    show('setup');
  };
  byId('homeRoutines').onclick = () => switchTab('routines');
  byId('returnWorkout').onclick = () => returnToWorkout(byId('summary').hidden ? null : linkedRow);
  document.querySelector('.goals').onchange = () => {
    if (exercises[selected].hold || exercises[selected].observe) guide();
    FormaSeries.refreshHistory();
  };
  byId('guide').onclick = () => byId('instructions').showModal();
  byId('dismiss').onclick = () => byId('instructions').close();
  byId('less').onclick = () => changeWeight(-2.5);
  byId('more').onclick = () => changeWeight(2.5);
  byId('start').onclick = () => start(false);
  byId('demo').onclick = () => start(true);
  byId('cancel').onclick = () => interrupt(session, '');
  byId('flip').onclick = () => {
    session.facing = session.facing === 'environment' ? 'user' : 'environment';
    preview(session);
  };
  byId('record').onclick = () => beginSeries(session);
  byId('stop').onclick = () => finish();
  byId('again').onclick = reset;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session && !session.demo) interrupt(session, 'Cámara cerrada al salir de la app.');
    if (!document.hidden && !byId('homeView').hidden) routines?.refreshWeek();
  });
  window.addEventListener('pagehide', () => interrupt(session, 'Sesión interrumpida.'));
  selectExercise();
  let storageReady = true;
  let trainingStorage;
  if (native) {
    const home = byId('homeView');
    home.hidden = true;
    document.body.inert = true;
    try {
      trainingStorage = await FormaRoutines.prepareStorage();
      customExercises.useStorage(trainingStorage);
    } catch {
      // Evita crear otro historial vacío si la base de datos no se pudo abrir.
      storageReady = false;
      byId('navRoutines').disabled = true;
      const issue = byId('storageIssue');
      for (const child of home.children) child.hidden = child.id !== 'homeTitle';
      issue.hidden = false;
      byId('retryStorage').onclick = () => location.reload();
    } finally {
      home.hidden = false;
      document.body.inert = false;
    }
  }
  if (storageReady) routines = FormaRoutines.mount({
    picker,
    onApply: applyRoutineItem,
    onAnalyze(item, rowId) {
      applyRoutineItem(item);
      configureTargets(rowId);
      show('setup');
    },
    beforeExit,
    onReturn() { switchTab('routines'); },
    onFinished(saved) {
      switchTab(saved ? 'home' : 'routines');
      if (saved && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        byId('homeView').animate([{ opacity: 0, transform: 'translateY(-14px)' },
          { opacity: 1, transform: 'none' }], { duration: 360, easing: 'ease-out' });
      }
    },
    onChange: updateRoutineChrome,
    exercises,
  });
  let socialLoginHandle = null;
  let initializedGoogleKey = '';
  async function getSocialLoginPlugin() {
    if (!native) return null;
    if (!socialLoginHandle) {
      try {
        const { registerPlugin } = await import('./vendor/capacitor.js');
        const plugin = registerPlugin('SocialLogin');
        // El Proxy de registerPlugin intercepta `.then`; devolverlo desde un async/Promise cuelga el await.
        socialLoginHandle = {
          initialize: opts => plugin.initialize(opts),
          login: opts => plugin.login(opts),
          logout: opts => plugin.logout(opts),
        };
      } catch {
        return null;
      }
    }
    return socialLoginHandle;
  }
  async function ensureGoogleSocialLogin({ webClientId, iosClientId, platform }) {
    const plugin = await getSocialLoginPlugin();
    if (!plugin) throw new Error('Plugin nativo de Google no disponible en esta compilación.');
    const key = [platform, webClientId || '', iosClientId || ''].join('|');
    if (initializedGoogleKey !== key) {
      const google = {
        mode: 'online',
        ...(platform === 'ios'
          ? {
            iOSClientId: iosClientId,
            ...(webClientId ? { iOSServerClientId: webClientId } : {}),
          }
          : {
            webClientId,
            skipAuthOnlyAuthorizationAfterSignIn: true,
          }),
      };
      await plugin.initialize({ google });
      initializedGoogleKey = key;
    }
    return plugin;
  }

  cloud = FormaCloud.createClient({
    config: () => globalThis.FormaSupabaseConfig,
    routinesStore: routines?.store,
    seriesApi: FormaSeries,
    nativeGoogleSignIn: native ? async ({ webClientId, iosClientId, nonce, platform }) => {
      const plugin = await ensureGoogleSocialLogin({ webClientId, iosClientId, platform });
      // En Android con BridgeActivity estándar no se pasa `scopes` (email y profile vienen por defecto).
      const res = await plugin.login({
        provider: 'google',
        options: { nonce },
      });
      return {
        idToken: res?.result?.idToken || '',
        accessToken: res?.result?.accessToken?.token || '',
      };
    } : null,
    nativeGoogleSignOut: native ? async () => {
      const cfg = globalThis.FormaSupabaseConfig || {};
      const currentPlatform = Capacitor.getPlatform();
      if (currentPlatform === 'ios' ? !cfg.googleIosClientId : !cfg.googleWebClientId) return;
      const plugin = await ensureGoogleSocialLogin({
        webClientId: cfg.googleWebClientId,
        iosClientId: cfg.googleIosClientId,
        platform: currentPlatform,
      });
      await plugin.logout({ provider: 'google' });
    } : null,
    onRemoteChange() {
      routines?.reloadAll();
      FormaSeries.refreshHistory();
    },
  });
  cloud.attachLifecycle();
  profile = FormaProfile.mount({ cloud });
  if (!native && typeof location !== 'undefined' && (location.search.includes('code=') || location.hash.includes('access_token=') || location.search.includes('error='))) {
    cloud.handleAuthCallback(location.href).then(res => {
      if (res.handled && typeof history !== 'undefined') {
        history.replaceState(null, '', location.pathname);
        show('profileView');
      }
    });
  } else if (cloud.getSession()) {
    cloud.sync({ reason: 'startup' });
  }
  if (native) {
    // Android conserva el contraste de las barras del arranque al cambiar de tema.
    import('./vendor/capacitor.js').then(({ SystemBars, SystemBarsStyle, registerPlugin }) => {
      const app = registerPlugin('App');
      app.addListener('appUrlOpen', ({ url }) => {
        if (!url) return;
        cloud.handleAuthCallback(url).then(res => {
          if (res.handled) show('profileView');
        });
      });
      app.addListener('appStateChange', ({ isActive }) => {
        if (isActive && cloud.getSession()) cloud.scheduleSync(150, 'resume');
      });
      if (Capacitor.getPlatform() === 'android') {
        if (trainingStorage) {
          import('./training-restore.mjs').then(({ offerRestore }) =>
            offerRestore({ fs: registerPlugin('Filesystem'), storage: trainingStorage, cloud, routines })
          ).catch(() => {
            const notice = byId('workoutResult');
            notice.hidden = false;
            notice.textContent = 'No se pudo leer la copia de entrenamiento del dispositivo.';
          });
        }
        app.addListener('backButton', ({ canGoBack }) => {
          const modal = document.activeElement?.closest('dialog[open]') || document.querySelector('dialog[open]');
          if (modal) modal.close();
          else if (!byId('routinesView').hidden && byId('routinesSection').hidden) routines?.back();
          else if (!byId('setup').hidden) switchTab('home');
          else if (canGoBack) history.back();
          else app.minimizeApp();
        });
      }
      const dark = window.matchMedia('(prefers-color-scheme: dark)');
      const syncBars = () => {
        const style = dark.matches ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
        SystemBars.setStyle({ style }).catch(console.warn);
      };
      dark.addEventListener('change', syncBars);
      syncBars();
    }).catch(console.warn);
  }
  if (!native && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => console.warn('Modo sin conexión no disponible.'));
  }
})();
