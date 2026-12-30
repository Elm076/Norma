// En las apps nativas, el WebView puede aplazar la escritura de localStorage al cerrar el proceso.
// Agrupa los cambios de una misma acción (historial, sesión y borradores) en una transacción.
globalThis.FormaWorkoutStorage = (() => {
  function buffered(initial, write) {
    const values = new Map(initial);
    const saved = new Map(initial);
    const latest = new Map();
    let batch;
    let pending = Promise.resolve(true);

    function change(key, value) {
      if (!batch) {
        const changes = batch = new Map();
        pending = Promise.resolve().then(async () => {
          batch = null;
          try {
            await write(changes);
            for (const [key, value] of changes) saved.set(key, value);
            return true;
          } catch {
            // Si el usuario siguió escribiendo, conserva los cambios de la siguiente transacción.
            for (const key of changes.keys()) {
              if (latest.get(key) === changes) values.set(key, saved.get(key));
            }
            return false;
          } finally {
            for (const key of changes.keys()) {
              if (latest.get(key) === changes) latest.delete(key);
            }
          }
        });
      }
      values.set(key, value);
      batch.set(key, value);
      latest.set(key, batch);
    }

    return {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => change(key, String(value)),
      removeItem: key => change(key, null),
      flush: () => pending,
    };
  }

  async function open(keys) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('forma.training', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore('state');
        // La migración solo se ejecuta al crear la base y deja intactos los datos originales.
        for (const key of keys) {
          const value = localStorage.getItem(key);
          if (value !== null) store.put(value, key);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.onversionchange = () => db.close();
    const initial = await new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readonly');
      const store = tx.objectStore('state');
      const reads = keys.map(key => store.get(key));
      tx.oncomplete = () => resolve(keys.map((key, i) => [key, reads[i].result]));
      tx.onabort = () => reject(tx.error);
    });
    return buffered(initial, changes => new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite', { durability: 'strict' });
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore('state');
      try {
        for (const [key, value] of changes) {
          if (value === null) store.delete(key);
          else store.put(value, key);
        }
      } catch {
        tx.abort();
      }
    }));
  }

  return { open, buffered };
})();
