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
      const peak = { rep, ...best };
      this.peaks.push(peak);
      if (!this.maximum || peak.acceleration > this.maximum.acceleration) this.maximum = peak;
    }

    at(time, cadence = 0) {
      const part = this.parts.find(p => time >= p.start && time <= p.end);
      // La marca sigue visible hasta el siguiente pico, también al retroceder.
      const peak = this.peaks.findLast(p => p.time <= time);
      const data = { peak, maximum: !!peak && peak === this.maximum };
      if (!part) return data;
      const { phase, rep, values } = part;
      Object.assign(data, { phase, rep });
      // Interpolación dentro del intervalo validado de una sola fase.
      let i = values.findIndex(p => p.time >= time);
      if (i < 0 || time < values[0].time) return data;
      // Solo para dibujar. El pico y la primera muestra de cada tramo se
      // muestran de inmediato, sin arrastrar lecturas de otra fase o de un hueco.
      if (cadence) {
        let origin = Math.max(values[0].time, peak?.time ?? 0);
        for (let j = i; j > 0 && values[j].time > origin; j--) {
          if (values[j].time - values[j - 1].time > 210) {
            if (time < values[j].time) return data;
            origin = values[j].time;
            break;
          }
        }
        time = origin + Math.floor((time - origin) / cadence) * cadence;
        while (i > 0 && values[i - 1].time >= time) i--;
      }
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
    const unit = w / (w > h ? 800 : 700);
    const top = header ? Math.round(37 * unit) * 2 : 0;
    const bottom = footer ? Math.round(112 * unit) * 2 : 0;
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
      ctx.fillStyle = '#111214';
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

  const emerald = '#34d399', silver = '#d4d6dc', white = '#f5f5f7', muted = '#989ca6', ink = '#111214';
  const face = '-apple-system, BlinkMacSystemFont, "SF Pro Display", system-ui, sans-serif';

  function hud({ ctx, width, height, unit, top, bottom }, time, data) {
    const w = width / unit;
    const { peak, maximum } = data;
    const accent = maximum ? emerald : white;
    const text = (value, x, y, size, color, weight = 600, align = 'left') => {
      ctx.font = weight + ' ' + size + 'px ' + face;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(value, x, y);
    };
    const pill = (x, y, width, height, radius, color) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
      else ctx.rect(x, y, width, height);
      ctx.fillStyle = color;
      ctx.fill();
    };
    const icon = (path, x, y, color) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.lineWidth = 2.5;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.strokeStyle = color;
      ctx.stroke(new Path2D(path));
      ctx.restore();
    };

    // La cabecera mantiene la fase y el reloj visibles durante toda la toma.
    ctx.save();
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, width, top);
    ctx.scale(unit, unit);
    pill(24, 18, 36, 36, 10, white);
    ctx.save();
    ctx.translate(30, 24);
    ctx.scale(0.6, 0.6);
    ctx.fillStyle = ink;
    ctx.fill(new Path2D('M6 34V6h7.8l7 10.4-4.7 3.2-3-4.5V34H6Zm28-28v28h-7.8l-7-10.4 4.7-3.2 3 4.5V6H34Z'));
    ctx.restore();
    text('NORMA', 72, 45, 24, white, 700);
    const phase = data.phase === 'concentric' ? 'Concéntrica' : 'Excéntrica';
    const title = data.rep ? 'Rep. ' + data.rep + '   ·   ' + phase : data.mode || '';
    text(title, w / 2 + 16, 45, 25, white, 600, 'center');
    icon('M12 3a10 10 0 1 1 0 20a10 10 0 1 1 0-20M12 8v5l4 2', w - 120, 24, muted);
    const seconds = Math.floor(time / 1000);
    text(Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'), w - 24, 45, 25, muted, 600, 'right');
    if (!bottom) {
      ctx.restore();
      return;
    }

    ctx.translate(0, (top + height) / unit);
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, w, bottom / unit);
    ctx.fillStyle = '#282a30';
    ctx.fillRect(w / 2 - 1, 23, 2, 80);
    // El valor de respaldo es el de la muestra del pico, siempre identificado
    // por repetición. No se convierte en una medición de la fase actual.
    function metric(x, label, key, units, digits, color, path) {
      const live = Number.isFinite(data[key]);
      const value = live ? data[key] : peak?.[key];
      icon(path, x, 19, color);
      text(label, x + 36, 41, 24, muted);
      if (!live && Number.isFinite(value)) {
        const tag = 'Pico R' + peak.rep;
        const right = x + w / 2 - 54;
        pill(right - 109, 13, 109, 37, 18, '#23252a');
        text(tag, right - 54, 39, 20, white, 650, 'center');
      }
      const number = Number.isFinite(value) ? format(value, digits) : '—';
      text(number, x, 100, 54, white, 720);
      text(units, x + ctx.measureText(number).width + 10, 99, 28, color);
    }
    metric(28, 'Velocidad', 'speed', 'm/s', 2, silver, 'M3 21a12 12 0 1 1 21 0M13 16l7-7M13 16h.1');
    metric(w / 2 + 28, 'Fuerza est.', 'force', 'N', 0, white, 'M2 10v7m4-11v15m15-15v15m4-11v7M6 13.5h15');

    const y = bottom / unit - 103;
    pill(16, y, w - 32, 87, 20, !peak ? '#18191d' : maximum ? '#14261f' : '#202227');
    const color = peak ? accent : muted;
    icon('M0 13h7l5-11 7 23 5-12h8', 36, y + 30, color);
    const label = maximum ? 'Acel. máx. de la serie' : 'Pico de aceleración';
    text(label, 84, y + (peak ? 36 : 52), 26, color, 700);
    if (peak) {
      text('Rep. ' + peak.rep + '   ·   ' + stamp(peak.time), 84, y + 67, 23, white);
    }
    text(peak ? format(peak.acceleration) : '—', w - 131, y + 60, 49, color, 720, 'right');
    text('m/s²', w - 119, y + 59, 27, color);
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
          hud(view, ms, timeline.at(ms, 250));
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
