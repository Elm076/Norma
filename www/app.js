(() => {
  const { Analyzer, exercises } = FormaMotion;
  const { Capture, canRecord, native } = FormaCapture;
  const byId = id => document.getElementById(id);
  const number = value => String(value).replace('.', ',');
  const sections = ['setup', 'live', 'summary'];
  let session;
  let replayUrl;

  function show(section) {
    for (const id of sections) byId(id).hidden = id !== section;
    byId('helpButton').hidden = section === 'live';
    byId('cancel').hidden = section !== 'live';
    window.scrollTo(0, 0);
  }

  function error(message) {
    byId('error').hidden = !message;
    byId('error').textContent = message;
  }

  function selectExercise() {
    const exercise = byId('exercise').value;
    const bench = exercise === 'bench';
    const details = exercises[exercise];
    byId('view').textContent = details.view;
    byId('benchPose').style.display = bench ? '' : 'none';
    byId('squatPose').style.display = bench ? 'none' : '';
    document.querySelector('.photo').classList.toggle('squat', !bench);
    for (const i of [0, 1]) {
      byId('goal' + i).textContent = details.goals[i];
      byId('variant' + i).textContent = details.variants[i];
      const muscle = bench ? ['chest', 'triceps'][i] : ['quads', 'glutes'][i];
      byId('muscle' + i).setAttribute('href', '#' + muscle);
    }
    byId('setupHeading').textContent = details.name;
    byId('setupHint').textContent = details.setup;
    byId('criteria').textContent = bench
      ? 'Comparamos la distancia entre muñecas con la anchura de hombros. Para pectoral usamos de 1,25 a 2 veces esa anchura y para tríceps de 0,78 a 1,24. También observamos el ángulo de los codos y el desnivel de las manos.'
      : 'Comparamos la inclinación del tronco y la tibia en la parte baja. Para cuádriceps buscamos una diferencia de hasta 5° y para glúteos de 10° o más. También observamos el ángulo de la rodilla.';
    error('');
  }

  function weight() {
    const value = byId('kg').value.trim().replace(',', '.');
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
    const ratio = Math.round(value * 100) / 100;
    return exercise === 'bench' ? number(ratio.toFixed(2)) + '×' : Math.round(value) + '°';
  }

  function variantLabel(s, rep) {
    if (rep.variant === null) return 'Fuera de las dos referencias';
    return s.details.variants[rep.variant] + ' · ' + s.details.goals[rep.variant];
  }

  function setHint(title, message, warning = false) {
    if (byId('phase').textContent !== title) byId('phase').textContent = title;
    if (byId('hint').textContent !== message) byId('hint').textContent = message;
    document.querySelector('.feedback').classList.toggle('warn', warning);
  }

  function displaySample(s, sample) {
    byId('angle').textContent = sample ? Math.round(sample.angle) + '°' : '—';
    byId('metric').textContent = sample ? metricLabel(s.exercise, sample.metric) : '—';
    for (const i of [0, 1]) {
      const moment = sample?.moments?.[i];
      byId('meter' + i).value = moment ?? 0;
      byId('moment' + i).textContent = moment == null ? '—' : Math.round(moment) + ' N·m';
    }
  }

  function analyze(s, frame, time) {
    const { sample, phase, hint, rep } = s.coach.update(frame, time);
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
      s.resultUntil = time + 1600;
      setHint('Rep. ' + rep.number + ' · ' + variantLabel(s, rep),
        rep.notes[0] || 'Coincide con tu objetivo.', !!rep.notes.length);
    } else if (!sample || time > s.resultUntil) {
      setHint(phase, hint, !sample || (sample.angle < 125 && hint !== 'Seguimiento activo'));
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
    s.coach = new Analyzer(s.exercise, s.goal, s.kg);
    s.running = true;
    s.started = performance.now();
    s.overlay.clearTrails();
    byId('cancel').hidden = true;
    byId('record').hidden = true;
    byId('flip').hidden = true;
    byId('stop').hidden = false;
    byId('clock').hidden = false;
    const recording = !s.demo && s.capture.startRecording();
    byId('status').classList.toggle('recording', recording);
    byId('status').textContent = s.demo ? 'Demo' : recording ? 'Grabando' : 'En directo';
    byId('liveNote').textContent = s.demo ? 'Simulación de 3 repeticiones' :
      recording ? 'Vídeo sin audio · Máximo 3 min' : 'Grabación no disponible. Análisis en directo sin guardar vídeo.';
    setHint('Serie iniciada', 'Empieza en la posición superior.');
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
    const s = {
      exercise, goal, kg, demo, details, facing: 'environment',
      overlay: new FormaOverlay(byId('skeleton'), exercise, demo),
      coach: new Analyzer(exercise, goal, kg),
      resultUntil: 0, running: false, finishing: false,
    };
    session = s;
    show('live');
    byId('liveTitle').textContent = details.name;
    byId('sessionInfo').textContent = [details.goals[goal], details.variants[goal], number(kg) + ' kg'].join(' · ');
    byId('angleName').textContent = details.joint;
    byId('metricName').textContent = details.metric;
    byId('loadPanel').hidden = !kg;
    for (const i of [0, 1]) {
      byId('joint' + i).textContent = details.moments[i];
      byId('meter' + i).max = Math.max(1, kg * 9.81 / 2 * 0.6);
    }
    byId('status').textContent = 'Vista previa';
    byId('status').classList.remove('recording');
    byId('count').textContent = '0';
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
    byId('score').textContent = matches + ' de ' + reps.length;
    byId('verdict').textContent = reps.length
      ? 'Repeticiones dentro de la referencia para ' + s.details.goals[s.goal].toLowerCase() + '.'
      : 'Sin repeticiones completas. Revisa el encuadre y empieza arriba.';
    const list = byId('repList');
    list.replaceChildren();
    if (!reps.length) list.textContent = s.details.setup;
    for (const rep of reps) {
      const row = document.createElement('div');
      row.className = rep.notes.length ? 'rep warn' : 'rep';
      const title = document.createElement('b');
      title.textContent = 'Rep. ' + rep.number + (rep.notes.length ? ' · Revisar' : ' · En objetivo');
      const variant = document.createElement('p');
      variant.textContent = variantLabel(s, rep);
      const detail = document.createElement('small');
      detail.textContent = s.details.joint + ' mín. ' + Math.round(rep.angle) + '° · ' +
        s.details.metric + ' ' + metricLabel(s.exercise, rep.metric) + ' · ' +
        number(rep.duration.toFixed(1)) + ' s';
      row.append(title, variant, detail);
      if (rep.peaks) {
        const loads = document.createElement('small');
        loads.textContent = 'Picos estimados por lado · ' + rep.peaks.map((moment, i) =>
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
    const video = await s.capture?.close();
    session = null;
    showResults(s);
    byId('replay').hidden = !video;
    byId('download').hidden = !video || native;
    if (video) {
      replayUrl = URL.createObjectURL(video);
      byId('replay').src = replayUrl;
      byId('download').href = replayUrl;
      byId('download').download = 'forma-' + Date.now() + (video.type.includes('mp4') ? '.mp4' : '.webm');
    }
    const videoHint = native ? 'La reproducción está disponible hasta iniciar otra serie.' :
      'Descarga el vídeo antes de iniciar otra serie.';
    const note = video ? videoHint :
      s.demo ? 'Movimiento simulado con cambio de variante en la segunda repetición.' : 'No se generó un vídeo.';
    byId('videoNote').textContent = [message, note].filter(Boolean).join(' ');
    show('summary');
  }

  function reset() {
    if (replayUrl) {
      byId('replay').pause();
      byId('replay').removeAttribute('src');
      byId('replay').load();
      byId('download').removeAttribute('href');
      URL.revokeObjectURL(replayUrl);
      replayUrl = null;
    }
    show('setup');
  }

  byId('exercise').onchange = selectExercise;
  byId('helpButton').onclick = byId('guide').onclick = () => byId('instructions').showModal();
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
  });
  window.addEventListener('pagehide', () => interrupt(session, 'Sesión interrumpida.'));
  selectExercise();
  if (native) {
    // Android conserva el contraste de las barras del arranque al cambiar de tema.
    import('./vendor/capacitor.js').then(({ SystemBars, SystemBarsStyle }) => {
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
