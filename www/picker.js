globalThis.FormaPicker = function setupPicker(onSelect, { onCreateExercise, onDeleteExercise } = {}) {
  const byId = id => document.getElementById(id);
  const dialog = byId('exercisePicker');
  const titleEl = byId('pickerTitle');
  const trigger = byId('exercise');
  const search = byId('exerciseSearch');
  const group = byId('groupFilter');
  const material = byId('materialFilter');
  const options = byId('filterOptions');
  const matches = byId('pickerMatches');
  const analysis = byId('analysisOnly');
  const list = byId('exerciseResults');
  const { muscles, muscleSections, equipment } = FormaSearch;
  const buttons = new Map();
  let expanded = null;
  let openSection = null;
  let customPick = null;
  let currentId = trigger.value;

  function applyFigure(el, figureKey) {
    el.style.backgroundPosition = FormaSearch.musclePosition(figureKey);
  }

  function setFilter(button, key) {
    const category = button === group ? 'Grupo Muscular' : 'Material';
    const label = (button === group ? muscles : equipment)[key];
    button.value = key;
    button.querySelector('span').textContent = label || category;
    button.setAttribute('aria-label', label ? category + ', ' + label : category);
    button.classList.toggle('filtered', !!key);
    if (button === material) {
      button.querySelector('use').setAttribute('href', '#material-' + (key || 'dumbbell'));
    } else {
      applyFigure(button.querySelector('.muscle-figure'), key);
    }
  }

  function closeOptions(restoreFocus = false) {
    if (!expanded) return;
    const previous = expanded;
    expanded = null;
    openSection = null;
    previous.setAttribute('aria-expanded', 'false');
    options.hidden = true;
    matches.hidden = false;
    if (restoreFocus) previous.focus({ preventScroll: true });
  }

  function materialOption(key, name) {
    const button = byId('filterOption').content.firstElementChild.cloneNode(true);
    button.value = key;
    button.querySelector('span').textContent = name;
    button.setAttribute('aria-pressed', String(material.value === key));
    button.querySelector('.filter-icon use').setAttribute('href', key ? '#material-' + key : '#material-dumbbell');
    return button;
  }

  function muscleOption(key, name) {
    const button = byId('muscleOption').content.firstElementChild.cloneNode(true);
    button.value = key;
    button.querySelector('span:not(.muscle-figure)').textContent = name;
    button.setAttribute('aria-pressed', String(group.value === key));
    applyFigure(button.querySelector('.muscle-figure'), key || 'all');
    return button;
  }

  function renderMusclePanel(focusTarget = null) {
    const nodes = [];
    const selectedKey = group.value;

    // Opción rápida para mostrar todos los grupos sin ocupar una tarjeta grande.
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'filter-option muscle-all-option';
    allBtn.value = '';
    allBtn.setAttribute('aria-pressed', String(!selectedKey));
    const allFig = document.createElement('span');
    allFig.className = 'muscle-figure muscle-figure-mini';
    allFig.setAttribute('aria-hidden', 'true');
    applyFigure(allFig, 'all');
    const allLabel = document.createElement('span');
    allLabel.textContent = 'Todos los grupos';
    const allTick = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    allTick.setAttribute('class', 'option-tick');
    allTick.setAttribute('aria-hidden', 'true');
    const allUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    allUse.setAttribute('href', '#tick');
    allTick.append(allUse);
    allBtn.append(allFig, allLabel, allTick);
    nodes.push(allBtn);

    for (const section of muscleSections) {
      const isOpen = openSection === section.id;
      const activeInSection = section.keys.includes(selectedKey) ? muscles[selectedKey] : null;
      const wrapper = document.createElement('div');
      wrapper.className = 'muscle-section' + (isOpen ? ' open' : '');

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'muscle-section-head';
      head.dataset.section = section.id;
      head.setAttribute('aria-expanded', String(isOpen));
      head.setAttribute('aria-controls', 'muscle-sec-' + section.id);

      const fig = document.createElement('span');
      fig.className = 'muscle-figure muscle-figure-section';
      fig.setAttribute('aria-hidden', 'true');
      applyFigure(fig, section.figure);

      const copy = document.createElement('span');
      copy.className = 'muscle-section-copy';
      const title = document.createElement('b');
      title.textContent = section.name;
      const hint = document.createElement('small');
      hint.textContent = section.hint;
      copy.append(title, hint);

      const meta = document.createElement('span');
      meta.className = 'muscle-section-meta';
      const badge = document.createElement('span');
      badge.className = 'section-badge' + (activeInSection ? ' active' : '');
      badge.textContent = activeInSection || String(section.keys.length);
      const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      chevron.setAttribute('class', 'section-chevron');
      chevron.setAttribute('aria-hidden', 'true');
      const chevUse = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      chevUse.setAttribute('href', '#chevron');
      chevron.append(chevUse);
      meta.append(badge, chevron);

      head.append(fig, copy, meta);
      wrapper.append(head);

      if (isOpen) {
        const grid = document.createElement('div');
        grid.id = 'muscle-sec-' + section.id;
        grid.className = 'muscle-section-grid';
        for (const key of section.keys) {
          grid.append(muscleOption(key, muscles[key]));
        }
        wrapper.append(grid);
      }

      nodes.push(wrapper);
    }

    options.replaceChildren(...nodes);
    if (focusTarget === 'selected') {
      (options.querySelector('.filter-option[aria-pressed="true"]') || options.querySelector('button'))?.focus();
    } else if (focusTarget) {
      options.querySelector(`[data-section="${focusTarget}"]`)?.focus();
    }
  }

  function toggleOptions(button) {
    if (button === expanded) return closeOptions(true);
    closeOptions();
    expanded = button;
    button.setAttribute('aria-expanded', 'true');
    const isGroup = button === group;
    options.setAttribute('aria-label', isGroup ? 'Grupo Muscular' : 'Material');
    options.classList.toggle('muscle-sections', isGroup);
    if (isGroup) {
      // Si hay un músculo activo, abre solo su bloque; si no, muestra los 3 bloques limpios sin desplegar.
      const match = muscleSections.find(sec => sec.keys.includes(group.value));
      openSection = match ? match.id : null;
      renderMusclePanel('selected');
    } else {
      const choices = Object.entries(equipment).map(([key, name]) => materialOption(key, name));
      choices.unshift(materialOption('', 'Todos los materiales'));
      options.replaceChildren(...choices);
      options.querySelector('[aria-pressed="true"]')?.focus();
    }
    matches.hidden = true;
    options.hidden = false;
    options.scrollTop = 0;
  }

  function result(id) {
    const exercise = FormaExercises[id];
    if (!buttons.has(id)) {
      const button = byId('exerciseOption').content.firstElementChild.cloneNode(true);
      button.value = id;
      if (exercise.custom && onDeleteExercise) {
        const row = document.createElement('div');
        row.className = 'exercise-option-row';
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'icon-btn danger exercise-delete-btn';
        del.value = id;
        del.setAttribute('aria-label', 'Eliminar ' + exercise.name);
        del.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>';
        row.append(button, del);
        buttons.set(id, row);
      } else {
        buttons.set(id, button);
      }
    }
    const itemNode = buttons.get(id);
    const button = itemNode.matches('button.exercise-option') ? itemNode : itemNode.querySelector('button.exercise-option');
    const titleEl = button.querySelector('b');
    if (titleEl.textContent !== exercise.name) titleEl.textContent = exercise.name;
    const muscle = muscles[group.value || exercise.muscle];
    const customType = exercise.custom ? globalThis.FormaCustomExercises?.getTrackingType?.(exercise) : null;
    const gear = material.value ? equipment[material.value] : exercise.equipment.map(key => equipment[key]).join(' / ');
    const mode = exercise.observe ? 'Medición libre' : exercise.hold ? 'Isometría' : 'Análisis';
    const caption = exercise.custom
      ? [muscle, gear, customType?.short || customType?.label, 'Personalizado'].filter(Boolean).join(' · ')
      : [muscle, gear, mode].join(' · ');
    const thumbEl = button.querySelector('.exercise-thumb');
    FormaExerciseDetail.thumbnail(thumbEl, id, material.value);
    const subtitle = button.querySelector('small');
    if (subtitle.textContent !== caption) {
      subtitle.textContent = caption;
    }
    button.setAttribute('aria-current', id === currentId ? 'true' : 'false');
    return itemNode;
  }

  function render() {
    const ids = FormaSearch.find(search.value, group.value, analysis.checked, material.value);
    if (!search.value.trim() && currentId && ids.includes(currentId)) {
      ids.unshift(...ids.splice(ids.indexOf(currentId), 1));
    }
    list.replaceChildren(...ids.map(result));
    list.scrollTop = 0;
    const queryText = search.value.trim();
    byId('clearSearch').hidden = !search.value;
    byId('noResults').hidden = !!ids.length;
    const emptyCreateLabel = byId('createFromSearch')?.querySelector('span');
    if (emptyCreateLabel) {
      emptyCreateLabel.textContent = queryText
        ? 'Crear «' + (queryText.length > 26 ? queryText.slice(0, 25) + '…' : queryText) + '»'
        : 'Crear ejercicio';
    }
    byId('resultCount').textContent = ids.length + (ids.length === 1 ? ' ejercicio' : ' ejercicios');
  }

  function reset() {
    closeOptions();
    search.value = '';
    setFilter(group, '');
    setFilter(material, '');
    analysis.checked = false;
    render();
    if (window.matchMedia('(pointer: fine)').matches) search.focus();
  }

  function selectId(id) {
    if (!id) return;
    const handler = customPick;
    customPick = null;
    dialog.close();
    if (handler) {
      handler(id);
      return;
    }
    if (trigger.value === id) return;
    trigger.value = id;
    onSelect();
  }

  function select(button) {
    if (!button) return;
    selectId(button.value);
  }

  // En Safari el teclado puede cubrir parte del diálogo sin cambiar los dvh.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    dialog.style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px');
  }

  function open(optionsConfig = null) {
    customPick = optionsConfig?.onPick ?? null;
    currentId = optionsConfig ? (optionsConfig.selected ?? null) : trigger.value;
    titleEl.textContent = optionsConfig?.title || 'Elegir ejercicio';
    fitKeyboard();
    viewport?.addEventListener('resize', fitKeyboard);
    dialog.showModal();
    reset();
  }

  trigger.onclick = () => open();
  dialog.onclose = () => {
    closeOptions();
    customPick = null;
    titleEl.textContent = 'Elegir ejercicio';
    viewport?.removeEventListener('resize', fitKeyboard);
  };
  byId('closePicker').onclick = () => dialog.close();
  byId('resetFilters').onclick = reset;
  const openCreator = () => {
    if (!onCreateExercise) return;
    onCreateExercise({
      initialName: search.value.trim(),
      onCreated(exercise) {
        if (dialog.open) selectId(exercise.id);
      },
    });
  };
  if (byId('pickerCreateExercise')) byId('pickerCreateExercise').onclick = openCreator;
  if (byId('createFromSearch')) byId('createFromSearch').onclick = openCreator;
  byId('clearSearch').onclick = () => {
    search.value = '';
    render();
    search.focus();
  };
  search.onfocus = () => closeOptions();
  search.oninput = render;
  analysis.onchange = render;
  group.onclick = () => toggleOptions(group);
  material.onclick = () => toggleOptions(material);
  options.onclick = event => {
    const sectionBtn = event.target.closest('.muscle-section-head');
    if (sectionBtn) {
      const id = sectionBtn.dataset.section;
      openSection = openSection === id ? null : id;
      renderMusclePanel(id);
      const sectionEl = options.querySelector(`[data-section="${id}"]`)?.closest('.muscle-section');
      sectionEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    const option = event.target.closest('.filter-option');
    if (!option) return;
    setFilter(expanded, option.value);
    closeOptions(true);
    render();
  };
  options.onkeydown = event => {
    const focusables = [...options.querySelectorAll('button')];
    const index = focusables.indexOf(event.target);
    if (index < 0) return;
    const inGrid = event.target.closest('.muscle-section-grid');
    if (inGrid && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const cols = getComputedStyle(inGrid).gridTemplateColumns.split(' ').length;
      const gridItems = [...inGrid.children];
      const gIdx = gridItems.indexOf(event.target);
      const next = gridItems[gIdx + (event.key === 'ArrowDown' ? cols : -cols)];
      if (next) {
        event.preventDefault();
        next.focus();
        return;
      }
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      focusables[index + 1]?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      focusables[index - 1]?.focus();
    }
  };
  dialog.oncancel = event => {
    if (expanded) {
      event.preventDefault();
      closeOptions(true);
    }
  };
  list.onclick = event => {
    const delBtn = event.target.closest('.exercise-delete-btn');
    if (delBtn) {
      event.stopPropagation();
      const details = FormaExercises[delBtn.value];
      if (details) onDeleteExercise?.({ id: delBtn.value, name: details.name });
      return;
    }
    select(event.target.closest('button.exercise-option'));
  };
  search.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && search.value.trim()) {
      event.preventDefault();
      select(list.querySelector('button.exercise-option'));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.querySelector('button.exercise-option')?.focus();
    }
  };
  list.onkeydown = event => {
    const items = [...list.querySelectorAll('button.exercise-option')];
    const idx = items.indexOf(event.target);
    if (idx < 0) return;
    if (event.key === 'ArrowDown') items[idx + 1]?.focus();
    else if (event.key === 'ArrowUp') (items[idx - 1] || search).focus();
    else return;
    event.preventDefault();
  };

  return {
    open,
    refresh: () => { if (dialog.open) render(); },
    forget: id => { buttons.delete(id); },
  };
};
