globalThis.FormaPicker = function setupPicker(onSelect) {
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
  const { muscles, equipment } = FormaSearch;
  const backView = new Set(['abductors', 'triceps', 'traps', 'upper_back', 'lats', 'lower_back',
    'glutes', 'hamstrings', 'calves']);
  const buttons = new Map();
  let expanded = null;
  let customPick = null;
  let currentId = trigger.value;

  function setFilter(button, key) {
    const category = button === group ? 'Grupo Muscular' : 'Material';
    const label = (button === group ? muscles : equipment)[key];
    button.value = key;
    button.querySelector('span').textContent = label || category;
    button.setAttribute('aria-label', label ? category + ', ' + label : category);
    button.classList.toggle('filtered', !!key);
    if (button === material) {
      button.querySelector('use').setAttribute('href', '#material-' + (key || 'dumbbell'));
    }
  }

  function closeOptions(restoreFocus = false) {
    if (!expanded) return;
    const previous = expanded;
    expanded = null;
    previous.setAttribute('aria-expanded', 'false');
    options.hidden = true;
    matches.hidden = false;
    if (restoreFocus) previous.focus({ preventScroll: true });
  }

  function filterOption(key, name) {
    const button = byId('filterOption').content.firstElementChild.cloneNode(true);
    button.value = key;
    button.querySelector('span').textContent = name;
    button.setAttribute('aria-pressed', String(expanded.value === key));
    const icon = button.querySelector('.filter-icon');
    if (expanded === group) {
      icon.classList.add('muscle-map');
      const figure = key === 'cardio' ? 'cardio' : backView.has(key) ? 'back' : 'front';
      icon.querySelector('use').setAttribute('href', '#figure-' + figure);
      if (key === 'full_body') icon.classList.add('whole-body');
      else if (key) icon.style.setProperty('--muscle-' + key, 'var(--highlight)');
    } else {
      icon.querySelector('use').setAttribute('href', key ? '#material-' + key : '#material-dumbbell');
    }
    return button;
  }

  function toggleOptions(button) {
    if (button === expanded) return closeOptions(true);
    closeOptions();
    expanded = button;
    button.setAttribute('aria-expanded', 'true');
    const isGroup = button === group;
    const categories = isGroup ? muscles : equipment;
    const choices = Object.entries(categories).map(([key, name]) => filterOption(key, name));
    choices.unshift(filterOption('', isGroup ? 'Todos' : 'Todos los materiales'));
    options.setAttribute('aria-label', isGroup ? 'Grupo Muscular' : 'Material');
    options.classList.toggle('muscle-grid', isGroup);
    options.replaceChildren(...choices);
    matches.hidden = true;
    options.hidden = false;
    options.scrollTop = 0;
    options.querySelector('[aria-pressed="true"]').focus();
  }

  function result(id) {
    const exercise = FormaExercises[id];
    if (!buttons.has(id)) {
      const button = byId('exerciseOption').content.firstElementChild.cloneNode(true);
      button.value = id;
      button.querySelector('b').textContent = exercise.name;
      buttons.set(id, button);
    }
    const button = buttons.get(id);
    const icon = material.value || exercise.equipment[0];
    const muscle = muscles[group.value || exercise.muscle];
    const gear = material.value ? equipment[material.value] : exercise.equipment.map(key => equipment[key]).join(' / ');
    const mode = exercise.observe ? 'Medición libre' : exercise.hold ? 'Isometría' : 'Análisis';
    const caption = [muscle, gear, mode].join(' · ');
    const subtitle = button.querySelector('small');
    if (subtitle.textContent !== caption) {
      button.querySelector('use').setAttribute('href', '#material-' + icon);
      subtitle.textContent = caption;
    }
    button.setAttribute('aria-current', id === currentId ? 'true' : 'false');
    return button;
  }

  function render() {
    const ids = FormaSearch.find(search.value, group.value, analysis.checked, material.value);
    if (!search.value.trim() && currentId && ids.includes(currentId)) {
      ids.unshift(...ids.splice(ids.indexOf(currentId), 1));
    }
    list.replaceChildren(...ids.map(result));
    list.scrollTop = 0;
    byId('clearSearch').hidden = !search.value;
    byId('noResults').hidden = !!ids.length;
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

  function select(button) {
    if (!button) return;
    const handler = customPick;
    customPick = null;
    dialog.close();
    if (handler) {
      handler(button.value);
      return;
    }
    if (trigger.value === button.value) return;
    trigger.value = button.value;
    onSelect();
  }

  // En Safari el teclado puede cubrir parte del diálogo sin cambiar los dvh.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    dialog.style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px');
  }

  function open(options = null) {
    customPick = options?.onPick ?? null;
    currentId = options ? (options.selected ?? null) : trigger.value;
    titleEl.textContent = options?.title || 'Elegir ejercicio';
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
    const option = event.target.closest('button');
    if (!option) return;
    setFilter(expanded, option.value);
    closeOptions(true);
    render();
  };
  options.onkeydown = event => {
    const button = event.target;
    const columns = getComputedStyle(options).gridTemplateColumns.split(' ').length;
    const offsets = { ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 };
    if (!Object.hasOwn(offsets, event.key)) return;
    event.preventDefault();
    const index = Array.prototype.indexOf.call(options.children, button);
    options.children[index + offsets[event.key]]?.focus();
  };
  dialog.oncancel = event => {
    if (expanded) {
      event.preventDefault();
      closeOptions(true);
    }
  };
  list.onclick = event => select(event.target.closest('button'));
  search.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && search.value.trim()) {
      event.preventDefault();
      select(list.firstElementChild);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list.firstElementChild?.focus();
    }
  };
  list.onkeydown = event => {
    const button = event.target;
    if (event.key === 'ArrowDown') button.nextElementSibling?.focus();
    else if (event.key === 'ArrowUp') (button.previousElementSibling || search).focus();
    else return;
    event.preventDefault();
  };

  return { open };
};
