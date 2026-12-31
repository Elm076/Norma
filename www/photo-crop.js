// Comparte el recorte entre las fotos del perfil y de ejercicios personalizados.
globalThis.FormaPhotoCrop = (() => {
  const maxFileSize = 20 * 1024 * 1024;
  const maxZoom = 4;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let editing = false;

  async function loadPhoto(file) {
    if (file.type && !file.type.startsWith('image/')) {
      throw new Error('Selecciona un archivo de imagen válido.');
    }
    if (file.size > maxFileSize) throw new Error('Elige una imagen de hasta 20 MB.');
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
      } catch {
        // Algunos formatos admitidos por Image pueden fallar con ImageBitmap.
      }
    }

    const url = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const candidate = new Image();
        candidate.onload = () => resolve(candidate);
        candidate.onerror = () => reject(new Error('No se pudo abrir la foto. Prueba con otra imagen.'));
        candidate.src = url;
      });
      return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => image.removeAttribute('src') };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function draw(canvas, source, { x, y, side }) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f3f5f8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, x, y, side, side, 0, 0, canvas.width, canvas.height);
  }

  function chooseCrop(photo, { owner, size, round, maxLength }) {
    const byId = id => document.getElementById(id);
    const dialog = byId('photoCropDialog');
    const stage = byId('photoCropStage');
    const canvas = byId('photoCropCanvas');
    const zoomInput = byId('photoCropZoom');
    const zoomValue = byId('photoCropZoomValue');
    const error = byId('photoCropError');
    const pointers = new Map();
    const { source, width, height } = photo;
    const fullSide = Math.min(width, height);
    const center = { x: 0.5, y: 0.5 };
    const initialArea = { x: (width - fullSide) / 2, y: (height - fullSide) / 2, side: fullSide };
    let zoom = 1;
    let area = initialArea;
    let frame = null;
    let result = null;

    function render() {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        draw(canvas, source, area);
      });
    }

    function move(from, to, targetZoom = zoom) {
      zoom = clamp(targetZoom, 1, maxZoom);
      const side = fullSide / zoom;
      area = {
        x: clamp(area.x + from.x * area.side - to.x * side, 0, width - side),
        y: clamp(area.y + from.y * area.side - to.y * side, 0, height - side),
        side,
      };
      const percentage = Math.round(zoom * 100);
      zoomInput.value = String(percentage);
      zoomValue.textContent = percentage + '%';
      zoomInput.setAttribute('aria-valuetext', percentage + ' por ciento');
      render();
    }

    function position(event) {
      const rect = stage.getBoundingClientRect();
      return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
    }

    function midpoint(a, b) {
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    function onPointerDown(event) {
      if (event.button !== 0 || pointers.size >= 2) return;
      stage.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, position(event));
      stage.dataset.dragging = 'true';
    }

    function onPointerMove(event) {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      const next = position(event);
      pointers.set(event.pointerId, next);
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) {
        move(previous, next);
        return;
      }
      const before = Math.hypot(previous.x - other.x, previous.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      move(midpoint(previous, other), midpoint(next, other), zoom * after / Math.max(before, 0.001));
    }

    function endPointer(event) {
      pointers.delete(event.pointerId);
      if (!pointers.size) delete stage.dataset.dragging;
    }

    return new Promise((resolve, reject) => {
      const events = new AbortController();
      const listen = (element, name, fn) => element.addEventListener(name, fn, { signal: events.signal });
      function cleanup() {
        events.abort();
        if (frame !== null) cancelAnimationFrame(frame);
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        delete stage.dataset.dragging;
      }
      listen(dialog, 'close', () => {
        cleanup();
        resolve(result);
      });
      listen(owner, 'close', () => {
        result = null;
        dialog.close();
      });
      listen(stage, 'pointerdown', onPointerDown);
      listen(stage, 'pointermove', onPointerMove);
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(stage, name, endPointer);
      listen(stage, 'keydown', event => {
        const step = event.shiftKey ? 0.15 : 0.04;
        const to = { ...center };
        switch (event.key) {
          case 'ArrowLeft': to.x -= step; break;
          case 'ArrowRight': to.x += step; break;
          case 'ArrowUp': to.y -= step; break;
          case 'ArrowDown': to.y += step; break;
          default: return;
        }
        event.preventDefault();
        move(center, to);
      });
      listen(zoomInput, 'input', () => move(center, center, Number(zoomInput.value) / 100));
      listen(byId('resetPhotoCrop'), 'click', () => {
        area = initialArea;
        move(center, center, 1);
      });
      for (const id of ['cancelPhotoCrop', 'closePhotoCrop']) {
        listen(byId(id), 'click', () => dialog.close());
      }
      listen(byId('applyPhotoCrop'), 'click', () => {
        try {
          const output = document.createElement('canvas');
          output.width = output.height = size;
          draw(output, source, area);
          for (const quality of [0.88, 0.72, 0.55]) {
            const jpeg = output.toDataURL('image/jpeg', quality);
            if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= maxLength) {
              result = jpeg;
              dialog.close();
              return;
            }
          }
          throw new Error('El recorte supera el tamaño permitido.');
        } catch {
          error.textContent = 'No se pudo guardar este recorte. Ajusta el encuadre o prueba otra foto.';
          error.hidden = false;
        }
      });
      try {
        stage.dataset.shape = round ? 'circle' : 'square';
        error.hidden = true;
        move(center, center, 1);
        dialog.showModal();
        dialog.scrollTop = 0;
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }

  async function edit(file, options) {
    if (editing) return null;
    editing = true;
    let photo;
    let ownerClosed = false;
    const { owner } = options;
    const onClose = () => { ownerClosed = true; };
    owner.addEventListener('close', onClose);
    try {
      photo = await loadPhoto(file);
      if (ownerClosed || !owner.open) return null;
      if (!photo.width || !photo.height) throw new Error('La foto no tiene un tamaño válido.');
      return await chooseCrop(photo, options);
    } finally {
      owner.removeEventListener('close', onClose);
      photo?.release();
      editing = false;
    }
  }

  return { edit };
})();
