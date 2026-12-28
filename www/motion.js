// Coordenadas de imagen para el encuadre y métricas proyectadas. Las distancias
// en metros proceden exclusivamente de los worldLandmarks de MediaPipe.
globalThis.FormaMotion = (() => {
  const exercises = {
    bench: {
      name: 'Press de banca',
      goals: ['Pectoral', 'Tríceps'],
      variants: ['Agarre medio', 'Agarre cerrado'],
      view: 'Desde los pies del banco',
      setup: 'Centra el móvil a los pies del banco, ligeramente elevado. Deja visibles ambos hombros, codos y muñecas durante todo el recorrido.',
      metric: 'Agarre / hombros',
      joint: 'Codo',
      moments: ['Hombro', 'Codo'],
      trace: [15, 16],
    },
    squat: {
      name: 'Sentadilla',
      goals: ['Cuádriceps', 'Glúteos'],
      variants: ['Énfasis en rodilla', 'Énfasis en cadera'],
      view: 'De perfil, a la altura de la cadera',
      setup: 'Coloca el móvil de perfil y nivelado, a la altura de la cadera. Encuadra el cuerpo entero, desde los hombros hasta los pies.',
      metric: 'Tronco − tibia',
      joint: 'Rodilla',
      moments: ['Rodilla', 'Cadera'],
      trace: [23, 24],
    },
  };
  const degrees = 180 / Math.PI;
  const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  function angle(a, b, c) {
    const ab = length(a, b);
    const bc = length(b, c);
    if (ab < 0.001 || bc < 0.001) return NaN;
    const cos = (ab ** 2 + bc ** 2 - length(a, c) ** 2) / (2 * ab * bc);
    return Math.acos(clamp(cos, -1, 1)) * degrees;
  }

  function visible(p) {
    return p && p.visibility >= 0.55 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  }

  function armLever(world, a, b) {
    return mean([0, 1].map(side => Math.abs(world[a + side].x - world[b + side].x)));
  }

  function benchMetrics(frame, pixels) {
    const { points, world, width } = frame;
    const joints = [11, 12, 13, 14, 15, 16];
    if (!joints.every(i => visible(points[i]))) return null;
    const span = Math.abs(pixels[11].x - pixels[12].x);
    if (span < width * 0.09 || Math.abs(pixels[11].y - pixels[12].y) > span * 0.35) return null;
    // Un press vertical de pie no tiene el escorzo del torso visto desde los pies.
    if ([23, 24].every(i => visible(points[i])) &&
        mean([length(pixels[11], pixels[23]), length(pixels[12], pixels[24])]) > span * 1.32) return null;
    const arms = world || pixels;
    const angles = [0, 1].map(s => angle(arms[11+s], arms[13+s], arms[15+s]));
    const grip = Math.abs(pixels[15].x - pixels[16].x) / span;
    const elevation = mean([0, 1].map(s => (pixels[11+s].y - pixels[15+s].y) / span));
    if (grip < 0.4 || grip > 3 || elevation < -0.15) return null;
    return {
      angle: mean(angles), metric: grip, elevation,
      skew: Math.abs(pixels[15].y - pixels[16].y) / span,
      levers: world && [armLever(world, 11, 15), armLever(world, 13, 15)],
    };
  }

  function squatMetrics(frame, pixels, preferredSide) {
    const { points, world, height } = frame;
    const candidates = [0, 1].map(side => {
      const ids = [11, 23, 25, 27].map(i => i + side);
      return ids.every(i => visible(points[i])) ? Math.min(...ids.map(i => points[i].visibility)) : 0;
    });
    const side = preferredSide ?? (candidates[1] > candidates[0] ? 1 : 0);
    if (!candidates[side]) return null;
    const [shoulder, hip, knee, ankle] = [11, 23, 25, 27].map(i => pixels[i + side]);
    const torso = length(shoulder, hip);
    if (torso < height * 0.08 || shoulder.y >= hip.y || ankle.y <= knee.y) return null;
    if ([11, 12].every(i => visible(points[i])) && length(pixels[11], pixels[12]) > torso * 0.55) return null;
    const tilt = (top, bottom) => Math.atan2(Math.abs(top.x - bottom.x), bottom.y - top.y) * degrees;
    const trunk = tilt(shoulder, hip);
    const shin = tilt(knee, ankle);
    return {
      side, angle: angle(hip, knee, ankle), metric: trunk - shin,
      elevation: (ankle.y - hip.y) / (length(hip, knee) + length(knee, ankle)),
      trunk, shin, hipAngle: angle(shoulder, hip, knee),
      levers: world && [25, 23].map(i => Math.abs(world[11 + side].x - world[i + side].x)),
    };
  }

  function measure(frame, exercise, kg, side) {
    if (!frame?.points || !frame.width || !frame.height) return null;
    const pixels = frame.points.map(p => ({ x: p.x * frame.width, y: p.y * frame.height, z: 0 }));
    const result = exercise === 'bench' ? benchMetrics(frame, pixels) : squatMetrics(frame, pixels, side);
    if (!result || ![result.angle, result.metric, result.elevation].every(Number.isFinite)) return null;
    // Momento externo frontal (press) o sagital (sentadilla), con reparto simétrico.
    if (kg > 0 && result.levers?.every(v => Number.isFinite(v) && v < 1)) {
      result.moments = result.levers.map(lever => lever * kg * 9.81 / 2);
    }
    return result;
  }

  function observedVariant(exercise, metric) {
    if (exercise === 'bench') {
      const ratio = Math.round(metric * 100) / 100;
      if (ratio < 0.78 || ratio > 2) return null;
      return ratio < 1.25 ? 1 : 0;
    }
    if (Math.round(metric) <= 5) return 0;
    if (Math.round(metric) >= 10) return 1;
    return null;
  }

  function feedback(exercise, goal, bottom, complete = false) {
    const notes = [];
    if (complete && bottom.angle > 110) notes.push('Recorrido corto para esta referencia.');
    const observed = observedVariant(exercise, bottom.metric);
    if (exercise === 'bench') {
      if (observed !== goal) {
        const narrow = observed === 1 || bottom.metric < 0.78;
        notes.push(narrow ? 'Agarre más estrecho que el objetivo.' : 'Agarre más ancho que el objetivo.');
      }
      if (bottom.skew > 0.14) notes.push('Las muñecas quedan a distinta altura.');
    } else if (observed !== goal) {
      notes.push(goal === 0 ? 'El tronco se inclina más que la tibia para este objetivo.' :
        'Falta inclinación relativa del tronco para este objetivo.');
    }
    return notes;
  }

  const gapLimit = 450;
  const phases = { waiting: 'Busca la posición inicial', top: 'Arriba', down: 'Bajada', up: 'Subida' };

  class Analyzer {
    constructor(exercise, goal, kg) {
      this.exercise = exercise;
      this.goal = goal;
      this.kg = kg;
      this.reps = [];
      this.resetTracking();
    }

    resetTracking() {
      this.phase = 'waiting';
      this.samples = [];
      this.side = undefined;
      this.last = null;
      this.lastTime = null;
      this.top = null;
    }

    update(frame, time) {
      if (this.lastTime !== null && (time - this.lastTime > gapLimit || time < this.lastTime)) {
        this.resetTracking();
      }
      const sample = measure(frame, this.exercise, this.kg, this.side);
      if (!sample) return { phase: 'Sin seguimiento', hint: exercises[this.exercise].setup };

      if (this.last && sample.side === this.last.side) {
        const alpha = clamp(1 - Math.exp(-(time - this.lastTime) / 80), 0.15, 1);
        for (const key of ['angle', 'metric', 'elevation']) {
          sample[key] = this.last[key] + alpha * (sample[key] - this.last[key]);
        }
      }
      this.last = sample;
      this.lastTime = time;
      const isTop = sample.angle >= 152 && sample.elevation >= (this.exercise === 'bench' ? 0.6 : 0.78);
      let rep;
      if (this.phase === 'waiting' && isTop) {
        this.phase = 'top';
        this.top = sample;
      }
      if (this.phase === 'top') {
        if (isTop && (sample.side !== this.top.side || sample.angle > this.top.angle)) {
          this.top = sample;
        }
        if (sample.angle < 142) {
          this.phase = 'down';
          this.side = sample.side;
          this.startTime = time;
          this.low = sample;
          this.samples = [];
        }
      }
      if (this.phase === 'down' || this.phase === 'up') {
        this.samples.push(sample);
        if (sample.angle < this.low.angle) this.low = sample;
        if (sample.angle > this.low.angle + 9) this.phase = 'up';
        if (isTop) {
          const duration = (time - this.startTime) / 1000;
          const travel = this.top.elevation - this.low.elevation;
          const minTravel = this.exercise === 'bench' ? 0.16 : 0.06;
          if (duration >= 0.55 && this.samples.length >= 5 && this.low.angle <= 132 && travel >= minTravel) {
            const deep = this.samples.filter(s => s.angle < this.low.angle + 12);
            const bottom = {
              angle: this.low.angle,
              metric: mean(deep.map(s => s.metric)),
              skew: this.exercise === 'bench' ? mean(deep.map(s => s.skew)) : 0,
            };
            const notes = feedback(this.exercise, this.goal, bottom, true);
            const variant = observedVariant(this.exercise, bottom.metric);
            rep = { ...bottom, variant, duration, notes, number: this.reps.length + 1 };
            const loads = this.samples.filter(s => s.moments);
            if (loads.length) {
              rep.peaks = [0, 1].map(i => Math.max(...loads.map(s => s.moments[i])));
            }
            this.reps.push(rep);
          }
          this.phase = 'top';
          this.top = sample;
          this.samples = [];
          this.side = undefined;
        } else if (time - this.startTime > 20000) {
          this.resetTracking();
        }
      }
      let hint = this.exercise === 'bench' ? 'Empieza con la barra arriba.' : 'Empieza de pie, de perfil.';
      if (this.phase !== 'waiting') {
        const issues = sample.angle < 125 ? feedback(this.exercise, this.goal, sample) : [];
        hint = issues[0] || 'Seguimiento activo';
      }
      return { sample, phase: phases[this.phase], hint, rep };
    }
  }

  return { Analyzer, angle, exercises, measure, visible };
})();
