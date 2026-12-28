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
    const force = mass > 0 && (load === 'free' || load === 'system' || transmission > 0);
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
      t: (frame.timestamp ?? time) / 1000, x: (a.x + b.x) * width / 2, y: -(a.y + b.y) * height / 2,
      scale: scales.length ? median(scales) : null, width, height, index,
    };
  }

  // Ajuste cuadrático por mínimos cuadrados en tiempo real (intervalos irregulares).
  // Ortogonalizamos t² frente a 1 y t para derivar sin restar muestras ruidosas.
  function derivative(window, time) {
    const mean = f => window.reduce((sum, p) => sum + f(p), 0) / window.length;
    const center = mean(p => p.t);
    const u = p => p.t - center;
    const variance = mean(p => u(p) ** 2);
    const slope = mean(p => u(p) ** 3) / variance;
    const q = p => u(p) ** 2 - variance - slope * u(p);
    const norm = mean(p => q(p) ** 2);
    function axis(key) {
      const acceleration = 2 * mean(p => p[key] * q(p)) / norm;
      const velocity = mean(p => p[key] * u(p)) / variance + acceleration * (time - center - slope / 2);
      return { acceleration, velocity };
    }
    const x = axis('x'), y = axis('y');
    return { t: time, ax: x.acceleration, ay: y.acceleration, speed: Math.hypot(x.velocity, y.velocity) };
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

  function calculate(trajectory, model) {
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

    const axis = model.ratio ? cableDirection(path) : { x: 0, y: 1 };
    const ratio = model.ratio || 1;
    const series = [];
    for (let i = 2; i < path.length - 2; i++) {
      // Al menos dos muestras a cada lado. No extrapolamos en los extremos.
      let left = i - 2, right = i + 2;
      const time = path[i].t;
      while (left > 0 && time - path[left - 1].t <= 0.25) left--;
      while (right + 1 < path.length && path[right + 1].t - time <= 0.25) right++;
      const d = derivative(path.slice(left, right + 1), time);
      d.acceleration = Math.hypot(d.ax, d.ay);
      if (!Number.isFinite(d.acceleration) || d.acceleration > 25 || d.speed > 5) return { reason: 'Trayectoria inestable' };
      if (model.force && axis) d.force = model.mass * ratio * (gravity + ratio * (axis.x * d.ax + axis.y * d.ay));
      series.push(d);
    }
    const result = {
      span: series.at(-1).t - series[0].t,
      speed: stats(series, 'speed'), acceleration: stats(series, 'acceleration'),
    };
    if (model.force && axis && series.every(p => p.force >= 0)) result.force = stats(series, 'force');
    return result;
  }

  function summarize(reps) {
    const duration = reps.reduce((sum, rep) => sum + rep.duration, 0);
    const summary = { count: reps.length, duration, tempo: reps.length ? duration / reps.length : null };
    for (const key of ['speed', 'acceleration', 'force']) {
      const valid = reps.map(rep => rep.performance).filter(p => p?.[key]);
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

  function estimateMax(mass, reps, rir) {
    if (!Number.isFinite(mass) || mass <= 0 || !Number.isInteger(reps) || reps <= 0 ||
        !Number.isInteger(rir) || rir < 0 || rir > 10) return null;
    const capacity = reps + rir;
    return capacity === 1 ? mass : mass * (1 + capacity / 30);
  }

  return { gravity, profile, position, calculate, summarize, estimateMax };
})();
