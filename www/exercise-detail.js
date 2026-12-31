// Ficha común al catálogo, rutinas, entrenamiento y diario. El diálogo de origen queda intacto.
globalThis.FormaExerciseDetail = (() => {
  const byId = id => document.getElementById(id);
  const progress = FormaExerciseProgress;
  const dialog = byId('exerciseDetail');
  const chart = byId('detailChart');
  const photo = byId('detailPhoto');
  const poster = byId('detailPoster');
  const format = value => value.toLocaleString('es-ES', { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const metrics = { rm: '1RM estimado', volume: 'Volumen de serie', kg: 'Peso máximo' };
  let api, entries, points, metric, range, active, selected, coordinates, player;
  let rowsBySet;
  let generation = 0;
  const pageSize = 12;
  const pendingPages = new Map();

  function thumbnail(button, exercise, material = '') {
    button.type = 'button';
    const details = FormaExercises[exercise];
    button.setAttribute('aria-label', 'Ver detalle de ' + (details?.name || 'ejercicio anterior'));
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.onclick = event => {
      event?.stopPropagation?.();
      open({ exercise, material });
    };
    if (details) FormaSearch.applyThumb(button, exercise, material);
    else {
      button.classList.add('custom-thumb');
      button.style.backgroundImage = 'url("' + FormaCustomExercises.defaultImage + '")';
    }
  }

  function node(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value != null) el.textContent = value;
    return el;
  }

  function svg(tag, attributes = {}, text) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    if (text != null) el.textContent = text;
    return el;
  }

  function expand(value) {
    dialog.classList.toggle('expanded-media', value);
    byId('expandDetail').setAttribute('aria-expanded', String(value));
    byId('expandDetail').setAttribute('aria-label', value ? 'Reducir imagen' : 'Ampliar imagen');
    dialog.scrollTop = 0;
  }
  byId('expandDetail').onclick = () => expand(!dialog.classList.contains('expanded-media'));
  photo.onclick = byId('expandDetail').onclick;
  byId('closeDetail').onclick = () => dialog.close();
  function clearMedia() {
    generation++;
    player?.destroy();
    player = null;
    photo.removeAttribute('src');
  }
  dialog.onclose = () => {
    if (dialog.open) return;
    clearMedia();
    byId('detailEntries').replaceChildren();
    byId('detailExtras').replaceChildren();
    chart.replaceChildren();
    lazyHistory.disconnect();
    pendingPages.clear();
    entries = points = active = coordinates = selected = rowsBySet = null;
  };

  function showMedia(exercise, material, image) {
    // El evento close puede llegar después de que se abra la siguiente ficha.
    clearMedia();
    const token = generation;
    byId('detailRotate').hidden = byId('detailPlayback').hidden = byId('detailAvatar').hidden = true;
    photo.hidden = !image;
    poster.hidden = !!image;
    if (image) {
      photo.src = image;
      photo.alt = byId('detailTitle').textContent;
      return;
    }
    const { key } = FormaSearch.applyThumb(poster, exercise, material);
    import('./avatar/player.js').then(({ start }) => {
      if (!dialog.open || token !== generation) return;
      player = start({ exercise, key, material, details: FormaExercises[exercise] });
    }).catch(error => console.warn('No se pudo iniciar el modelo 3D.', error));
  }

  function preview(title, image) {
    byId('detailTitle').textContent = title || 'Nuevo ejercicio';
    byId('detailSubtitle').textContent = 'Vista previa';
    byId('detailProgress').hidden = byId('detailHistory').hidden = true;
    dialog.showModal();
    expand(true);
    showMedia(null, '', image);
  }

  function subtitle(exercise, details, material) {
    const line = byId('detailSubtitle');
    const muscle = FormaSearch.muscles[details?.muscle];
    const options = details?.equipment || [];
    if (details?.custom || options.length < 2) {
      line.textContent = [muscle, FormaSearch.equipment[options[0]]].filter(Boolean).join(' · ');
      return;
    }
    // Las variantes de material comparten el mismo identificador y el mismo historial.
    const wrapper = node('span', 'detail-material');
    const current = node('span');
    current.setAttribute('aria-hidden', 'true');
    const select = node('select');
    select.setAttribute('aria-label', 'Material de la animación');
    for (const key of options) select.add(new Option(FormaSearch.equipment[key], key));
    select.value = options.includes(material) ? material : options[0];
    current.textContent = FormaSearch.equipment[select.value];
    select.onchange = () => {
      current.textContent = FormaSearch.equipment[select.value];
      if (!player) return showMedia(exercise, select.value, null);
      const { key } = FormaSearch.exerciseThumb(exercise, select.value);
      player.setMaterial(key, select.value);
    };
    wrapper.append(current, select);
    line.replaceChildren((muscle ? muscle + ' · ' : ''), wrapper);
  }

  function open({ exercise, material = '', plan }) {
    if (!api || dialog.open) return;
    const details = FormaExercises[exercise];
    byId('detailTitle').textContent = details?.name || 'Ejercicio anterior';
    subtitle(exercise, details, material);
    entries = progress.sessions(api.getHistory(), exercise);
    byId('detailProgress').hidden = byId('detailHistory').hidden = false;
    byId('detailPeriods').hidden = !entries.length;
    byId('detailAvatar').setAttribute('aria-label', 'Ejecución en 3D de ' + byId('detailTitle').textContent);
    dialog.showModal();
    expand(false);
    const image = !details || details.custom ? details?.photo || FormaCustomExercises.defaultImage : null;
    showMedia(exercise, material, image);
    metric = ['rm', 'kg', 'volume'].find(key => entries.some(entry => entry.best[key])) || 'rm';
    range = entries.length && !progress.points(entries, metric, '3').length ? 'all' : '3';
    active = selected = null;
    plot();
    renderHistory(exercise, plan);
  }

  function renderHistory(exercise, plan) {
    const extras = byId('detailExtras');
    extras.replaceChildren();
    const marks = api.marksText(api.getBests()[exercise]);
    if (marks) {
      const row = node('details', 'detail-marks');
      row.append(node('summary', '', 'Mejores marcas'), node('p', 'history-records', marks));
      extras.append(row);
    }
    byId('detailCount').textContent = entries.length + (entries.length === 1 ? ' entrenamiento' : ' entrenamientos');
    lazyHistory.disconnect();
    pendingPages.clear();
    rowsBySet = new WeakMap();
    const list = byId('detailEntries');
    list.replaceChildren();
    if (!entries.length) {
      list.append(node('p', 'detail-empty', 'Aquí aparecerán tus series y notas al finalizar un entrenamiento con este ejercicio.'));
      return;
    }
    list.append(historyPage(0));
    // Reservar los tramos permite ir a cualquier fecha sin construir todas las tablas intermedias.
    for (let first = pageSize; first < entries.length; first += pageSize) {
      const gap = node('div', 'more-entries');
      const more = node('button', 'text-action', 'Ver registros del ' + date.format(entries[first].at) + ' y anteriores');
      more.type = 'button';
      more.onclick = () => loadPage(first);
      gap.append(more);
      gap.style.minHeight = Math.min(pageSize, entries.length - first) * 250 + 'px';
      gap.dataset.first = first;
      pendingPages.set(first, gap);
      list.append(gap);
      lazyHistory.observe(gap);
    }
  }

  function historyPage(first) {
    const batch = document.createDocumentFragment();
    for (const entry of entries.slice(first, first + pageSize)) {
      const card = node('article', 'workout-block detail-session');
      const heading = node('div', 'session-heading');
      heading.append(node('h4', '', date.format(entry.at)), node('small', '', time.format(entry.at)));
      card.append(heading, node('p', 'session-name', entry.name));
      for (const item of entry.slots) {
        if (item.notes) card.append(node('p', 'session-notes', item.notes));
        card.append(api.setTable(item.sets, item.exercise, rowsBySet));
      }
      batch.append(card);
    }
    return batch;
  }

  function loadPage(first) {
    const gap = pendingPages.get(first);
    if (!gap) return;
    lazyHistory.unobserve(gap);
    pendingPages.delete(first);
    // Al volver hacia arriba, las notas pueden hacer que un tramo mida más de lo previsto.
    const anchor = gap.nextElementSibling;
    const top = anchor?.getBoundingClientRect().top;
    const above = anchor && top <= dialog.getBoundingClientRect().top;
    gap.replaceWith(historyPage(first));
    if (above) dialog.scrollTop += anchor.getBoundingClientRect().top - top;
  }

  const lazyHistory = new IntersectionObserver(list => {
    for (const item of list) {
      if (dialog.open && item.isIntersecting && item.target.isConnected) loadPage(Number(item.target.dataset.first));
    }
  }, { root: dialog, rootMargin: '800px 0px' });

  byId('pointLink').onclick = () => {
    const index = entries.indexOf(active);
    if (index < 0) return;
    loadPage(index - index % pageSize);
    const row = rowsBySet.get(points[selected].set);
    dialog.querySelector('.chosen-set')?.classList.remove('chosen-set');
    row.classList.add('chosen-set');
    const far = row.getBoundingClientRect().top > 5 * dialog.clientHeight;
    row.scrollIntoView({ block: 'center', behavior: reduced.matches || far ? 'instant' : 'smooth' });
  };

  function plot() {
    dialog.querySelector('.chosen-set')?.classList.remove('chosen-set');
    for (const b of byId('detailMetrics').children) b.setAttribute('aria-pressed', String(b.value === metric));
    for (const b of byId('detailPeriods').children) b.setAttribute('aria-pressed', String(b.value === range));
    points = progress.points(entries, metric, range);
    byId('detailPlot').hidden = !points.length;
    const empty = byId('noPoints');
    empty.hidden = !!points.length;
    if (!points.length) {
      chart.replaceChildren();
      coordinates = null;
      const hasData = entries.some(entry => entry.best[metric]);
      const hints = {
        rm: 'El 1RM se estima con el peso, las repeticiones y el RIR de tu mejor serie en cada entrenamiento.',
        volume: 'Se mostrará la serie con mayor volumen en cada entrenamiento (peso × repeticiones).',
        kg: 'Se mostrará el mayor peso registrado en una serie de cada entrenamiento.',
      };
      empty.textContent = !entries.length ? hints[metric] :
        hasData ? 'Sin registros en este periodo. Prueba con Histórico.' :
        metric === 'kg' ? 'Tus series no tienen peso registrado.' :
        metric === 'rm' ? 'Para estimar el 1RM necesitas series con peso y repeticiones.' :
        'El volumen de serie se calcula con el peso y las repeticiones registradas.';
      return;
    }
    const index = points.findIndex(p => p.entry === active);
    selected = index < 0 ? points.length - 1 : index;
    draw();
  }

  function draw() {
    const width = chart.clientWidth;
    if (!points?.length || !width) return;
    const { ticks, start, end, x, y } = progress.axes(points);
    const left = Math.max(...ticks.map(tick => format(tick).length)) * 6.7 + 11;
    const right = width - 11, height = 130, top = 13, base = top + height;
    coordinates = points.map(({ entry, value }) => [left + x(entry.at) * (right - left), top + y(value) * height]);
    const layer = svg('g');
    const gradient = svg('linearGradient', { id: 'progressShade', x1: 0, x2: 0, y1: 0, y2: 1 });
    for (const [offset, opacity] of [[0, .18], [1, .01]]) {
      gradient.append(svg('stop', { offset, 'stop-color': 'currentColor', 'stop-opacity': opacity }));
    }
    layer.append(gradient);
    for (const tick of ticks) {
      const line = top + y(tick) * height;
      layer.append(svg('line', { class: 'tick', x1: left, x2: right, y1: line, y2: line }),
        svg('text', { x: left - 9, y: line + 4, 'text-anchor': 'end' }, format(tick)));
    }
    const sameDay = new Date(start).toDateString() === new Date(end).toDateString();
    const span = end - start;
    const stamp = !span ? date : sameDay ? time : new Intl.DateTimeFormat('es-ES',
      span >= 300 * 86400000 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
    const short = sameDay ? span < 3 * 60000 : span < 3 * 86400000;
    const steps = !span ? 0 : short ? 1 : width < 285 ? 2 : 3;
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : .5;
      layer.append(svg('text', { x: left + t * (right - left), y: base + 21,
        'text-anchor': t === 0 ? 'start' : t === 1 ? 'end' : 'middle' }, stamp.format(start + t * span)));
    }
    if (start !== end) {
      const path = 'M' + coordinates.join(' L');
      layer.append(svg('path', { d: path + ' V' + base + ' H' + left + ' Z', fill: 'url(#progressShade)', stroke: 'none' }));
    }
    layer.append(svg('polyline', { points: coordinates.join(' '), 'stroke-width': 2.3 }));
    for (const [cx, cy] of coordinates) layer.append(svg('circle', { class: 'mark', cx, cy, r: points.length > 40 ? 2 : 3.6 }));
    layer.append(svg('line', { class: 'cursor', y2: base }), svg('circle', { class: 'halo', r: 10 }),
      svg('circle', { class: 'current', r: 5 }));
    chart.replaceChildren(layer);
    chart.setAttribute('aria-valuemax', points.length);
    choose(selected);
  }

  function choose(index) {
    if (!points?.[index]) return;
    if (index !== selected) dialog.querySelector('.chosen-set')?.classList.remove('chosen-set');
    selected = index;
    const { entry, value, set } = points[index];
    active = entry;
    byId('earlierPoint').disabled = index === 0;
    byId('laterPoint').disabled = index === points.length - 1;
    const label = date.format(entry.at) + ' · ' + time.format(entry.at);
    const amount = format(value) + ' kg';
    const source = set.reps && set.kg != null ? format(set.kg) + ' kg × ' + set.reps : 'Serie ' + set.number;
    byId('pointValue').textContent = amount;
    byId('pointStamp').textContent = label + ' · ' + source;
    byId('pointLink').setAttribute('aria-label', 'Ver serie ' + set.number + ' · ' + metrics[metric] + ' ' + amount + ' · ' + label);
    chart.setAttribute('aria-valuenow', index + 1);
    chart.setAttribute('aria-valuetext', label + ' · ' + metrics[metric] + ' ' + amount);
    const [x, y] = coordinates[index];
    const line = chart.querySelector('.cursor');
    line.setAttribute('x1', x);
    line.setAttribute('x2', x);
    line.setAttribute('y1', y);
    for (const dot of chart.querySelectorAll('.halo, .current')) {
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', y);
    }
  }

  function pick(event) {
    if (!coordinates?.length) return;
    const rect = chart.getBoundingClientRect();
    const x = (event.clientX - rect.left) * chart.clientWidth / rect.width;
    const y = (event.clientY - rect.top) * chart.clientHeight / rect.height;
    const distance = ([cx, cy]) => Math.abs(cx - x) + Math.abs(cy - y) * .01;
    const index = coordinates.reduce((best, point, i) => distance(point) < distance(coordinates[best]) ? i : best, 0);
    if (selected !== index) choose(index);
  }
  // En móvil el primer contacto también puede ser el inicio de un desplazamiento vertical.
  let gesture;
  chart.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.pointerType === 'touch') event.preventDefault();
    chart.setPointerCapture(event.pointerId);
    gesture = { x: event.clientX, y: event.clientY, horizontal: false };
    if (event.pointerType === 'mouse') pick(event);
  };
  chart.onpointermove = event => {
    if (!gesture || !chart.hasPointerCapture(event.pointerId)) return;
    const dx = Math.abs(event.clientX - gesture.x), dy = Math.abs(event.clientY - gesture.y);
    if (dx > Math.max(5, dy)) gesture.horizontal = true;
    if (gesture.horizontal) pick(event);
  };
  chart.onpointerup = event => {
    if (gesture && chart.hasPointerCapture(event.pointerId) &&
        (gesture.horizontal || Math.abs(event.clientY - gesture.y) <= 6)) pick(event);
  };
  chart.onlostpointercapture = () => { gesture = null; };
  chart.onkeydown = event => {
    const keys = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: points.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    choose(keys[event.key]);
  };
  byId('earlierPoint').onclick = () => choose(selected - 1);
  byId('laterPoint').onclick = () => choose(selected + 1);
  for (const button of byId('detailMetrics').children) button.onclick = () => { metric = button.value; plot(); };
  for (const button of byId('detailPeriods').children) button.onclick = () => { range = button.value; plot(); };
  new ResizeObserver(draw).observe(chart);

  function mount(helpers) {
    api = helpers;
    return open;
  }
  return { mount, thumbnail, preview };
})();
