// Los vídeos anotados se escriben solo al pedirlo y nunca se serializan dentro de un entrenamiento.
globalThis.FormaWorkoutMedia = (() => {
  let connection;
  function database() {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('forma.training.clips', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('clips');
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { connection = null; throw error; });
    return connection;
  }

  async function access(mode, run) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('clips', mode, { durability: 'strict' });
      const request = run(tx.objectStore('clips'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function read(key) {
    const stored = await access('readonly', store => store.get(key));
    if (!stored?.chunks) return stored;
    const parts = [];
    for (let i = 0; i < stored.chunks; i++) {
      const part = await access('readonly', store => store.get(key + '/' + i));
      if (!part) throw Error('Vídeo incompleto');
      parts.push(part);
    }
    return new Blob(parts, { type: stored.type });
  }

  async function save(sessionId, rowId, blob) {
    if (!blob?.size || !blob.type.startsWith('video/')) throw Error('Vídeo no disponible');
    const key = sessionId + '/' + rowId;
    try {
      await access('readwrite', store => store.put(blob, key));
    } catch (error) {
      // Algunas versiones de WebKit admiten IndexedDB pero rechazan guardar Blob directamente.
      if (!['UnknownError', 'DataCloneError'].includes(error?.name)) throw error;
      const size = 4 * 1024 * 1024;
      const chunks = Math.ceil(blob.size / size);
      try {
        for (let i = 0; i < chunks; i++) {
          const bytes = await blob.slice(i * size, (i + 1) * size).arrayBuffer();
          await access('readwrite', store => store.put(bytes, key + '/' + i));
        }
        await access('readwrite', store => store.put({ type: blob.type, chunks }, key));
      } catch (reason) {
        await remove(key);
        throw reason;
      }
    }
    return key;
  }

  function remove(key) {
    return access('readwrite', store => {
      store.delete(IDBKeyRange.bound(key + '/', key + '/\uffff'));
      return store.delete(key);
    });
  }

  // Una serie quitada aún se puede deshacer hasta que se cierra la sesión.
  function prune(sessionId, workout) {
    const keep = new Set(Object.values(workout?.setsBySlot ?? {}).flat()
      .map(row => row.analysis?.video).filter(Boolean));
    const prefix = sessionId + '/';
    return access('readwrite', store => {
      const cursor = store.openKeyCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) return;
        if (!keep.has(entry.key.split('/').slice(0, 2).join('/'))) store.delete(entry.key);
        entry.continue();
      };
      return cursor;
    });
  }

  function snapshot(s, duration) {
    const { reps, heldMs, bestHoldMs, minAngle, maxAngle } = s.coach;
    return {
      at: Date.now(), duration, exercise: s.exercise, goal: s.goal,
      kg: s.kg, bodyKg: s.bodyKg, ratio: s.ratio,
      heldMs, bestHoldMs, minAngle, maxAngle,
      stats: FormaPerformance.summarize(reps),
      reps: reps.map(({ notes, performance, angle, metric }) => ({ notes, performance, angle, metric })),
      peaks: s.timeline?.peaks ?? [],
    };
  }

  // El índice visual cambia al borrar una fila. La asociación siempre usa los identificadores.
  function locate(session, target) {
    if (!session || target?.sessionId !== session.id) return;
    const item = session.items.find(x => x.slot === target.slot && x.exercise === target.exercise);
    const row = item?.rows.find(x => x.id === target.rowId);
    if (row) return { item, row, number: item.rows.indexOf(row) + 1 };
  }

  function link(session, target, analysis) {
    const found = locate(session, target);
    if (!found || analysis.exercise !== target.exercise || found.row.analysis) return false;
    const { row } = found;
    row.analysis = analysis;
    if (!row.done) {
      row.kg = String(analysis.kg).replace('.', ',');
      if (row.seconds != null) row.seconds = String(Math.max(1, Math.round(analysis.duration / 1000)));
      else if (analysis.stats.count) row.reps = String(analysis.stats.count);
    }
    return true;
  }

  return { read, save, remove, prune, snapshot, locate, link };
})();
