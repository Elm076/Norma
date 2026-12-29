// Gestión y persistencia local de rutinas de entrenamiento.
globalThis.FormaRoutines = (() => {
  const storageKey = 'forma.routines.v1';
  const activeKey = 'forma.routines.active.v1';
  const initialImportKey = 'forma.routines.hevy-initial.v1';
  const maxNameLength = 60;
  const maxSets = 20;
  const maxKg = 999;
  const maxNotesLength = 4000;

  const clone = value => JSON.parse(JSON.stringify(value));
  const round2 = value => Math.round(value * 100) / 100;
  const formatNum = value => String(round2(value)).replace('.', ',');
  const notesText = value => typeof value === 'string' ? value.trim() : '';

  function itemDetails(raw) {
    const plan = FormaHevyRoutines.normalizePlan(raw.plan);
    return {
      notes: notesText(raw.notes).slice(0, maxNotesLength),
      ...(plan && { plan }),
    };
  }

  function parseDecimal(raw, fallback = 0) {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
    const text = String(raw ?? '').trim().replace(',', '.');
    if (!text) return fallback;
    if (!/^\d*(\.\d{0,2})?$/.test(text)) return NaN;
    return Number(text);
  }

  function defaultKg(id) {
    return id === 'bench' || id === 'squat' ? 20 : 0;
  }

  function normalizeItem(raw, exercises) {
    if (!raw || typeof raw !== 'object') return null;
    if (!exercises || !Object.hasOwn(exercises, raw.exercise)) return null;
    const details = exercises[raw.exercise];
    const goal = Number(raw.goal) === 1 ? 1 : 0;
    const parsedSets = Number(raw.sets);
    const sets = Number.isFinite(parsedSets) ? Math.min(maxSets, Math.max(1, Math.round(parsedSets))) : 3;
    const parsedKg = parseDecimal(raw.kg, 0);
    if (!Number.isFinite(parsedKg) || parsedKg < 0 || parsedKg > maxKg) return null;
    const parsedBody = details.load === 'system' ? parseDecimal(raw.bodyKg, 0) : 0;
    if (!Number.isFinite(parsedBody) || parsedBody < 0 || parsedBody > maxKg) return null;
    const rawRatio = Number(raw.ratio);
    const ratio = details.load === 'pulley' && (rawRatio === 1 || rawRatio === 0.5) ? rawRatio : 0;
    return {
      exercise: raw.exercise,
      goal,
      sets,
      kg: round2(parsedKg),
      bodyKg: round2(parsedBody),
      ratio,
      ...itemDetails(raw),
    };
  }

  function normalizeRoutine(raw, exercises) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, maxNameLength) : '';
    if (!name || !Array.isArray(raw.items)) return null;
    const items = raw.items.map(item => normalizeItem(item, exercises)).filter(Boolean);
    if (!items.length) return null;
    const now = Date.now();
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : makeId();
    const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
    const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;
    return { id, name, items, createdAt, updatedAt };
  }

  function makeId() {
    return 'rt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function validateDraft(input, exercises) {
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) return { error: 'Indica un nombre para la rutina.' };
    if (name.length > maxNameLength) return { error: 'El nombre puede tener como máximo ' + maxNameLength + ' caracteres.' };
    if (!Array.isArray(input.items) || !input.items.length) {
      return { error: 'Añade al menos un ejercicio a la rutina.' };
    }
    const items = [];
    for (let i = 0; i < input.items.length; i++) {
      const raw = input.items[i];
      if (!exercises || !Object.hasOwn(exercises, raw?.exercise)) {
        return { error: 'El ejercicio #' + (i + 1) + ' no existe en el catálogo.' };
      }
      const details = exercises[raw.exercise];
      if (notesText(raw.notes).length > maxNotesLength) {
        return { error: 'Las notas de ' + details.name + ' pueden tener hasta ' + maxNotesLength + ' caracteres.' };
      }
      const sets = Number(raw.sets);
      if (!Number.isInteger(sets) || sets < 1 || sets > maxSets) {
        return { error: 'Revisa las series de ' + details.name + ' (entre 1 y ' + maxSets + ').' };
      }
      const kg = parseDecimal(raw.kg, 0);
      if (!Number.isFinite(kg) || kg < 0 || kg > maxKg) {
        return { error: 'Revisa el peso de ' + details.name + ' (entre 0 y ' + maxKg + ' kg).' };
      }
      const bodyKg = details.load === 'system' ? parseDecimal(raw.bodyKg, 0) : 0;
      if (!Number.isFinite(bodyKg) || bodyKg < 0 || bodyKg > maxKg) {
        return { error: 'Revisa el peso corporal en ' + details.name + '.' };
      }
      const ratio = details.load === 'pulley' && [1, 0.5].includes(Number(raw.ratio)) ? Number(raw.ratio) : 0;
      items.push({
        exercise: raw.exercise,
        goal: Number(raw.goal) === 1 ? 1 : 0,
        sets,
        kg: round2(kg),
        bodyKg: round2(bodyKg),
        ratio,
        ...itemDetails(raw),
      });
    }
    return { name, items };
  }

  function createStore(storage = globalThis.localStorage, exercises = globalThis.FormaExercises) {
    let routines = [];
    let activeId = null;

    function readRaw(key) {
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    }

    function writeRaw(key, value) {
      if (!storage) return true;
      try {
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    }

    function load() {
      const raw = readRaw(storageKey);
      let parsed = [];
      if (raw) {
        try {
          const data = JSON.parse(raw);
          if (Array.isArray(data)) parsed = data;
        } catch {
          parsed = [];
        }
      }
      const seen = new Set();
      routines = [];
      for (const entry of parsed) {
        const clean = normalizeRoutine(entry, exercises);
        if (!clean || seen.has(clean.id)) continue;
        seen.add(clean.id);
        routines.push(clean);
      }
      const savedActive = readRaw(activeKey);
      activeId = routines.some(r => r.id === savedActive) ? savedActive : null;
      return list();
    }

    function list() {
      return clone(routines);
    }

    function get(id) {
      const found = routines.find(r => r.id === id);
      return found ? clone(found) : null;
    }

    function getActiveId() {
      return routines.some(r => r.id === activeId) ? activeId : null;
    }

    function setActiveId(id) {
      const next = routines.some(r => r.id === id) ? id : null;
      activeId = next;
      writeRaw(activeKey, next);
      return activeId;
    }

    function save(input) {
      const checked = validateDraft(input, exercises);
      if (checked.error) return { ok: false, error: checked.error };
      const now = Date.now();
      const index = input?.id ? routines.findIndex(r => r.id === input.id) : -1;
      const existing = index >= 0 ? routines[index] : null;
      const record = {
        id: existing ? existing.id : (typeof input?.id === 'string' && input.id.trim() ? input.id.trim() : makeId()),
        name: checked.name,
        items: checked.items,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      const next = existing
        ? routines.map((r, i) => (i === index ? record : r))
        : [record, ...routines];
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar la rutina en el dispositivo. Comprueba el almacenamiento.' };
      }
      routines = next;
      return { ok: true, routine: clone(record) };
    }

    function remove(id) {
      const next = routines.filter(r => r.id !== id);
      if (next.length === routines.length) return { ok: false, error: 'Rutina no encontrada.' };
      if (!writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo actualizar el almacenamiento del dispositivo.' };
      }
      routines = next;
      if (activeId === id) setActiveId(null);
      return { ok: true };
    }

    function importHevy(data) {
      let candidates;
      try {
        candidates = FormaHevyRoutines.convert(data, exercises);
      } catch (error) {
        return { ok: false, error: error.message };
      }
      if (storage) load();
      const known = new Set(routines.map(routine => routine.id));
      const imported = [];
      const now = Date.now();
      for (const candidate of candidates) {
        if (known.has(candidate.id)) continue;
        const checked = validateDraft(candidate, exercises);
        if (checked.error) return { ok: false, error: candidate.name + ' · ' + checked.error };
        imported.push({ id: candidate.id, ...checked, createdAt: now, updatedAt: now });
        known.add(candidate.id);
      }
      const next = [...routines, ...imported];
      if (imported.length && !writeRaw(storageKey, JSON.stringify(next))) {
        return { ok: false, error: 'No se pudieron guardar las rutinas en el dispositivo.' };
      }
      routines = next;
      return { ok: true, added: imported.length, existing: candidates.length - imported.length };
    }

    function importInitialHevy(data) {
      if (!data || readRaw(initialImportKey)) return;
      const result = importHevy(data);
      if (result.ok) writeRaw(initialImportKey, '1');
      return result;
    }

    load();
    return { load, list, get, save, remove, importHevy, importInitialHevy, getActiveId, setActiveId };
  }

  function itemSummary(item, exercises) {
    const details = exercises[item.exercise];
    const parts = [item.sets + (item.sets === 1 ? ' serie' : ' series')];
    if (item.kg > 0) parts.push(formatNum(item.kg) + ' kg');
    if (details?.load === 'system' && item.bodyKg > 0) parts.push(formatNum(item.bodyKg) + ' kg corp.');
    if (details?.load === 'pulley' && item.ratio) parts.push(item.ratio === 1 ? '1:1' : '2:1');
    if (details?.goals?.[item.goal]) parts.push(details.goals[item.goal]);
    return parts.join(' · ');
  }

  function setSummary(set) {
    const types = { warmup: 'Calentamiento', failure: 'Al fallo', dropset: 'Descendente' };
    const values = [];
    if (set.weight_kg !== null) values.push(formatNum(set.weight_kg) + ' kg');
    if (set.rep_range) values.push(set.rep_range.start + '–' + set.rep_range.end + ' rep.');
    else if (set.reps !== null) values.push(set.reps + ' rep.');
    if (set.duration_seconds !== null) values.push(set.duration_seconds + ' s');
    if (set.distance_meters !== null) values.push(formatNum(set.distance_meters) + ' m');
    if (set.custom_metric !== null) values.push(formatNum(set.custom_metric));
    if (types[set.type]) values.push(types[set.type]);
    return values.join(' · ') || 'Sin objetivo registrado';
  }

  function mount({ picker, onApply, onAnalyze, onChange, exercises = globalThis.FormaExercises }) {
    const byId = id => document.getElementById(id);
    const store = createStore(globalThis.localStorage, exercises);
    const listEl = byId('routineList');
    const emptyEl = byId('routinesEmpty');
    const countEl = byId('routineCount');
    const activePanel = byId('activeRoutine');
    const activeName = byId('activeRoutineName');
    const activeSteps = byId('activeRoutineSteps');
    const importButton = byId('importHevy');
    const hevyFile = byId('hevyFile');
    const importStatus = byId('hevyImportStatus');
    const initialImport = store.importInitialHevy(globalThis.FormaInitialHevyRoutines);
    if (initialImport && !initialImport.ok) {
      importStatus.hidden = false;
      importStatus.textContent = initialImport.error;
    }
    const dialog = byId('routineEditor');
    const nameInput = byId('routineName');
    const draftList = byId('routineDraftList');
    const draftCount = byId('draftCount');
    const errorEl = byId('routineError');
    const deleteBtn = byId('deleteRoutine');
    const editorTitle = byId('routineEditorTitle');

    let activeItemIndex = -1;
    let draft = null;
    let confirmDelete = false;

    function showError(message = '') {
      errorEl.hidden = !message;
      errorEl.textContent = message;
    }

    function applyItem(routine, index, openAnalysis = false) {
      const item = routine?.items?.[index];
      if (!item) return;
      store.setActiveId(routine.id);
      activeItemIndex = index;
      if (openAnalysis && onAnalyze) onAnalyze(item);
      else onApply(item);
      render();
    }

    function makeStepVisual(exerciseId, index, thumbClass) {
      const visual = document.createElement('span');
      visual.className = 'step-visual';
      const thumbEl = document.createElement('span');
      thumbEl.className = 'exercise-thumb ' + thumbClass;
      thumbEl.setAttribute('aria-hidden', 'true');
      const thumb = globalThis.FormaSearch?.exerciseThumb?.(exerciseId);
      if (thumb) {
        thumbEl.dataset.thumb = thumb.key;
        thumbEl.style.backgroundPosition = thumb.position;
      }
      const num = document.createElement('span');
      num.className = 'step-num';
      num.textContent = String(index + 1);
      visual.append(thumbEl, num);
      return visual;
    }

    function buildStepExtra(item) {
      if (!item?.notes && !item?.plan) return null;
      const extra = document.createElement('div');
      extra.className = 'routine-step-extra';
      if (item.notes) {
        const notes = document.createElement('p');
        notes.className = 'routine-notes';
        notes.textContent = item.notes;
        extra.append(notes);
      }
      if (item.plan) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        const rest = item.plan.restSeconds;
        summary.textContent = 'Series de Hevy' + (rest ? ' · ' + rest + ' s de descanso' : '');
        const list = document.createElement('ol');
        for (const set of item.plan.sets) {
          const row = document.createElement('li');
          row.textContent = setSummary(set);
          list.append(row);
        }
        details.append(summary, list);
        extra.append(details);
      }
      return extra;
    }

    function renderActive(routines) {
      const active = routines.find(r => r.id === store.getActiveId());
      activePanel.hidden = !active;
      if (!active) return null;
      activeName.textContent = active.name;
      activeSteps.dataset.routine = active.id;
      activeSteps.replaceChildren();
      active.items.forEach((item, index) => {
        const details = exercises[item.exercise];
        if (!details) return;
        const isCurrent = index === activeItemIndex;
        const card = document.createElement('div');
        card.className = 'routine-step-card';
        card.setAttribute('aria-current', isCurrent ? 'true' : 'false');

        const row = document.createElement('div');
        row.className = 'routine-step-row';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'routine-step';
        btn.setAttribute('aria-current', isCurrent ? 'true' : 'false');
        const visual = makeStepVisual(item.exercise, index, 'routine-step-thumb');
        const body = document.createElement('span');
        body.className = 'step-body';
        const title = document.createElement('b');
        title.textContent = details.name;
        const meta = document.createElement('small');
        meta.textContent = itemSummary(item, exercises);
        body.append(title, meta);
        btn.append(visual, body);
        btn.onclick = () => applyItem(active, index, false);

        const analyzeBtn = document.createElement('button');
        analyzeBtn.type = 'button';
        analyzeBtn.className = 'routine-step-go';
        analyzeBtn.setAttribute('aria-label', 'Analizar ' + details.name);
        analyzeBtn.innerHTML = '<svg aria-hidden="true"><use href="#camera"/></svg><span>Analizar</span>';
        analyzeBtn.onclick = () => applyItem(active, index, true);

        row.append(btn, analyzeBtn);
        card.append(row);

        const extra = buildStepExtra(item);
        if (extra) card.append(extra);
        activeSteps.append(card);
      });
      byId('editActiveRoutine').onclick = () => openEditor(active);
      byId('closeActiveRoutine').onclick = () => {
        store.setActiveId(null);
        activeItemIndex = -1;
        render();
      };
      return active;
    }

    function render() {
      const routines = store.list();
      const activeId = store.getActiveId();
      countEl.textContent = String(routines.length);
      countEl.hidden = !routines.length;
      emptyEl.hidden = !!routines.length;
      listEl.hidden = !routines.length;
      listEl.replaceChildren();

      for (const routine of routines) {
        const card = document.createElement('div');
        card.className = 'routine-card' + (routine.id === activeId ? ' active' : '');
        const totalSets = routine.items.reduce((sum, item) => sum + item.sets, 0);
        const previewNames = routine.items
          .map(item => exercises[item.exercise]?.name)
          .filter(Boolean);

        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'routine-card-main';
        mainBtn.setAttribute('aria-pressed', routine.id === activeId ? 'true' : 'false');

        const title = document.createElement('b');
        title.textContent = routine.name;
        const stats = document.createElement('span');
        stats.className = 'routine-card-stats';
        stats.textContent = routine.items.length + (routine.items.length === 1 ? ' ejercicio' : ' ejercicios') +
          ' · ' + totalSets + (totalSets === 1 ? ' serie' : ' series');
        const preview = document.createElement('small');
        preview.textContent = previewNames.join(' · ');

        mainBtn.append(title, stats, preview);
        mainBtn.onclick = () => {
          if (store.getActiveId() === routine.id) {
            store.setActiveId(null);
            activeItemIndex = -1;
            render();
          } else {
            applyItem(routine, 0, false);
            activePanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        };

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'routine-edit';
        editBtn.setAttribute('aria-label', 'Editar ' + routine.name);
        editBtn.innerHTML = '<svg aria-hidden="true"><use href="#edit"/></svg>';
        editBtn.onclick = event => {
          event.stopPropagation();
          openEditor(routine);
        };

        card.append(mainBtn, editBtn);
        listEl.append(card);
      }

      const active = renderActive(routines);
      onChange?.({ active, activeIndex: activeItemIndex, count: routines.length });
    }

    function renderDraft() {
      const count = draft.items.length;
      draftCount.textContent = count + (count === 1 ? ' ejercicio' : ' ejercicios');
      draftList.replaceChildren();
      if (!count) {
        const empty = document.createElement('div');
        empty.className = 'draft-empty';
        empty.textContent = 'Añade ejercicios del catálogo para construir tu rutina.';
        draftList.append(empty);
        return;
      }

      draft.items.forEach((item, index) => {
        const details = exercises[item.exercise];
        if (!details) return;
        const row = document.createElement('div');
        row.className = 'draft-item';

        const top = document.createElement('div');
        top.className = 'draft-item-head';
        const info = document.createElement('div');
        info.className = 'draft-item-info';
        const visual = makeStepVisual(item.exercise, index, 'draft-thumb');
        const textWrap = document.createElement('div');
        const title = document.createElement('b');
        title.textContent = details.name;
        const sub = document.createElement('small');
        sub.textContent = details.group + ' · ' + (details.observe ? 'Medición libre' : details.hold ? 'Isometría' : 'Análisis');
        textWrap.append(title, sub);
        info.append(visual, textWrap);

        const tools = document.createElement('div');
        tools.className = 'draft-item-tools';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'icon-btn';
        up.setAttribute('aria-label', 'Subir ' + details.name);
        up.disabled = index === 0;
        up.innerHTML = '<svg aria-hidden="true"><use href="#up"/></svg>';
        up.onclick = () => {
          [draft.items[index - 1], draft.items[index]] = [draft.items[index], draft.items[index - 1]];
          renderDraft();
        };
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'icon-btn';
        down.setAttribute('aria-label', 'Bajar ' + details.name);
        down.disabled = index === count - 1;
        down.innerHTML = '<svg aria-hidden="true"><use href="#down"/></svg>';
        down.onclick = () => {
          [draft.items[index + 1], draft.items[index]] = [draft.items[index], draft.items[index + 1]];
          renderDraft();
        };
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'icon-btn danger';
        del.setAttribute('aria-label', 'Quitar ' + details.name);
        del.innerHTML = '<svg aria-hidden="true"><use href="#close"/></svg>';
        del.onclick = () => {
          draft.items.splice(index, 1);
          showError('');
          renderDraft();
        };
        tools.append(up, down, del);
        top.append(info, tools);

        const fields = document.createElement('div');
        fields.className = 'draft-fields';

        const goalLabel = document.createElement('label');
        goalLabel.className = 'draft-field draft-goal';
        const goalSpan = document.createElement('span');
        goalSpan.textContent = details.observe ? 'Articulación' : 'Objetivo';
        const goalSelect = document.createElement('select');
        for (const i of [0, 1]) {
          const text = details.variants?.[i] ? details.goals[i] + ' · ' + details.variants[i] : details.goals[i];
          goalSelect.add(new Option(text, String(i)));
        }
        goalSelect.value = String(item.goal);
        goalSelect.onchange = () => { item.goal = Number(goalSelect.value); };
        goalLabel.append(goalSpan, goalSelect);

        const setsLabel = document.createElement('label');
        setsLabel.className = 'draft-field';
        const setsSpan = document.createElement('span');
        setsSpan.textContent = 'Series';
        const setsInput = document.createElement('input');
        setsInput.type = 'number';
        setsInput.min = '1';
        setsInput.max = String(maxSets);
        setsInput.inputMode = 'numeric';
        setsInput.value = String(item.sets);
        setsInput.oninput = () => { item.sets = Number(setsInput.value); };
        setsLabel.append(setsSpan, setsInput);

        const kgLabel = document.createElement('label');
        kgLabel.className = 'draft-field';
        const kgSpan = document.createElement('span');
        kgSpan.textContent = details.load === 'system' ? 'Lastre (kg)' : item.plan ? 'Peso inicial (kg)' : 'Peso (kg)';
        const kgInput = document.createElement('input');
        kgInput.type = 'text';
        kgInput.inputMode = 'decimal';
        kgInput.maxLength = 6;
        kgInput.placeholder = '0';
        kgInput.value = formatNum(item.kg);
        kgInput.oninput = () => { item.kg = kgInput.value; };
        kgLabel.append(kgSpan, kgInput);

        fields.append(goalLabel, setsLabel, kgLabel);

        if (details.load === 'system') {
          const bodyLabel = document.createElement('label');
          bodyLabel.className = 'draft-field';
          const bodySpan = document.createElement('span');
          bodySpan.textContent = 'Corporal (kg)';
          const bodyInput = document.createElement('input');
          bodyInput.type = 'text';
          bodyInput.inputMode = 'decimal';
          bodyInput.maxLength = 6;
          bodyInput.placeholder = 'Opcional';
          bodyInput.value = item.bodyKg ? formatNum(item.bodyKg) : '';
          bodyInput.oninput = () => { item.bodyKg = bodyInput.value; };
          bodyLabel.append(bodySpan, bodyInput);
          fields.append(bodyLabel);
        }

        if (details.load === 'pulley') {
          const pulleyLabel = document.createElement('label');
          pulleyLabel.className = 'draft-field';
          const pulleySpan = document.createElement('span');
          pulleySpan.textContent = 'Polea';
          const pulleySelect = document.createElement('select');
          pulleySelect.add(new Option('Desconocida', '0'));
          pulleySelect.add(new Option('1:1 · Directa', '1'));
          pulleySelect.add(new Option('2:1 · Mitad', '0.5'));
          pulleySelect.value = String(item.ratio || 0);
          pulleySelect.onchange = () => { item.ratio = Number(pulleySelect.value); };
          pulleyLabel.append(pulleySpan, pulleySelect);
          fields.append(pulleyLabel);
        }

        const notesLabel = document.createElement('label');
        notesLabel.className = 'draft-field draft-notes';
        const notesSpan = document.createElement('span');
        notesSpan.textContent = 'Notas del ejercicio';
        const notesInput = document.createElement('textarea');
        notesInput.rows = 2;
        notesInput.maxLength = maxNotesLength;
        notesInput.placeholder = 'Agarre, ajustes de la máquina o recordatorios';
        notesInput.setAttribute('aria-label', 'Notas de ' + details.name + ' (' + (index + 1) + ')');
        notesInput.value = item.notes ?? '';
        notesInput.oninput = () => { item.notes = notesInput.value; };
        notesLabel.append(notesSpan, notesInput);
        row.append(top, fields, notesLabel);
        draftList.append(row);
      });
    }

    function resetDeleteState() {
      confirmDelete = false;
      deleteBtn.textContent = 'Eliminar';
      deleteBtn.classList.remove('confirming');
    }

    function openEditor(existing = null) {
      draft = existing
        ? { id: existing.id, name: existing.name, items: clone(existing.items) }
        : { id: null, name: '', items: [] };
      editorTitle.textContent = existing ? 'Editar rutina' : 'Nueva rutina';
      nameInput.value = draft.name;
      deleteBtn.hidden = !existing;
      resetDeleteState();
      showError('');
      renderDraft();
      dialog.showModal();
      if (!existing) nameInput.focus();
    }

    byId('newRoutine').onclick = () => openEditor(null);
    importButton.onclick = () => hevyFile.click();
    hevyFile.onchange = async () => {
      const file = hevyFile.files[0];
      if (!file) return;
      importButton.disabled = true;
      importStatus.hidden = false;
      importStatus.textContent = 'Importando rutinas…';
      try {
        const data = JSON.parse(await file.text());
        const result = store.importHevy(data);
        if (!result.ok) {
          importStatus.textContent = result.error;
          return;
        }
        const added = result.added === 1 ? '1 rutina importada.' : result.added + ' rutinas importadas.';
        const existing = result.existing === 1 ? ' 1 ya estaba guardada.' :
          result.existing ? ' ' + result.existing + ' ya estaban guardadas.' : '';
        importStatus.textContent = added + existing;
        render();
      } catch {
        importStatus.textContent = 'Selecciona un archivo JSON de rutinas de Hevy que se pueda leer.';
      } finally {
        hevyFile.value = '';
        importButton.disabled = false;
      }
    };
    byId('closeRoutineEditor').onclick = () => dialog.close();
    nameInput.oninput = () => {
      draft.name = nameInput.value;
      if (!errorEl.hidden) showError('');
    };

    byId('addRoutineExercise').onclick = () => {
      picker.open({
        title: 'Añadir ejercicio',
        onPick(id) {
          draft.items.push({
            exercise: id,
            goal: 0,
            sets: 3,
            kg: defaultKg(id),
            bodyKg: 0,
            ratio: 0,
          });
          showError('');
          renderDraft();
          draftList.lastElementChild?.scrollIntoView({ block: 'nearest' });
        },
      });
    };

    byId('saveRoutine').onclick = () => {
      draft.name = nameInput.value;
      const result = store.save(draft);
      if (!result.ok) {
        showError(result.error);
        return;
      }
      dialog.close();
      const wasActive = store.getActiveId() === result.routine.id;
      if (!draft.id || wasActive) {
        const nextIndex = wasActive ? Math.min(Math.max(0, activeItemIndex), result.routine.items.length - 1) : 0;
        applyItem(result.routine, nextIndex);
      } else {
        render();
      }
    };

    deleteBtn.onclick = () => {
      if (!draft?.id) return;
      if (!confirmDelete) {
        confirmDelete = true;
        deleteBtn.textContent = '¿Confirmar?';
        deleteBtn.classList.add('confirming');
        return;
      }
      const result = store.remove(draft.id);
      if (!result.ok) {
        showError(result.error);
        resetDeleteState();
        return;
      }
      if (!store.getActiveId()) activeItemIndex = -1;
      dialog.close();
      render();
    };

    dialog.onclose = () => resetDeleteState();

    window.addEventListener('storage', event => {
      if (event.key === storageKey || event.key === activeKey || event.key === null) {
        store.load();
        if (!store.getActiveId()) activeItemIndex = -1;
        render();
      }
    });

    render();
    return {
      clearActiveItem() {
        if (activeItemIndex !== -1) {
          activeItemIndex = -1;
          render();
        }
      },
      render,
    };
  }

  return { createStore, validateDraft, mount, storageKey, activeKey };
})();
