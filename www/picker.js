globalThis.FormaPicker = function setupPicker(onSelect) {
  const byId = id => document.getElementById(id);
  const dialog = byId('exercisePicker');
  const trigger = byId('exercise');
  const search = byId('exerciseSearch');
  const group = byId('groupFilter');
  const analysis = byId('analysisOnly');
  const list = byId('exerciseResults');
  const buttons = new Map();

  for (const name of [...new Set(Object.values(FormaExercises).map(e => e.group))].sort()) {
    group.add(new Option(name, name));
  }

  function result(id) {
    if (!buttons.has(id)) {
      const exercise = FormaExercises[id];
      const button = byId('exerciseOption').content.firstElementChild.cloneNode(true);
      button.value = id;
      button.querySelector('b').textContent = exercise.name;
      button.querySelector('small').textContent = exercise.group + ' · ' +
        (exercise.observe ? 'Medición libre' : exercise.hold ? 'Isometría' : 'Análisis');
      buttons.set(id, button);
    }
    const button = buttons.get(id);
    button.setAttribute('aria-current', id === trigger.value ? 'true' : 'false');
    return button;
  }

  function render() {
    const ids = FormaSearch.find(search.value, group.value, analysis.checked);
    if (!search.value.trim() && ids.includes(trigger.value)) {
      ids.unshift(...ids.splice(ids.indexOf(trigger.value), 1));
    }
    list.replaceChildren(...ids.map(result));
    list.scrollTop = 0;
    byId('clearSearch').hidden = !search.value;
    byId('noResults').hidden = !!ids.length;
    byId('resultCount').textContent = ids.length + (ids.length === 1 ? ' ejercicio' : ' ejercicios');
  }

  function reset() {
    search.value = group.value = '';
    analysis.checked = false;
    render();
    search.focus();
  }

  function select(button) {
    if (!button) return;
    dialog.close();
    if (trigger.value === button.value) return;
    trigger.value = button.value;
    onSelect();
  }

  // En Safari el teclado puede cubrir parte del diálogo sin cambiar los dvh.
  const viewport = window.visualViewport;
  function fitKeyboard() {
    dialog.style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px');
  }

  trigger.onclick = () => {
    fitKeyboard();
    viewport?.addEventListener('resize', fitKeyboard);
    dialog.showModal();
    reset();
  };
  dialog.onclose = () => viewport?.removeEventListener('resize', fitKeyboard);
  byId('closePicker').onclick = () => dialog.close();
  byId('resetFilters').onclick = reset;
  byId('clearSearch').onclick = () => {
    search.value = '';
    render();
    search.focus();
  };
  search.oninput = render;
  analysis.onchange = group.onchange = render;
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
};
