/**
 * EduReader Local Recent Files Storage (IndexedDB — 100% Offline, private on device)
 */
window.EduReaderStorage = (function () {
  const DB_NAME = 'EduReaderDB';
  const STORE = 'recentFiles';
  const MAX_ITEMS = 12;

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const os = db.createObjectStore(STORE, { keyPath: 'id' });
          os.createIndex('openedAt', 'openedAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveRecent(fileName, ext, buffer, lastPage = 1) {
    try {
      // Skip caching huge files > 30MB to keep phone storage healthy
      if (buffer.byteLength > 30 * 1024 * 1024) return;
      const db = await openDb();
      const id = `${fileName}__${buffer.byteLength}`;
      const record = {
        id,
        name: fileName,
        ext,
        size: buffer.byteLength,
        openedAt: Date.now(),
        lastPage,
        data: buffer.slice(0)
      };
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      await trimOld(db);
    } catch (e) {
      console.warn('EduReaderStorage saveRecent skipped:', e);
    }
  }

  async function trimOld(db) {
    const items = await listRecent();
    if (items.length <= MAX_ITEMS) return;
    const toDelete = items.slice(MAX_ITEMS);
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      const os = tx.objectStore(STORE);
      for (const it of toDelete) os.delete(it.id);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  }

  async function listRecent() {
    try {
      const db = await openDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => {
          const arr = (req.result || []).sort((a, b) => b.openedAt - a.openedAt);
          resolve(arr.map(({ id, name, ext, size, openedAt, lastPage }) => ({
            id, name, ext, size, openedAt, lastPage
          })));
        };
        req.onerror = () => reject(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function getRecent(id) {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteRecent(id) {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  }

  async function clearAll() {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  }

  return { saveRecent, listRecent, getRecent, deleteRecent, clearAll };
})();
