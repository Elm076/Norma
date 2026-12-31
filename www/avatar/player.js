// Una sola imagen en vuelo. Al salir del encuadre o de la app se detiene el reloj.
export function start(spec) {
  const el = id => document.getElementById(id);
  const stage = el('detailStage');
  const dialog = el('exerciseDetail');
  const canvas = el('detailAvatar');
  const ctx = canvas.getContext('2d');
  const rotate = el('detailRotate');
  const play = el('detailPlay'), seek = el('detailSeek'), speed = el('detailSpeed');
  const duration = spec.key === 'cardio_run' ? 2000 : spec.key === 'olympic_full' ? 5300 :
    spec.details.name.includes('21') ? 7600 : 3600;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = .21, slow = false, angle = 0, drag;
  let shownPhase = phase;
  let visible = true, destroyed = false, dirty = true, busy = false;
  let request, last, worker, createScene, render, buffer, sent;
  let materialChanged = false;
  let quality = Math.min(2.4, Math.max(1.7,devicePixelRatio));

  function controls() {
    play.setAttribute('aria-label', playing ? 'Pausar animación' : 'Reproducir animación');
    play.querySelector('use').setAttribute('href', playing ? '#pause' : '#play');
    speed.setAttribute('aria-pressed', String(slow));
    speed.textContent = slow ? '0,5×' : '1×';
  }

  function schedule() {
    if (destroyed || busy || request || !visible || document.hidden || !dialog.open || el('setDetails').open) return;
    if (playing || dirty) request = requestAnimationFrame(tick);
  }

  function paint(bytes) {
    if (destroyed) return;
    buffer = bytes;
    busy = false;
    // Pausar o mover la barra entre el envío y la respuesta invalida la imagen pendiente.
    if (sent.phase !== phase || materialChanged) return schedule();
    const { width, height } = sent;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),width,height),0,0);
    shownPhase = sent.phase;
    canvas.hidden = rotate.hidden = el('detailPlayback').hidden = false;
    el('detailPoster').hidden = true;
    seek.value = Math.round(phase*1000);
    seek.style.setProperty('--position', phase*100+'%');
    seek.setAttribute('aria-valuetext', Math.round(phase*100)+' %');
    if (last && playing && performance.now()-last > 45 && quality > 1.3) quality *= .9;
    schedule();
  }

  function tick(now) {
    request = 0;
    if (!dirty && last && now-last < 1000/36) return schedule();
    if (last && playing) phase = (phase + Math.min(80,now-last)*(slow ? .5 : 1)/duration) % 1;
    last = now;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(playing || drag ? quality : 2.5, Math.sqrt(640000/(w*h)));
    sent = { phase, angle, width: Math.round(w*scale), height: Math.round(h*scale), buffer };
    if (materialChanged) {
      if (worker) sent.spec = spec;
      else render = createScene(spec);
      materialChanged = false;
    }
    dirty = false;
    busy = true;
    if (worker) worker.postMessage(sent,buffer ? [buffer] : []);
    else paint(render(sent));
  }

  function update() {
    last = null;
    dirty = true;
    schedule();
  }

  // Algunas WebViews restringen los workers en el esquema de archivos de la app.
  async function fallback() {
    worker?.terminate();
    worker = buffer = null;
    busy = true;
    const { scene } = await import('./scene.js');
    if (destroyed) return;
    createScene = scene;
    materialChanged = false;
    render = scene(spec);
    quality = Math.min(quality,1.6);
    busy = false;
    update();
  }

  play.onclick = () => {
    if (playing) phase = shownPhase;
    playing = !playing;
    controls();
    update();
  };
  speed.onclick = () => { slow = !slow; controls(); update(); };
  seek.oninput = () => {
    playing = false;
    phase = seek.valueAsNumber/1000;
    controls();
    update();
  };
  rotate.onclick = () => {
    angle = (Math.round(angle/90)+1)*90 % 360;
    update();
  };
  canvas.onpointerdown = event => {
    if (!event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { start: event.clientX, angle };
  };
  canvas.onpointermove = event => {
    if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
    angle = drag.angle+(event.clientX-drag.start)*240/stage.clientWidth;
    update();
  };
  canvas.onlostpointercapture = () => { drag = null; update(); };
  canvas.ondblclick = () => { angle = 0; update(); };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }, { root: dialog });
  observer.observe(stage);
  const resize = new ResizeObserver(update);
  resize.observe(stage);
  document.addEventListener('visibilitychange',update);
  el('setDetails').addEventListener('close',update);
  controls();
  try {
    worker = new Worker(new URL('./worker.js',import.meta.url), { type: 'module' });
    worker.onmessage = event => paint(event.data);
    worker.onerror = event => { event.preventDefault(); fallback(); };
    const w = stage.clientWidth, h = stage.clientHeight;
    sent = { phase, angle, width: Math.max(1,w*2), height: Math.max(1,h*2) };
    busy = true;
    worker.postMessage({ ...sent, spec });
  } catch { fallback(); }
  return {
    setMaterial(key, material) {
      spec = { ...spec, key, material };
      materialChanged = true;
      update();
    },
    destroy() {
      destroyed = true;
      worker?.terminate();
      cancelAnimationFrame(request);
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener('visibilitychange',update);
      el('setDetails').removeEventListener('close',update);
      canvas.onpointerdown = canvas.onpointermove = canvas.onlostpointercapture = canvas.ondblclick = null;
      rotate.onclick = play.onclick = speed.onclick = seek.oninput = null;
      canvas.width = canvas.height = 0;
    },
  };
}
