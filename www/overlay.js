globalThis.FormaOverlay = (() => {
  const edges = [
    [11,12], [11,13], [13,15], [12,14], [14,16],
    [11,23], [12,24], [23,24], [23,25], [25,27], [24,26], [26,28],
    [27,31], [28,32],
  ];

  class Overlay {
    constructor(canvas, exercise, demo) {
      this.ctx = canvas.getContext('2d');
      this.demo = demo;
      this.exercise = exercise;
      this.trails = new Map(FormaMotion.exercises[exercise].trace.map(id => [id, []]));
    }

    clear() {
      const { canvas } = this.ctx;
      this.ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.trails.forEach(trail => { trail.length = 0; });
    }

    draw(frame, time, mirror) {
      const ctx = this.ctx;
      const { canvas } = ctx;
      const { width, height, points } = frame;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        this.clear();
      }
      if (!points) {
        this.clear();
        return;
      }
      ctx.clearRect(0, 0, width, height);
      const positions = points.map(p => {
        if (FormaMotion.visible(p)) return { x: (mirror ? 1 - p.x : p.x) * width, y: p.y * height };
      });
      const scale = Math.min(width, height) / 720;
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
      const segments = edges.filter(([i, j]) => positions[i] && positions[j]);
      if (this.demo) {
        for (let i = 0; i <= 720; i += 60) {
          line({ x: i, y: 0 }, { x: i, y: 720 }, '#1c2b24', 1);
          line({ x: 0, y: i }, { x: 720, y: i }, '#1c2b24', 1);
        }
        dot(positions[0], '#536b5f', 31);
        for (const [i, j] of segments) line(positions[i], positions[j], '#44574d', 30);
        if (this.exercise === 'bench') {
          const y = positions[15].y;
          line({ x: 48, y }, { x: 672, y }, '#c7d4cb', 10);
          for (const x of [70, 650]) line({ x, y: y - 51 }, { x, y: y + 51 }, '#85988e', 32);
        } else {
          dot(positions[11], '#829287', 51);
          dot(positions[11], '#17271c', 42);
        }
      }
      for (const [index, trail] of this.trails) {
        if (!positions[index]) {
          trail.length = 0;
          continue;
        }
        trail.push({ ...positions[index], time });
        while (trail.length && time - trail[0].time > 1250) trail.shift();
        for (let j = 1; j < trail.length; j++) {
          ctx.globalAlpha = j / trail.length;
          line(trail[j-1], trail[j], '#53e7fa', 6);
        }
        ctx.globalAlpha = 1;
      }
      for (const [i, j] of segments) {
        line(positions[i], positions[j], '#152b1c90', 8);
        line(positions[i], positions[j], '#c1f75d', 4);
      }
      for (const id of new Set(segments.flat())) {
        dot(positions[id], '#18291e', 11);
        dot(positions[id], '#c1f75d', 7);
      }
    }
  }

  return Overlay;
})();
