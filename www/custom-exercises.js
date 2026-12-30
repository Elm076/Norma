// Gestión y persistencia local de ejercicios personalizados creados por el usuario.
globalThis.FormaCustomExercises = (() => {
  const storageKey = 'forma.exercises.custom.v1';
  const defaultImage = 'assets/custom-exercise-default.svg';
  const maxNameLength = 60;
  const maxPhotoLength = 280000;
  const photoPattern = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

  const trackingTypes = [
    {
      id: 'weight_reps',
      label: 'Peso y repeticiones',
      short: 'Peso y reps',
      description: 'Registra peso (kg) y repeticiones.',
      fields: ['kg', 'reps'],
      kgLabel: 'kg',
      rir: true,
      load: 'free',
    },
    {
      id: 'bodyweight_reps',
      label: 'Repeticiones con peso corporal',
      short: 'Peso corporal',
      description: 'Solo se registran las repeticiones.',
      fields: ['reps'],
      rir: true,
      load: 'observe',
    },
    {
      id: 'weighted_bodyweight',
      label: 'Peso corporal con peso añadido',
      short: 'Corporal + peso',
      description: 'Registra repeticiones y peso añadido (kg).',
      fields: ['kg', 'reps'],
      kgLabel: '+kg',
      rir: true,
      load: 'free',
    },
    {
      id: 'duration',
      label: 'Duración',
      short: 'Duración',
      description: 'Solo se cuenta el tiempo de cada serie.',
      fields: ['seconds'],
      rir: false,
      load: 'observe',
    },
    {
      id: 'weight_duration',
      label: 'Duración y peso',
      short: 'Duración y peso',
      description: 'Cuenta el tiempo y el peso (kg).',
      fields: ['kg', 'seconds'],
      kgLabel: 'kg',
      rir: false,
      load: 'free',
    },
    {
      id: 'distance_duration',
      label: 'Distancia y duración',
      short: 'Distancia y duración',
      description: 'Cuenta el tiempo y los kilómetros.',
      fields: ['km', 'seconds'],
      rir: false,
      load: 'observe',
    },
    {
      id: 'weight_distance',
      label: 'Peso y distancia',
      short: 'Peso y distancia',
      description: 'Cuenta el peso (kg) y los kilómetros.',
      fields: ['kg', 'km'],
      kgLabel: 'kg',
      rir: false,
      load: 'free',
    },
  ];

  const trackingTypeMap = Object.fromEntries(trackingTypes.map(type => [type.id, type]));
  const clone = value => JSON.parse(JSON.stringify(value));

  function makeId() {
    if (globalThis.crypto?.randomUUID) return 'custom-' + globalThis.crypto.randomUUID();
    return 'custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function validMuscles() {
    return globalThis.FormaSearch?.muscles ?? {
      abdominals: 'Abdominales', abductors: 'Abductores', adductors: 'Aductores',
      forearms: 'Antebrazos', biceps: 'Bíceps', quadriceps: 'Cuádriceps', neck: 'Cuello',
      lats: 'Dorsales', upper_back: 'Espalda alta', calves: 'Gemelos', glutes: 'Glúteos',
      shoulders: 'Hombros', hamstrings: 'Isquiotibiales', lower_back: 'Lumbares',
      chest: 'Pecho', traps: 'Trapecios', triceps: 'Tríceps',
      full_body: 'Cuerpo completo', cardio: 'Cardio', other: 'Otros',
    };
  }

  function validEquipment() {
    return globalThis.FormaSearch?.equipment ?? {
      barbell: 'Barra', dumbbell: 'Mancuerna', machine: 'Máquina', none: 'Libre',
      suspension: 'Banda de suspensión', plate: 'Disco', kettlebell: 'Pesa Rusa',
      resistance_band: 'Bandas de Resistencia', other: 'Otro',
    };
  }

  function getTrackingType(idOrExercise) {
    if (!idOrExercise) return trackingTypeMap.weight_reps;
    if (typeof idOrExercise === 'string') {
      if (Object.hasOwn(trackingTypeMap, idOrExercise)) return trackingTypeMap[idOrExercise];
      const details = globalThis.FormaExercises?.[idOrExercise];
      if (details?.trackingType && Object.hasOwn(trackingTypeMap, details.trackingType)) {
        return trackingTypeMap[details.trackingType];
      }
      return trackingTypeMap.weight_reps;
    }
    if (idOrExercise.trackingType && Object.hasOwn(trackingTypeMap, idOrExercise.trackingType)) {
      return trackingTypeMap[idOrExercise.trackingType];
    }
    return trackingTypeMap.weight_reps;
  }

  function sanitizePhoto(raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw !== 'string') return NaN;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.length > maxPhotoLength || !photoPattern.test(trimmed)) return NaN;
    return trimmed;
  }

  function validate(input) {
    const muscles = validMuscles();
    const equipmentMap = validEquipment();
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    if (!name) return { error: 'Indica un nombre para el ejercicio.', field: 'name' };
    if (name.length > maxNameLength) {
      return { error: 'El nombre puede tener como máximo ' + maxNameLength + ' caracteres.', field: 'name' };
    }
    const trackingType = typeof input?.trackingType === 'string' ? input.trackingType.trim() : '';
    if (!trackingType || !Object.hasOwn(trackingTypeMap, trackingType)) {
      return { error: 'Selecciona un tipo de ejercicio válido.', field: 'trackingType' };
    }
    const equipment = typeof input?.equipment === 'string' ? input.equipment.trim() : '';
    if (!equipment || !Object.hasOwn(equipmentMap, equipment)) {
      return { error: 'Selecciona una categoría de material.', field: 'equipment' };
    }
    const muscle = typeof input?.muscle === 'string' ? input.muscle.trim() : '';
    if (!muscle || !Object.hasOwn(muscles, muscle)) {
      return { error: 'Selecciona un grupo muscular primario.', field: 'muscle' };
    }
    const rawSecondary = Array.isArray(input?.secondaryMuscles) ? input.secondaryMuscles : [];
    const secondarySet = new Set();
    for (const key of rawSecondary) {
      if (typeof key === 'string' && key !== muscle && Object.hasOwn(muscles, key)) {
        secondarySet.add(key);
      }
    }
    const photo = sanitizePhoto(input?.photo);
    if (Number.isNaN(photo)) {
      return { error: 'La imagen seleccionada no es válida o supera el tamaño permitido.', field: 'photo' };
    }
    return {
      name,
      muscle,
      secondaryMuscles: [...secondarySet],
      equipment,
      trackingType,
      photo,
    };
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const checked = validate({ ...raw, equipment: raw.equipment || 'other' });
    if (checked.error) return null;
    const id = typeof raw.id === 'string' && raw.id.startsWith('custom-') && raw.id.length > 7
      ? raw.id.trim()
      : makeId();
    const now = Date.now();
    const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : now;
    const updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : createdAt;
    return { id, ...checked, createdAt, updatedAt };
  }

  function toCatalogEntry(record) {
    const type = trackingTypeMap[record.trackingType] || trackingTypeMap.weight_reps;
    const group = globalThis.FormaExerciseHelpers?.groupForMuscle?.(record.muscle) || 'Otros';
    const observeCfg = globalThis.FormaExerciseHelpers?.observeForGroup?.(group) || {
      observe: true,
      goals: ['Recorrido', 'Ritmo'],
      variants: ['Ángulo libre', 'Ángulo libre'],
    };
    return {
      name: record.name,
      group,
      muscle: record.muscle,
      muscles: [record.muscle, ...record.secondaryMuscles],
      secondaryMuscles: [...record.secondaryMuscles],
      equipment: [record.equipment || 'other'],
      load: type.load,
      pose: 'observe',
      metric: 'Recorrido',
      aliases: [type.label, type.short],
      custom: true,
      trackingType: type.id,
      photo: record.photo || null,
      ...observeCfg,
    };
  }

  function syncCatalog(records, catalog = globalThis.FormaExercises, search = globalThis.FormaSearch) {
    if (catalog) {
      for (const [id, entry] of Object.entries(catalog)) {
        if (entry?.custom) delete catalog[id];
      }
      for (const record of records) {
        catalog[record.id] = toCatalogEntry(record);
      }
    }
    search?.rebuildIndex?.();
  }

  function createStore(storage = globalThis.localStorage, { catalog = globalThis.FormaExercises, search = globalThis.FormaSearch } = {}) {
    let items = [];
    const listeners = new Set();

    function readRaw() {
      try { return storage?.getItem(storageKey) ?? null; } catch { return null; }
    }

    function writeRaw(value) {
      if (!storage) return true;
      try {
        storage.setItem(storageKey, value);
        return true;
      } catch {
        return false;
      }
    }

    function notify() {
      for (const listener of listeners) {
        try { listener(); } catch {}
      }
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    function useStorage(nextStorage) {
      storage = nextStorage;
      return load();
    }

    function load() {
      const raw = readRaw();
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
      items = [];
      for (const entry of parsed) {
        const clean = normalizeRecord(entry);
        if (!clean || seen.has(clean.id)) continue;
        seen.add(clean.id);
        items.push(clean);
      }
      syncCatalog(items, catalog, search);
      return list();
    }

    function list() {
      return clone(items);
    }

    function get(id) {
      const found = items.find(item => item.id === id);
      return found ? clone(found) : null;
    }

    function save(input) {
      const checked = validate(input);
      if (checked.error) return { ok: false, error: checked.error, field: checked.field };
      const now = Date.now();
      const index = input?.id ? items.findIndex(item => item.id === input.id) : -1;
      const existing = index >= 0 ? items[index] : null;
      const record = {
        id: existing ? existing.id : (typeof input?.id === 'string' && input.id.startsWith('custom-') ? input.id : makeId()),
        ...checked,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      const next = existing
        ? items.map((item, i) => (i === index ? record : item))
        : [record, ...items];
      if (!writeRaw(JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo guardar el ejercicio en el dispositivo. Comprueba el espacio disponible.' };
      }
      items = next;
      syncCatalog(items, catalog, search);
      notify();
      return { ok: true, exercise: clone(record) };
    }

    function remove(id) {
      const index = items.findIndex(item => item.id === id);
      if (index < 0) return { ok: false, error: 'Ejercicio no encontrado.' };
      const next = items.filter(item => item.id !== id);
      if (!writeRaw(JSON.stringify(next))) {
        return { ok: false, error: 'No se pudo actualizar el almacenamiento del dispositivo.' };
      }
      items = next;
      syncCatalog(items, catalog, search);
      notify();
      return { ok: true };
    }

    async function commit(result) {
      if (!result?.ok || !storage?.flush || await storage.flush()) return result;
      load();
      return { ok: false, error: 'No se pudo confirmar el guardado en el dispositivo.' };
    }

    load();
    return { load, useStorage, list, get, save, remove, commit, subscribe };
  }

  // Recorta al centro en cuadrado y comprime la foto del usuario para mantener bajo el almacenamiento local.
  async function compressPhoto(file, size = 240) {
    if (!file || (file.type && !file.type.startsWith('image/'))) {
      throw new Error('Selecciona un archivo de imagen válido.');
    }
    const draw = (source, width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f3f5f8';
      ctx.fillRect(0, 0, size, size);
      const side = Math.min(width, height);
      const sx = Math.max(0, (width - side) / 2);
      const sy = Math.max(0, (height - side) / 2);
      ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
      let url = canvas.toDataURL('image/jpeg', 0.82);
      if (url.length > maxPhotoLength) url = canvas.toDataURL('image/jpeg', 0.62);
      return url;
    };

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        try {
          return draw(bitmap, bitmap.width, bitmap.height);
        } finally {
          bitmap.close?.();
        }
      } catch {
        // Respaldo con Image + FileReader.
      }
    }

    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
      el.src = dataUrl;
    });
    return draw(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
  }

  function mountCreator({ store, onSaved, onRequestDelete }) {
    const byId = id => document.getElementById(id);
    const dialog = byId('customExerciseDialog');
    const titleEl = byId('customExerciseTitle');
    const previewEl = byId('customPhotoPreview');
    const captionEl = byId('customPhotoCaption');
    const clearPhotoBtn = byId('clearExercisePhoto');
    const cameraBtn = byId('takeExercisePhoto');
    const galleryBtn = byId('pickExercisePhoto');
    const cameraInput = byId('exercisePhotoCamera');
    const galleryInput = byId('exercisePhotoGallery');
    const nameInput = byId('customExerciseName');
    const typeSelect = byId('customExerciseType');
    const typeHint = byId('customExerciseTypeHint');
    const equipmentSelect = byId('customExerciseEquipment');
    const primarySelect = byId('customPrimaryMuscle');
    const secondaryBox = byId('customSecondaryMuscles');
    const secondarySummary = byId('customSecondarySummary');
    const existingWrap = byId('customExerciseListWrap');
    const existingList = byId('customExerciseList');
    const existingCount = byId('customExerciseCount');
    const errorEl = byId('customExerciseError');
    const saveBtn = byId('saveCustomExercise');

    let photoData = null;
    let selectedSecondary = new Set();
    let onCreatedCallback = null;
    let processingPhoto = false;

    const muscles = validMuscles();
    const equipmentMap = validEquipment();
    const sections = globalThis.FormaSearch?.muscleSections ?? [
      { id: 'all', name: 'Grupos musculares', keys: Object.keys(muscles) },
    ];

    // Rellena los 7 tipos de ejercicio solicitados.
    typeSelect.replaceChildren();
    for (const type of trackingTypes) {
      typeSelect.add(new Option(type.label, type.id));
    }

    // Rellena las categorías de material (Barra, Mancuerna, Máquina...).
    equipmentSelect.replaceChildren(new Option('Selecciona una categoría', ''));
    for (const [key, label] of Object.entries(equipmentMap)) {
      equipmentSelect.add(new Option(label, key));
    }

    // Rellena el selector de grupo muscular primario organizado por zonas.
    primarySelect.replaceChildren(new Option('Selecciona un grupo muscular', ''));
    for (const section of sections) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = section.name;
      for (const key of section.keys) {
        if (muscles[key]) optgroup.append(new Option(muscles[key], key));
      }
      primarySelect.append(optgroup);
    }

    function renderExistingList() {
      if (!existingWrap || !existingList) return;
      const records = store.list();
      existingWrap.hidden = !records.length;
      if (existingCount) existingCount.textContent = String(records.length);
      existingList.replaceChildren(...records.map(record => {
        const row = document.createElement('div');
        row.className = 'custom-saved-item';

        const thumb = document.createElement('span');
        thumb.className = 'exercise-thumb custom-thumb custom-saved-thumb';
        thumb.setAttribute('aria-hidden', 'true');
        globalThis.FormaSearch?.applyThumb?.(thumb, record.id);

        const copy = document.createElement('div');
        copy.className = 'custom-saved-copy';
        const title = document.createElement('b');
        title.textContent = record.name;
        const meta = document.createElement('small');
        const type = trackingTypeMap[record.trackingType];
        meta.textContent = [
          muscles[record.muscle],
          equipmentMap[record.equipment || 'other'],
          type?.short || type?.label,
        ].filter(Boolean).join(' · ');
        copy.append(title, meta);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'icon-btn danger custom-saved-delete';
        delBtn.setAttribute('aria-label', 'Eliminar ' + record.name);
        delBtn.innerHTML = '<svg aria-hidden="true"><use href="#trash"/></svg>';
        delBtn.onclick = () => onRequestDelete?.(record);

        row.append(thumb, copy, delBtn);
        return row;
      }));
    }

    store.subscribe(() => {
      if (dialog.open) renderExistingList();
    });

    function showError(message = '') {
      errorEl.hidden = !message;
      errorEl.textContent = message;
    }

    function renderPhoto() {
      const src = photoData || defaultImage;
      previewEl.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
      captionEl.textContent = processingPhoto
        ? 'Procesando…'
        : photoData ? 'Foto personalizada' : 'Icono por defecto';
      clearPhotoBtn.hidden = !photoData || processingPhoto;
    }

    function updateTypeHint() {
      const type = trackingTypeMap[typeSelect.value] || trackingTypes[0];
      typeHint.textContent = type.description;
    }

    function renderSecondarySummary() {
      if (!selectedSecondary.size) {
        secondarySummary.textContent = 'Ninguno';
        return;
      }
      const names = [...selectedSecondary].map(key => muscles[key]).filter(Boolean);
      secondarySummary.textContent = names.length <= 2
        ? names.join(', ')
        : names.length + ' seleccionados';
    }

    function renderSecondaryChips() {
      const primary = primarySelect.value;
      if (primary && selectedSecondary.has(primary)) selectedSecondary.delete(primary);
      const chips = [];
      for (const section of sections) {
        for (const key of section.keys) {
          if (!muscles[key] || key === primary) continue;
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'custom-muscle-chip';
          chip.value = key;
          const active = selectedSecondary.has(key);
          chip.setAttribute('aria-pressed', String(active));
          chip.textContent = muscles[key];
          chip.onclick = () => {
            if (selectedSecondary.has(key)) selectedSecondary.delete(key);
            else selectedSecondary.add(key);
            chip.setAttribute('aria-pressed', String(selectedSecondary.has(key)));
            renderSecondarySummary();
          };
          chips.push(chip);
        }
      }
      secondaryBox.replaceChildren(...chips);
      renderSecondarySummary();
    }

    async function handleFileInput(input) {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      showError('');
      processingPhoto = true;
      cameraBtn.disabled = galleryBtn.disabled = saveBtn.disabled = true;
      renderPhoto();
      try {
        photoData = await compressPhoto(file);
      } catch (err) {
        showError(err?.message || 'No se pudo cargar la imagen.');
      } finally {
        processingPhoto = false;
        cameraBtn.disabled = galleryBtn.disabled = saveBtn.disabled = false;
        renderPhoto();
      }
    }

    cameraBtn.onclick = () => cameraInput.click();
    galleryBtn.onclick = () => galleryInput.click();
    cameraInput.onchange = () => handleFileInput(cameraInput);
    galleryInput.onchange = () => handleFileInput(galleryInput);
    clearPhotoBtn.onclick = () => {
      photoData = null;
      showError('');
      renderPhoto();
    };
    nameInput.oninput = () => showError('');
    typeSelect.onchange = () => {
      updateTypeHint();
      showError('');
    };
    equipmentSelect.onchange = () => showError('');
    primarySelect.onchange = () => {
      renderSecondaryChips();
      showError('');
    };
    byId('closeCustomExercise').onclick = byId('cancelCustomExercise').onclick = () => dialog.close();

    saveBtn.onclick = async () => {
      if (processingPhoto) return;
      showError('');
      dialog.inert = true;
      const result = await store.commit(store.save({
        name: nameInput.value,
        muscle: primarySelect.value,
        secondaryMuscles: [...selectedSecondary],
        equipment: equipmentSelect.value,
        trackingType: typeSelect.value,
        photo: photoData,
      }));
      dialog.inert = false;
      if (!result.ok) {
        showError(result.error);
        if (result.field === 'name') nameInput.focus();
        else if (result.field === 'trackingType') typeSelect.focus();
        else if (result.field === 'equipment') equipmentSelect.focus();
        else if (result.field === 'muscle') primarySelect.focus();
        return;
      }
      const created = result.exercise;
      const cb = onCreatedCallback;
      onCreatedCallback = null;
      dialog.close();
      onSaved?.(created);
      cb?.(created);
    };

    dialog.onclose = () => {
      onCreatedCallback = null;
    };

    function open({ initialName = '', onCreated = null } = {}) {
      onCreatedCallback = onCreated;
      titleEl.textContent = 'Crear ejercicio';
      photoData = null;
      processingPhoto = false;
      selectedSecondary = new Set();
      nameInput.value = typeof initialName === 'string' ? initialName.trim().slice(0, maxNameLength) : '';
      typeSelect.value = 'weight_reps';
      equipmentSelect.value = '';
      primarySelect.value = '';
      showError('');
      renderPhoto();
      updateTypeHint();
      renderSecondaryChips();
      renderExistingList();
      dialog.showModal();
      dialog.scrollTop = 0;
    }

    return { open };
  }

  return {
    storageKey,
    defaultImage,
    maxNameLength,
    trackingTypes,
    trackingTypeMap,
    getTrackingType,
    validate,
    toCatalogEntry,
    createStore,
    compressPhoto,
    mountCreator,
  };
})();
