// Coordenadas de imagen para el encuadre y métricas proyectadas.
globalThis.FormaMotion = (() => {
  const exercises = FormaExercises;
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

  function movementMetrics(details, points, pixels, side) {
    if (details.span) {
      // Distancias entre manos o rodillas en unidades de anchura de hombros o caderas.
      const [a, b, left, right] = details.span;
      if (!details.span.every(i => visible(points[i]))) return null;
      const base = length(pixels[left], pixels[right]);
      if (base < 24) return null;
      return { angle: length(pixels[a], pixels[b]) / base };
    }
    const confidence = [0, 1].map(offset => Math.min(...details.landmarks.map(id => {
      const point = points[id + offset];
      return visible(point) ? point.visibility : 0;
    })));
    const chosen = side ?? (confidence[1] > confidence[0] ? 1 : 0);
    if (!confidence[chosen]) return null;
    const [a, b, c] = details.landmarks.map(i => pixels[i + chosen]);
    if (Math.min(length(a, b), length(b, c)) < 8) return null;
    return { side: chosen, angle: angle(a, b, c) };
  }

  function measure(frame, exercise, kg, side, goal = 0) {
    if (!frame?.points || !frame.width || !frame.height) return null;
    const pixels = frame.points.map(p => p && ({ x: p.x * frame.width, y: p.y * frame.height, z: 0 }));
    const details = exercises[exercise];
    if (!details) return null;
    if (details.range || details.observe) {
      const joint = details.observe ? details.joints[goal] : details;
      const sample = movementMetrics(joint, frame.points, pixels, side);
      return Number.isFinite(sample?.angle) ? sample : null;
    }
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
  const leadMs = 400;
  const topAngle = 152;
  const readyProgress = 0.15;
  const phases = { waiting: 'Busca la posición inicial', top: 'Arriba', ready: 'Preparado' };

  class Analyzer {
    constructor(exercise, goal, kg, bodyKg = 0, ratio = 0) {
      this.exercise = exercise;
      this.goal = goal;
      this.kg = kg;
      this.reps = [];
      this.details = exercises[exercise];
      this.model = FormaPerformance.profile(exercise, kg, bodyKg, ratio);
      this.heldMs = 0;
      this.bestHoldMs = 0;
      this.minAngle = null;
      this.maxAngle = null;
      this.resetTracking();
    }

    resetTracking() {
      this.phase = 'waiting';
      this.samples = [];
      this.lead = [];
      this.trajectory = [];
      this.side = undefined;
      this.last = null;
      this.lastTime = null;
      this.top = null;
      this.peak = null;
      this.currentHoldMs = 0;
      this.holding = false;
    }

    startCycle(time) {
      // Recupera la salida de la posición inicial mientras se confirmaba el
      // movimiento. Limita la ventana para excluir esperas antes de la serie.
      this.trajectory = this.lead.filter(f => time - f.time <= leadMs && f.side === this.side);
      this.lead = [];
      this.startTime = this.trajectory[0]?.time ?? time;
    }

    update(frame, time) {
      const result = this.analyzePose(frame, time);
      if (this.details.observe || this.details.hold) return result;
      const outward = this.phase === 'down' || this.phase === 'out';
      const moving = outward || this.phase === 'up' || this.phase === 'back';
      if (moving && result.sample) {
        result.moving = true;
        result.phase = outward === this.details.eccentricFirst ? 'Fase excéntrica' : 'Fase concéntrica';
      }
      const { sample } = result;
      const ready = !result.rep && (this.phase === 'top' || this.phase === 'ready');
      if (ready) {
        if (!sample || sample.inStart) this.lead.length = 0;
        while (this.lead.length && time - this.lead[0].time > leadMs) this.lead.shift();
      }
      if (moving || result.rep || (ready && sample)) {
        const path = ready ? this.lead : this.trajectory;
        path.push({
          time, progress: sample?.progress, side: sample?.side,
          point: sample ? FormaPerformance.position(frame, time, sample.side, this.model) : null,
        });
      }
      if (result.rep) {
        result.rep.performance = FormaPerformance.analyzeRep(this.trajectory, this.model, this.details.eccentricFirst,
          this.onPhase && (part => this.onPhase(result.rep.number, part)));
      }
      if (!moving) this.trajectory.length = 0;
      return result;
    }

    analyzePose(frame, time) {
      if (this.lastTime !== null && (time - this.lastTime > gapLimit || time < this.lastTime)) {
        this.resetTracking();
      }
      const sample = measure(frame, this.exercise, this.kg, this.side, this.goal);
      if (!sample) {
        this.currentHoldMs = 0;
        this.holding = false;
        return { phase: 'Sin seguimiento', hint: this.details.setup };
      }

      // Guarda el recorrido sin el retardo del filtro y de la confirmación del giro.
      if (!this.details.observe && !this.details.hold) {
        const [start, target] = this.details.range ?? [180, 90];
        sample.progress = (sample.angle - start) / (target - start);
        sample.inStart = this.details.range ? sample.progress <= readyProgress : sample.angle >= topAngle;
      }
      if (this.last && sample.side === this.last.side) {
        const alpha = clamp(1 - Math.exp(-(time - this.lastTime) / 80), 0.15, 1);
        const keys = this.details.range || this.details.observe ? ['angle'] : ['angle', 'metric', 'elevation'];
        for (const key of keys) {
          sample[key] = this.last[key] + alpha * (sample[key] - this.last[key]);
        }
      }
      const elapsed = this.lastTime === null ? 0 : time - this.lastTime;
      this.last = sample;
      this.lastTime = time;
      if (this.details.observe) {
        this.side = sample.side;
        this.minAngle = Math.min(this.minAngle ?? sample.angle, sample.angle);
        this.maxAngle = Math.max(this.maxAngle ?? sample.angle, sample.angle);
        return { sample, phase: 'Medición libre', hint: 'Ángulo en directo, sin evaluar la técnica.' };
      }
      if (this.details.hold) return this.updateHold(sample, elapsed);
      if (this.details.range) return this.updateMovement(sample, time);
      const isTop = sample.angle >= topAngle && sample.elevation >= (this.exercise === 'bench' ? 0.6 : 0.78);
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
          this.startCycle(time);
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
      let hint = this.details.start;
      if (this.phase !== 'waiting') {
        const issues = sample.angle < 125 ? feedback(this.exercise, this.goal, sample) : [];
        hint = issues[0] || 'Seguimiento activo';
      }
      return { sample, phase: phases[this.phase], hint, rep, warning: sample.angle < 125 && hint !== 'Seguimiento activo' };
    }

    updateHold(sample, elapsed) {
      this.side = sample.side;
      const target = this.goal === 0 ? 90 : 60;
      const inRange = Math.abs(sample.angle - target) <= 15;
      if (inRange && this.holding) {
        this.heldMs += elapsed;
        this.currentHoldMs += elapsed;
        this.bestHoldMs = Math.max(this.bestHoldMs, this.currentHoldMs);
      } else {
        this.currentHoldMs = 0;
      }
      this.holding = inRange;
      sample.metric = this.heldMs / 1000;
      const hint = inRange ? 'Tiempo en el rango elegido.' : 'Referencia de hombro · ' + this.details.variants[this.goal];
      return { sample, phase: inRange ? 'Mantén la posición' : 'Fuera de rango', hint, warning: !inRange };
    }

    updateMovement(sample, time) {
      const [start, target] = this.details.range;
      // Normaliza tanto los gestos de flexión como los de extensión y apertura.
      const progress = (sample.angle - start) / (target - start);
      sample.metric = Math.max(0, progress * 100);
      let rep;
      if (this.phase === 'waiting' && progress <= readyProgress) {
        this.phase = 'ready';
        this.side = sample.side;
      }
      if (this.phase === 'ready' && progress >= 0.23) {
        this.phase = 'out';
        this.startCycle(time);
        this.peak = sample;
        this.frames = 0;
      }
      if (this.phase === 'out' || this.phase === 'back') {
        this.frames++;
        if (sample.metric > this.peak.metric) this.peak = sample;
        if (sample.metric < this.peak.metric - 10) this.phase = 'back';
        const duration = (time - this.startTime) / 1000;
        if (duration > 20) {
          this.resetTracking();
        } else if (progress <= readyProgress) {
          if (duration >= 0.55 && this.frames >= 5 && this.peak.metric >= 50) {
            const notes = [];
            if (this.peak.metric < 90) notes.push('Recorrido corto para esta referencia.');
            if (this.goal === 1 && duration < 2.5) notes.push('El ciclo ha durado menos de 2,5 s.');
            rep = { angle: this.peak.angle, metric: this.peak.metric, number: this.reps.length + 1, duration, notes };
            this.reps.push(rep);
          }
          this.phase = 'ready';
          this.side = sample.side;
        }
      }
      const hint = this.phase === 'waiting' ? this.details.start :
        this.phase === 'back' ? 'Vuelve a la posición inicial.' : 'Seguimiento activo';
      return { sample, phase: phases[this.phase], hint, rep };
    }
  }

  return { Analyzer, angle, exercises, measure, visible };
})();
