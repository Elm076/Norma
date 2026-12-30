// Cinemática proyectada en el plano de una cámara fija y nivelada.
// La posición en metros de MediaPipe tiene un origen móvil (la pelvis).
// Usamos diferencias entre puntos para la escala, nunca ese origen para la trayectoria.
globalThis.FormaPerformance = (() => {
  const gravity = 9.81;
  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  function profile(exercise, kg, bodyKg = 0, ratio = 0) {
    const details = FormaExercises[exercise];
    const { pose, load } = details;
    let point = details.trace[0];
    if (['squat', 'pendulum', 'stepUp', 'lunge'].includes(pose)) point = 11;
    if (['deadlift', 'frontRaise', 'straightArm', 'pullover', 'lateral'].includes(pose)) point = 15;
    if (pose === 'hinge' && details.muscle === 'hamstrings' && exercise !== '4180C405') point = 15;
    if (pose === 'legPress') point = 27;
    const label = exercise === 'bench' ? 'Centro de muñecas' :
      ({ 11: 'Hombro', 13: 'Codo', 15: 'Muñeca', 19: 'Índice', 23: 'Cadera', 25: 'Rodilla', 27: 'Tobillo' })[point];
    const mass = load === 'system' ? (bodyKg > 0 ? kg + bodyKg : 0) :
      ['free', 'machine', 'pulley'].includes(load) ? kg : 0;
    const transmission = load === 'pulley' && [1, 0.5].includes(ratio) ? ratio : 0;
    const force = !details.hold && mass > 0 && (load === 'free' || load === 'system' || transmission > 0);
    return { point, label, bilateral: exercise === 'bench', load, mass, force, ratio: transmission };
  }

  const segments = [
    [11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [12, 14], [13, 15], [14, 16],
    [23, 25], [24, 26], [25, 27], [26, 28], [27, 31], [28, 32],
  ];

  function position(frame, time, side, model) {
    const { world, points, width, height } = frame;
    const visible = i => FormaMotion.visible(points?.[i]) && points[i].visibility >= 0.65;
    const index = model.point + (side ?? 0);
    if (!visible(index) || (model.bilateral && !visible(16))) return null;
    const a = points[index];
    const b = model.bilateral ? points[16] : a;
    const scales = [];
    for (const [i, j] of segments) {
      if (!visible(i) || !visible(j) || !world?.[i] || !world[j]) continue;
      const pixels = Math.hypot((points[i].x - points[j].x) * width, (points[i].y - points[j].y) * height);
      const metres = Math.hypot(world[i].x - world[j].x, world[i].y - world[j].y);
      if (pixels >= 24 && metres >= 0.08 && metres < 0.85) scales.push(metres / pixels);
    }
    return {
      t: (frame.timestamp ?? time) / 1000, time, x: (a.x + b.x) * width / 2, y: -(a.y + b.y) * height / 2,
      scale: scales.length ? median(scales) : null, width, height, index,
    };
  }

  // Ajuste cuadrático por mínimos cuadrados en tiempo real (intervalos irregulares).
  // Ortogonalizamos t² frente a 1 y t para derivar sin restar muestras ruidosas.
  function derivative(window, time, concentric) {
    const mean = f => window.reduce((sum, p) => sum + f(p), 0) / window.length;
    const center = mean(p => p.t);
    const u = p => p.t - center;
    const variance = mean(p => u(p) ** 2);
    const slope = mean(p => u(p) ** 3) / variance;
    const q = p => u(p) ** 2 - variance - slope * u(p);
    const norm = mean(p => q(p) ** 2);
    function axis(key) {
      const quadratic = mean(p => p[key] * q(p)) / norm;
      const velocity = mean(p => p[key] * u(p)) / variance + quadratic * (2 * (time - center) - slope);
      return { quadratic, velocity };
    }
    const x = axis('x'), y = axis('y');
    const point = { t: time, speed: Math.hypot(x.velocity, y.velocity) };
    if (concentric) {
      point.ax = 2 * x.quadratic;
      point.ay = 2 * y.quadratic;
    }
    return point;
  }

  function stats(series, key) {
    let area = 0;
    for (let i = 1; i < series.length; i++) {
      const a = series[i - 1], b = series[i];
      area += (b[key] + a[key]) * (b.t - a.t) / 2;
    }
    return { mean: area / (series.at(-1).t - series[0].t), max: Math.max(...series.map(p => p[key])) };
  }

  // El sentido positivo corresponde al tirón. Exige una trayectoria casi recta
  // y una relación de transmisión conocida, sin rozamiento ni holgura.
  function cableDirection(path) {
    const distance = p => Math.hypot(p.x, p.y);
    const end = path.reduce((best, p) => distance(p) > distance(best) ? p : best);
    const travel = distance(end);
    if (travel < 0.06) return null;
    const x = end.x / travel, y = end.y / travel;
    if (path.some(p => Math.abs(p.x * y - p.y * x) > 0.22 * travel)) return null;
    return { x, y };
  }

  function calculate(trajectory, model, phase = 'concentric', onSamples) {
    const samples = trajectory.filter(Boolean);
    if (samples.length < trajectory.length * 0.85) return { reason: 'Punto de seguimiento oculto' };
    const first = samples[0];
    if (samples.length < 7 || samples.at(-1).t - first.t < 0.5) return { reason: 'Pocos fotogramas' };
    const scales = samples.map(p => p.scale).filter(s => Number.isFinite(s) && s > 0);
    const scale = median(scales);
    if (scales.length < samples.length * 0.75 || median(scales.map(s => Math.abs(s / scale - 1))) > 0.15) {
      return { reason: 'Escala insuficiente o inestable' };
    }
    const path = samples.map(p => ({ t: p.t, x: (p.x - first.x) * scale, y: (p.y - first.y) * scale }));
    for (let i = 1; i < path.length; i++) {
      const p = path[i], prev = path[i - 1], dt = p.t - prev.t;
      if (!(dt > 0 && dt <= 0.21) || samples[i].width !== first.width ||
          samples[i].height !== first.height || samples[i].index !== first.index) return { reason: 'Seguimiento discontinuo' };
      if (Math.hypot(p.x - prev.x, p.y - prev.y) > 0.04 + 4 * dt) return { reason: 'Salto de posición' };
      if (i >= 2) {
        // Desviación del punto central respecto de la interpolación de sus vecinos.
        // Admite más curvatura natural cuando los fotogramas están más separados.
        const a = path[i - 2], dt0 = prev.t - a.t;
        const residual = k => prev[k] - (a[k] + (p[k] - a[k]) * dt0 / (dt0 + dt));
        if (Math.hypot(residual('x'), residual('y')) > 0.04 + 6 * dt0 * dt) return { reason: 'Salto de posición' };
      }
    }

    const concentric = phase === 'concentric';
    const axis = concentric && model.force ? (model.ratio ? cableDirection(path) : { x: 0, y: 1 }) : null;
    const ratio = model.ratio || 1;
    const series = [];
    for (let i = 2; i < path.length - 2; i++) {
      // Al menos dos muestras a cada lado. No extrapolamos en los extremos.
      let left = i - 2, right = i + 2;
      const time = path[i].t;
      while (left > 0 && time - path[left - 1].t <= 0.25) left--;
      while (right + 1 < path.length && path[right + 1].t - time <= 0.25) right++;
      const d = derivative(path.slice(left, right + 1), time, concentric);
      if (onSamples) d.time = samples[i].time;
      if (!Number.isFinite(d.speed) || d.speed > 5) return { reason: 'Trayectoria inestable' };
      if (concentric) {
        d.acceleration = Math.hypot(d.ax, d.ay);
        if (!Number.isFinite(d.acceleration) || d.acceleration > 25) return { reason: 'Trayectoria inestable' };
        if (axis) d.force = model.mass * ratio * (gravity + ratio * (axis.x * d.ax + axis.y * d.ay));
      }
      series.push(d);
    }
    const result = {
      span: series.at(-1).t - series[0].t,
      speed: stats(series, 'speed'),
    };
    if (concentric) result.acceleration = stats(series, 'acceleration');
    if (axis && series.every(p => p.force >= 0)) result.force = stats(series, 'force');
    // Las derivadas usan el reloj de cámara. El vídeo se compone en el reloj
    // de la pantalla, que incluye la vista previa y las esperas entre intentos.
    onSamples?.(series.map(p => ({
      time: p.time, speed: p.speed,
      ...(result.force && { force: p.force }),
      ...(concentric && { acceleration: p.acceleration }),
    })));
    return result;
  }

  function analyzeRep(frames, model, eccentricFirst, onPhase) {
    // Busca el extremo respaldado por dos muestras consecutivas. Así un pico
    // aislado lejos del giro no desplaza la frontera entre las fases.
    let peak = -1, support = -Infinity;
    for (let i = 1; i < frames.length; i++) {
      const a = frames[i - 1].progress, b = frames[i].progress;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      if (Math.min(a, b) > support) {
        support = Math.min(a, b);
        peak = a > b ? i - 1 : i;
      }
    }
    if (peak <= 0 || peak >= frames.length - 1) return { reason: 'Cambio de sentido poco claro' };
    const nearPeak = f => f && Math.abs(f.progress - frames[peak].progress) <= 0.006;
    let left = peak, right = peak;
    while (nearPeak(frames[left - 1])) left--;
    while (nearPeak(frames[right + 1])) right++;
    // Excluye la pausa sostenida del ajuste de ambas trayectorias.
    if (frames[right].time - frames[left].time < 300) left = right = peak;
    if (!Number.isFinite(frames[left - 1]?.progress) || !Number.isFinite(frames[right + 1]?.progress)) {
      return { reason: 'Cambio de sentido poco claro' };
    }
    for (let i = left; i <= right + 1; i++) {
      if (frames[i].time - frames[i - 1].time > 210) return { reason: 'Seguimiento discontinuo en el giro' };
    }
    const outward = frames.slice(0, left + 1), back = frames.slice(right);
    function measure(part, phase) {
      const start = part[0].time, end = part.at(-1).time;
      let samples = [];
      const metrics = calculate(part.map(f => f.point), model, phase, onPhase && (values => { samples = values; }));
      onPhase?.({ phase, start, end, samples });
      return { duration: (end - start) / 1000, ...metrics };
    }
    return {
      concentric: measure(eccentricFirst ? back : outward, 'concentric'),
      eccentric: measure(eccentricFirst ? outward : back, 'eccentric'),
      pause: (frames[right].time - frames[left].time) / 1000,
    };
  }

  function timing(parts) {
    const duration = parts.reduce((sum, part) => sum + part.duration, 0);
    return { count: parts.length, duration, tempo: parts.length ? duration / parts.length : null };
  }

  function summarizePhase(reps, phase) {
    const parts = reps.map(rep => rep.performance?.[phase]).filter(Boolean);
    const summary = timing(parts);
    for (const key of phase === 'concentric' ? ['speed', 'acceleration', 'force'] : ['speed']) {
      const valid = parts.filter(p => p[key]);
      if (!valid.length) continue;
      const span = valid.reduce((sum, p) => sum + p.span, 0);
      summary[key] = {
        count: valid.length,
        mean: valid.reduce((sum, p) => sum + p[key].mean * p.span, 0) / span,
        max: Math.max(...valid.map(p => p[key].max)),
      };
    }
    return summary;
  }

  function summarize(reps) {
    return {
      ...timing(reps),
      concentric: summarizePhase(reps, 'concentric'),
      eccentric: summarizePhase(reps, 'eccentric'),
      pause: reps.reduce((sum, rep) => sum + (rep.performance?.pause ?? 0), 0),
    };
  }

  function estimateMax(mass, reps, rir) {
    if (!Number.isFinite(mass) || mass <= 0 || !Number.isInteger(reps) || reps <= 0 ||
        !Number.isInteger(rir) || rir < 0 || rir > 10) return null;
    const capacity = reps + rir;
    return capacity === 1 ? mass : mass * (1 + capacity / 30);
  }

  return { gravity, profile, position, calculate, analyzeRep, summarize, estimateMax };
})();
