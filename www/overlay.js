globalThis.FormaOverlay = (() => {
  const edges = [
    [11,12], [11,13], [13,15], [12,14], [14,16],
    [11,23], [12,24], [23,24], [23,25], [25,27], [24,26], [26,28],
    [27,31], [28,32],
  ];
  const holdMs = 120;
  const expireMs = 260;
  const trailMs = 1250;

  // Estado exclusivo del dibujo. Las medidas del analizador siguen siendo las de la cámara.
  class Joint {
    constructor(x, y, time) {
      this.x = this.targetX = x;
      this.y = this.targetY = y;
      this.seen = time;
      this.opacity = 1;
      this.pending = null;
    }

    observe(x, y, time, size) {
      const dt = time - this.seen;
      if (dt <= 0) return;
      const dx = x - this.targetX;
      const dy = y - this.targetY;
      const distance = Math.hypot(dx, dy) / size;

      // Exige otra detección cercana antes de aceptar un salto aislado.
      if (distance > 0.055 + 1.1 * dt / 1000) {
        const last = this.pending;
        if (!last || Math.hypot(x - last.x, y - last.y) / size > 0.09) {
          this.pending = { x, y };
          return;
        }
      }
      this.pending = null;

      // Aumenta la respuesta al moverse, en unidades del lado corto de la imagen por segundo.
      const speed = distance * 1000 / dt;
      const responseMs = 12 + 120 / (1 + (speed / 0.24) ** 2);
      const gain = 1 - Math.exp(-dt / responseMs);
      this.targetX += dx * gain;
      this.targetY += dy * gain;
      this.remaining = Math.min(dt, 75);
      this.seen = time;
    }

    advance(time, elapsed) {
      // Reparte el desplazamiento entre refrescos de pantalla sin extrapolar la pose.
      if (this.remaining > 0) {
        const fraction = Math.min(1, elapsed / this.remaining);
        this.x += (this.targetX - this.x) * fraction;
        this.y += (this.targetY - this.y) * fraction;
        this.remaining -= elapsed;
      }
      this.opacity = Math.min(1, (expireMs - (time - this.seen)) / (expireMs - holdMs));
    }
  }

  class Overlay {
    constructor(canvas, exercise, demo) {
      this.ctx = canvas.getContext('2d');
      this.demo = demo;
      this.exercise = exercise;
      const details = FormaMotion.exercises[exercise];
      this.edges = edges;
      if (details.trace.includes(19)) this.edges = [...edges, [15,19], [16,20]];
      if (details.trace.includes(7)) this.edges = [...edges, [7,11], [8,12]];
      this.jointIds = [0, ...new Set(this.edges.flat())];
      this.trails = new Map(details.trace.map(id => [id, []]));
      this.joints = [];
    }

    clearTrails() {
      this.trails.forEach(trail => { trail.length = 0; });
    }

    clear() {
      const { canvas } = this.ctx;
      this.ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.clearTrails();
      this.joints = [];
      this.lastDraw = undefined;
    }

    draw(frame, time, mirror) {
      const ctx = this.ctx;
      const { canvas } = ctx;
      if (frame && (canvas.width !== frame.width || canvas.height !== frame.height || this.mirror !== mirror)) {
        canvas.width = frame.width;
        canvas.height = frame.height;
        this.mirror = mirror;
        this.clear();
      }
      const { width, height } = canvas;
      const size = Math.min(width, height);
      const elapsed = time - (this.lastDraw ?? time);
      this.lastDraw = time;
      const positions = this.joints;
      for (const id of this.jointIds) {
        const joint = positions[id];
        if (joint && (time - joint.seen >= expireMs || elapsed < 0)) {
          positions[id] = undefined;
          const trail = this.trails.get(id);
          if (trail) trail.length = 0;
        }
        const p = frame?.points?.[id];
        if (FormaMotion.visible(p)) {
          const x = (mirror ? 1 - p.x : p.x) * width;
          const y = p.y * height;
          if (!positions[id]) positions[id] = new Joint(x, y, time);
          else positions[id].observe(x, y, time, size);
        }
        positions[id]?.advance(time, elapsed);
      }
      ctx.clearRect(0, 0, width, height);
      const scale = size / 720;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const line = (a, b, color, size) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = size * scale;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      };
      const dot = (p, color, radius) => {
        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.arc(p.x, p.y, radius * scale, 0, Math.PI * 2);
        ctx.fill();
      };
      const segments = this.edges.filter(([i, j]) => positions[i] && positions[j]);
      if (this.demo) {
        for (let i = 0; i <= 720; i += 60) {
          line({ x: i, y: 0 }, { x: i, y: 720 }, '#1e2024', 1);
          line({ x: 0, y: i }, { x: 720, y: i }, '#1e2024', 1);
        }
        if (positions[0]) dot(positions[0], '#4e525a', 31);
        for (const [i, j] of segments) line(positions[i], positions[j], '#393c42', 30);
        if (this.exercise === 'bench') {
          const y = positions[15].y;
          line({ x: 48, y }, { x: 672, y }, '#d4d6dc', 10);
          for (const x of [70, 650]) line({ x, y: y - 51 }, { x, y: y + 51 }, '#6e727b', 32);
        } else if (this.exercise === 'squat') {
          dot(positions[11], '#6e727b', 51);
          dot(positions[11], '#17181c', 42);
        } else if (FormaMotion.exercises[this.exercise].pose === 'pullup') {
          const y = positions[15].y;
          line({ x: 135, y }, { x: 585, y }, '#d4d6dc', 10);
        }
      }
      for (const [index, trail] of this.trails) {
        const point = positions[index];
        if (!point) continue;
        const last = trail[trail.length - 1];
        if (time - point.seen <= holdMs && (!last || time - last.time >= 30)) {
          trail.push({ x: point.x, y: point.y, time });
        }
        while (trail.length && time - trail[0].time > trailMs) trail.shift();
        for (let j = 1; j < trail.length; j++) {
          ctx.globalAlpha = point.opacity * (1 - (time - trail[j].time) / trailMs);
          line(trail[j-1], trail[j], '#d4d7de', 5.5);
        }
      }
      for (const [i, j] of segments) {
        ctx.globalAlpha = Math.min(positions[i].opacity, positions[j].opacity);
        line(positions[i], positions[j], '#111214b8', 8);
        line(positions[i], positions[j], '#f5f5f7', 3.8);
      }
      for (const id of new Set(segments.flat())) {
        ctx.globalAlpha = positions[id].opacity;
        dot(positions[id], '#111214', 10.5);
        dot(positions[id], '#ffffff', 6.5);
      }
      ctx.globalAlpha = 1;
    }
  }

  return Overlay;
})();
