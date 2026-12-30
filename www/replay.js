globalThis.FormaReplay = (() => {
  const el = id => document.getElementById(id);
  const player = el('replay');
  const viewer = el('viewer');
  const seek = el('seek');
  const save = el('saveVideo');
  const retry = el('retryVideo');
  const download = el('download');
  const note = el('videoNote');
  let current;
  let plugins;

  // Los controles quedan fuera de la imagen para no tapar las métricas.
  function bindPlayer(viewer, getItem, note) {
    const player = viewer.querySelector('video');
    const toggle = viewer.querySelector('.togglePlay');
    const seek = viewer.querySelector('.seek');
    const rates = viewer.querySelectorAll('[data-rate]');
    const expand = viewer.querySelector('.expandReplay');

    function syncPlay() {
      toggle.setAttribute('aria-label', player.paused ? 'Reproducir' : 'Pausar');
      toggle.querySelector('use').setAttribute('href', player.paused ? '#play' : '#pause');
    }

    function syncPosition() {
      const current = getItem();
      if (!current) return;
      const time = player.currentTime;
      // Algunos contenedores WebM no declaran la duración al abrir el archivo.
      seek.max = Number.isFinite(player.duration) && player.duration > 0 ? player.duration : current.seconds;
      seek.value = time;
      seek.setAttribute('aria-valuetext', FormaVideo.stamp(time * 1000));
      const active = current.markers.findLast(button => Number(button.dataset.time) <= time);
      if (active !== current.active) {
        current.active?.removeAttribute('aria-current');
        active?.setAttribute('aria-current', 'true');
        current.active = active;
      }
    }

    function syncRate() {
      for (const button of rates) {
        button.setAttribute('aria-pressed', String(Number(button.dataset.rate) === player.playbackRate));
      }
    }

    function play() {
      player.play().catch(error => {
        if (error.name === 'AbortError') return;
        note.hidden = false;
        note.textContent = 'No se pudo reproducir el vídeo en este dispositivo.';
      });
    }

    toggle.onclick = player.onclick = () => player.paused ? play() : player.pause();
    player.onplay = player.onpause = syncPlay;
    player.ontimeupdate = player.onseeked = player.ondurationchange = syncPosition;
    seek.oninput = () => { player.currentTime = seek.valueAsNumber; };
    for (const button of rates) button.onclick = () => { player.playbackRate = Number(button.dataset.rate); };
    player.onratechange = syncRate;

    const fullViewer = document.fullscreenEnabled && viewer.requestFullscreen;
    expand.hidden = !fullViewer && !player.webkitEnterFullscreen;
    expand.onclick = async () => {
      try {
        if (document.fullscreenElement === viewer) await document.exitFullscreen();
        else if (fullViewer) await viewer.requestFullscreen();
        else player.webkitEnterFullscreen();
      } catch {
        note.hidden = false;
        note.textContent = 'Pantalla completa no disponible en este dispositivo.';
      }
    };
    viewer.addEventListener('fullscreenchange', () => {
      expand.setAttribute('aria-label', document.fullscreenElement === viewer ? 'Salir de pantalla completa' : 'Pantalla completa');
    });

    return { syncPlay, syncPosition, syncRate, play };
  }

  const template = viewer.cloneNode(true);
  for (const element of [template, ...template.querySelectorAll('[id]')]) element.removeAttribute('id');
  const { syncPlay, syncPosition, syncRate, play } = bindPlayer(viewer, () => current?.url && current, note);

  function savedPlayer(duration, message) {
    const panel = template.cloneNode(true);
    panel.classList.add('set-player');
    const video = panel.querySelector('video');
    video.classList.add('set-video');
    video.hidden = false;
    const item = { seconds: duration / 1000, markers: [] };
    const controls = bindPlayer(panel, () => item, message);
    return { panel, video, play: controls.play };
  }

  function base64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // Acota la memoria del puente nativo incluso en series de tres minutos.
  async function write(fs, file, clip) {
    const size = 512 * 1024;
    try {
      for (let offset = 0; offset < clip.size; offset += size) {
        const data = await base64(clip.slice(offset, offset + size));
        if (!offset) await fs.writeFile({ ...file, data, recursive: true });
        else await fs.appendFile({ ...file, data });
      }
    } catch (error) {
      await fs.deleteFile(file).catch(() => {});
      throw error;
    }
  }

  async function saveNative(item, video, name) {
    save.disabled = true;
    save.textContent = 'Guardando…';
    try {
      if (!plugins) {
        const { registerPlugin } = await import('./vendor/capacitor.js');
        plugins = { fs: registerPlugin('Filesystem'), share: registerPlugin('Share') };
      }
      const { fs, share } = plugins;
      if (Capacitor.getPlatform() === 'android') {
        const file = { path: 'Norma/' + name, directory: 'DOCUMENTS' };
        try {
          await write(fs, file, video);
          if (current === item) {
            save.textContent = 'Vídeo guardado';
            note.textContent = 'Guardado en Documentos/' + file.path;
          }
          return;
        } catch {
          // En equipos sin acceso a Documentos se usa el selector del sistema.
        }
      }
      const file = { path: name, directory: 'CACHE' };
      await write(fs, file, video);
      item.temp = file;
      if (current !== item) {
        await fs.deleteFile(file);
        return;
      }
      const { uri } = await fs.getUri(file);
      if (current === item) note.textContent = 'Elige dónde guardar el vídeo en el menú del sistema.';
      await share.share({ files: [uri], title: 'Norma', dialogTitle: 'Guardar vídeo anotado' });
      if (current === item) note.textContent = 'Vídeo enviado al destino elegido.';
    } catch {
      if (current === item) note.textContent = 'Guardado cancelado o no disponible. Puedes volver a intentarlo.';
    }
    if (current === item) {
      save.textContent = 'Guardar vídeo anotado';
      save.disabled = false;
    }
  }

  function showPeaks(timeline) {
    const list = el('peakList');
    list.replaceChildren();
    el('videoPeaks').hidden = !timeline?.peaks.length;
    for (const peak of timeline?.peaks ?? []) {
      const button = document.createElement('button');
      button.dataset.time = peak.time / 1000;
      const best = peak === timeline.maximum;
      if (best) button.className = 'best';
      button.textContent = 'Rep. ' + peak.rep + ' · ' + FormaVideo.stamp(peak.time);
      const value = document.createElement('strong');
      value.textContent = peak.acceleration.toFixed(2).replace('.', ',') + ' m/s²';
      if (best) value.textContent += ' · Máx.';
      button.append(value);
      const details = document.createElement('small');
      details.textContent = peak.speed.toFixed(2).replace('.', ',') + ' m/s';
      if (Number.isFinite(peak.force)) details.textContent += ' · ' + Math.round(peak.force) + ' N';
      button.append(details);
      button.onclick = () => {
        viewer.scrollIntoView({ block: 'nearest' });
        player.currentTime = Math.max(0, peak.time / 1000 - 0.4);
        play();
      };
      list.append(button);
    }
    return Array.from(list.children);
  }

  function ready(item, video, timeline) {
    const url = URL.createObjectURL(video);
    item.url = url;
    player.src = url;
    viewer.hidden = player.hidden = false;
    item.markers = showPeaks(timeline);
    item.ready?.(video);
    syncPosition();
    const name = 'norma-' + Date.now() + (video.type.includes('mp4') ? '.mp4' : '.webm');
    if (FormaCapture.native) {
      save.hidden = save.disabled = false;
      save.textContent = item.ready ? 'Exportar una copia del vídeo' : 'Guardar vídeo anotado';
      save.onclick = () => saveNative(item, video, name);
    } else {
      download.href = url;
      download.download = name;
      download.hidden = false;
    }
    const tips = timeline?.peaks.length ? 'Cada tarjeta muestra los valores en el instante del pico. Púlsala para revisar el movimiento.' :
      timeline ? 'Sin picos concéntricos válidos en esta serie.' : '';
    note.textContent = [item.message, tips, 'Guarda el vídeo antes de iniciar otra serie.'].filter(Boolean).join(' ');
  }

  async function compose(item, clip, timeline, duration) {
    const controller = new AbortController();
    item.controller = controller;
    const canvas = el('renderCanvas');
    const status = el('renderStatus');
    retry.hidden = true;
    retry.onclick = null;
    status.hidden = canvas.hidden = false;
    note.textContent = 'Mantén Norma abierta. La preparación tarda aproximadamente lo que dura la serie.';
    const progress = percent => {
      el('renderLabel').textContent = 'Preparando vídeo · ' + percent + ' %';
      el('renderProgress').value = percent;
    };
    progress(0);
    try {
      const video = await FormaVideo.render(clip, timeline, canvas, duration, controller.signal, progress);
      if (current === item && !controller.signal.aborted) ready(item, video, timeline);
    } catch {
      if (current !== item) return;
      item.failed?.();
      note.textContent = 'Se interrumpió la preparación del vídeo. Tu análisis sigue disponible.';
      retry.hidden = false;
      retry.onclick = () => compose(item, clip, timeline, duration);
    } finally {
      item.controller = null;
      if (current === item) status.hidden = canvas.hidden = true;
    }
  }

  function show(clip, timeline, duration, message, handlers) {
    const item = { message, seconds: duration / 1000, ...handlers };
    current = item;
    el('videoPanel').hidden = !clip;
    if (!clip) {
      note.textContent = message;
      return;
    }
    if (timeline) compose(item, clip, timeline, duration);
    else ready(item, clip, null);
  }

  function reset() {
    const item = current;
    current = null;
    item?.controller?.abort();
    if (item?.temp) plugins.fs.deleteFile(item.temp).catch(() => {});
    if (item?.url) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(item.url);
    }
    download.removeAttribute('href');
    el('attachVideo').onclick = null;
    el('attachVideo').hidden = el('clipStatus').hidden = true;
    save.onclick = retry.onclick = null;
    viewer.hidden = player.hidden = save.hidden = retry.hidden = download.hidden = true;
    seek.value = 0;
    player.playbackRate = 1;
    syncPlay();
    syncRate();
    el('renderStatus').hidden = el('renderCanvas').hidden = true;
    showPeaks(null);
  }

  const interrupt = () => current?.controller?.abort();
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('pagehide', interrupt);
  return { show, reset, savedPlayer };
})();
