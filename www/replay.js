globalThis.FormaReplay = (() => {
  const el = id => document.getElementById(id);
  const player = el('replay');
  const save = el('saveVideo');
  const retry = el('retryVideo');
  const download = el('download');
  const note = el('videoNote');
  let current;
  let plugins;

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
        const file = { path: 'Forma/' + name, directory: 'DOCUMENTS' };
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
      await share.share({ files: [uri], title: 'Forma', dialogTitle: 'Guardar vídeo anotado' });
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
      const best = peak === timeline.maximum;
      if (best) button.className = 'best';
      button.textContent = 'Rep. ' + peak.rep + ' · ' + FormaVideo.stamp(peak.time);
      const value = document.createElement('strong');
      value.textContent = peak.acceleration.toFixed(2).replace('.', ',') + ' m/s²';
      if (best) value.textContent += ' · Máx.';
      button.append(value);
      button.onclick = () => {
        player.currentTime = Math.max(0, peak.time / 1000 - 0.4);
        player.play().catch(() => {});
      };
      list.append(button);
    }
  }

  function ready(item, video, timeline) {
    const url = URL.createObjectURL(video);
    item.url = url;
    player.src = url;
    player.hidden = false;
    showPeaks(timeline);
    const name = 'forma-' + Date.now() + (video.type.includes('mp4') ? '.mp4' : '.webm');
    if (FormaCapture.native) {
      save.hidden = save.disabled = false;
      save.textContent = 'Guardar vídeo anotado';
      save.onclick = () => saveNative(item, video, name);
    } else {
      download.href = url;
      download.download = name;
      download.hidden = false;
    }
    const tips = timeline?.peaks.length ? 'Pulsa un pico para verlo en el vídeo.' :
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
    note.textContent = 'Mantén Forma abierta. La preparación tarda aproximadamente lo que dura la serie.';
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
      note.textContent = 'Se interrumpió la preparación del vídeo. Tu análisis sigue disponible.';
      retry.hidden = false;
      retry.onclick = () => compose(item, clip, timeline, duration);
    } finally {
      item.controller = null;
      if (current === item) status.hidden = canvas.hidden = true;
    }
  }

  function show(clip, timeline, duration, message) {
    const item = { message };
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
    save.onclick = retry.onclick = null;
    player.hidden = save.hidden = retry.hidden = download.hidden = true;
    el('renderStatus').hidden = el('renderCanvas').hidden = true;
    showPeaks(null);
  }

  const interrupt = () => current?.controller?.abort();
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('pagehide', interrupt);
  return { show, reset };
})();
