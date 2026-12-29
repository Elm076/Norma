// Tiempos en ms desde el comienzo de la grabación. Solo existen mientras
// se genera el vídeo, separados de los resúmenes guardados en el historial.
globalThis.FormaVideo = (() => {
  const format = (v, digits = 2) => v.toFixed(digits).replace('.', ',');
  function stamp(time) {
    const ticks = Math.round(time / 10);
    return Math.floor(ticks / 6000) + ':' + format(ticks % 6000 / 100).padStart(5, '0');
  }

  class Timeline {
    constructor(origin) {
      this.origin = origin;
      this.parts = [];
      this.peaks = [];
    }

    add(rep, { phase, start, end, samples }) {
      const values = samples.map(p => ({ ...p, time: p.time - this.origin }));
      this.parts.push({ rep, phase, start: start - this.origin, end: end - this.origin, values });
      if (phase !== 'concentric' || !values.length) return;
      const best = values.reduce((a, b) => b.acceleration > a.acceleration ? b : a);
      const peak = { rep, time: best.time, acceleration: best.acceleration };
      this.peaks.push(peak);
      if (!this.maximum || peak.acceleration > this.maximum.acceleration) this.maximum = peak;
    }

    at(time) {
      const part = this.parts.find(p => time >= p.start && time <= p.end);
      const peak = this.peaks.findLast(p => p.time <= time && time - p.time < 900);
      const data = { peak, maximum: !!peak && peak === this.maximum };
      if (!part) return data;
      const { phase, rep, values } = part;
      Object.assign(data, { phase, rep });
      // Interpolación dentro del intervalo validado de una sola fase.
      const i = values.findIndex(p => p.time >= time);
      if (i < 0 || time < values[0].time) return data;
      const b = values[i], a = time === b.time ? b : values[i - 1];
      const dt = b.time - a.time;
      if (dt > 210) return data;
      const mix = key => dt ? a[key] + (b[key] - a[key]) * (time - a.time) / dt : a[key];
      data.speed = mix('speed');
      if (phase === 'concentric' && Number.isFinite(a.force) && Number.isFinite(b.force)) data.force = mix('force');
      return data;
    }
  }

  function canRecord() {
    return typeof MediaRecorder !== 'undefined' && !!globalThis.HTMLCanvasElement?.prototype.captureStream;
  }

  // Los datos se sitúan en bandas fuera de la toma, sin ocultar articulaciones.
  function surface(canvas, width, height, header, footer) {
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const w = Math.round(width * scale / 2) * 2;
    const h = Math.round(height * scale / 2) * 2;
    const unit = w / (w > h ? 850 : 700);
    const top = header ? Math.round(32 * unit) * 2 : 0;
    const bottom = footer ? Math.round(52 * unit) * 2 : 0;
    canvas.width = w;
    canvas.height = h + top + bottom;
    return { ctx: canvas.getContext('2d', { alpha: false }), width: w, height: h, top, bottom, unit };
  }

  // Los dos codificadores solo reciben píxeles de canvas, nunca la pista de cámara.
  function record(canvas, onError) {
    const stream = canvas.captureStream(30);
    const release = () => stream.getTracks().forEach(track => track.stop());
    const chunks = [];
    let recorder;
    try {
      const mimeType = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm']
        .find(type => MediaRecorder.isTypeSupported?.(type));
      recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: 4000000 });
      recorder.ondataavailable = event => {
        if (event.data.size) chunks.push(event.data);
      };
      const finished = new Promise(resolve => {
        recorder.onstop = () => resolve(chunks.length ?
          new Blob(chunks, { type: recorder.mimeType || chunks[0].type }) : null);
        recorder.onerror = () => {
          resolve(null);
          onError();
        };
      });
      recorder.start(1000);
      return async () => {
        let timeout;
        try {
          if (recorder.state === 'recording') recorder.stop();
          return await Promise.race([finished, new Promise(resolve => {
            timeout = setTimeout(() => resolve(null), 5000);
          })]);
        } finally {
          clearTimeout(timeout);
          release();
        }
      };
    } catch (error) {
      release();
      throw error;
    }
  }

  function camera(video, skeleton, mirrored, mode, onError) {
    const canvas = document.createElement('canvas');
    const view = surface(canvas, video.videoWidth, video.videoHeight, mode, false);
    const { ctx, width, height, top } = view;
    let last = -Infinity;
    function draw(time) {
      if (time - last < 30 || video.readyState < 2 || !video.videoWidth) return;
      last = time;
      const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
      const w = video.videoWidth * scale, h = video.videoHeight * scale;
      ctx.fillStyle = '#101713';
      ctx.fillRect(0, top, width, height);
      ctx.save();
      ctx.translate(width / 2, top + height / 2);
      if (mirrored) ctx.scale(-1, 1);
      ctx.drawImage(video, -w / 2, -h / 2, w, h);
      ctx.restore();
      // La vista frontal del esqueleto ya está invertida por FormaOverlay.
      if (skeleton.width === video.videoWidth && skeleton.height === video.videoHeight) {
        ctx.drawImage(skeleton, (width - w) / 2, top + (height - h) / 2, w, h);
      }
      if (mode) hud(view, time, { mode });
    }
    draw(0);
    return { draw, stop: record(canvas, onError) };
  }

  function hud({ ctx, width, height, unit, top, bottom }, time, data) {
    const w = width / unit;
    const dark = '#0d1b16', lime = '#c1f75d', white = '#f7fbf9', blue = '#63e8f4';
    const peak = data.peak;
    ctx.save();
    ctx.fillStyle = peak ? (data.maximum ? lime : blue) : dark;
    ctx.fillRect(0, 0, width, top);
    ctx.scale(unit, unit);
    function text(value, x, y, size, color, weight = 700) {
      ctx.fillStyle = color;
      ctx.font = weight + ' ' + size + 'px -apple-system, system-ui, sans-serif';
      ctx.fillText(value, x, y);
    }
    if (peak) {
      const label = data.maximum ? 'ACEL. MÁX. DE LA SERIE' : 'PICO DE ACELERACIÓN';
      text(label, 22, 41, 23, dark, 800);
      ctx.textAlign = 'right';
      text('R' + peak.rep + '  ·  ' + format(peak.acceleration) + ' m/s²  ·  ' + stamp(peak.time), w - 22, 41, 24, dark);
    } else {
      text('FORMA', 22, 42, 26, lime, 850);
      const phase = data.phase === 'concentric' ? 'Concéntrica' : 'Excéntrica';
      const label = data.rep ? 'Rep. ' + data.rep + '  ·  ' + phase : data.mode || '';
      text(label, 158, 42, 25, white);
      ctx.textAlign = 'right';
      text(stamp(time), w - 22, 42, 25, white);
    }
    if (bottom) {
      ctx.translate(0, (top + height) / unit);
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, w, bottom / unit);
      ctx.fillStyle = '#365445';
      ctx.fillRect(w / 2 - 1, 16, 2, 72);
      ctx.textAlign = 'center';
      for (const [x, label, value, units, digits, color] of [
        [w / 4, 'VELOCIDAD', data.speed, 'm/s', 2, blue],
        [3 * w / 4, 'FUERZA ESTIMADA', data.force, 'N', 0, lime],
      ]) {
        text(label, x, 32, 21, white);
        text((Number.isFinite(value) ? format(value, digits) : '—') + ' ' + units, x, 84, 44, color);
      }
    }
    ctx.restore();
  }

  // La repetición completa determina el instante del máximo. Reproduce el
  // primer pase (que ya lleva el esqueleto) y graba las métricas en sus píxeles.
  async function render(clip, timeline, canvas, duration, signal, progress) {
    const source = document.createElement('video');
    source.muted = true;
    source.playsInline = true;
    const url = URL.createObjectURL(clip);
    let view, stop, handle, timeout, abort, annotated;
    const useVideoClock = typeof source.requestVideoFrameCallback === 'function';
    try {
      await new Promise((resolve, reject) => {
        abort = () => reject(new DOMException('Cancelado', 'AbortError'));
        if (signal.aborted) return abort();
        signal.addEventListener('abort', abort, { once: true });
        const fail = () => reject(new Error('Se interrumpió la composición del vídeo.'));
        const watch = () => {
          clearTimeout(timeout);
          timeout = setTimeout(fail, 12000);
        };
        function paint(ms) {
          view.ctx.drawImage(source, 0, view.top, view.width, view.height);
          hud(view, ms, timeline.at(ms));
          progress(Math.min(99, Math.floor(100 * ms / duration)));
        }
        function next() {
          handle = useVideoClock ? source.requestVideoFrameCallback(frame) : requestAnimationFrame(frame);
        }
        function frame(now, metadata) {
          if (signal.aborted || source.ended) return;
          try {
            paint((metadata?.mediaTime ?? source.currentTime) * 1000);
            next();
          } catch (error) { reject(error); }
        }
        source.onerror = fail;
        source.ontimeupdate = watch;
        source.onended = () => stop ? resolve() : fail();
        source.onplaying = () => {
          if (stop) return;
          try {
            view = surface(canvas, source.videoWidth, source.videoHeight, true, true);
            paint(0);
            stop = record(canvas, fail);
            next();
          } catch (error) { reject(error); }
        };
        watch();
        source.src = url;
        source.play().catch(reject);
      });
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      if (handle != null) {
        if (useVideoClock) source.cancelVideoFrameCallback(handle);
        else cancelAnimationFrame(handle);
      }
      source.onplaying = source.ontimeupdate = source.onended = source.onerror = null;
      source.pause();
      source.removeAttribute('src');
      source.load();
      URL.revokeObjectURL(url);
      const finished = stop?.();
      canvas.width = canvas.height = 0;
      annotated = await finished;
    }
    if (signal.aborted) throw new DOMException('Cancelado', 'AbortError');
    if (!annotated?.size) throw new Error('No se pudo codificar el vídeo.');
    return annotated;
  }

  return { Timeline, canRecord, camera, render, stamp };
})();
