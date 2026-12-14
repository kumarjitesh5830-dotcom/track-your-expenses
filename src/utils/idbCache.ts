/**
 * Lightweight IndexedDB Offline Cache for user-isolated financial snapshots.
 * Enables optional offline read resilience without storing sensitive credentials.
 */

const DB_NAME = 'finance_offline_cache_v1';
const STORE_NAME = 'snapshots';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineSnapshot<T>(uid: string, key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ value, savedAt: Date.now() }, `${uid}:${key}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully skip if browser restricts IndexedDB
  }
}

export async function loadOfflineSnapshot<T>(uid: string, key: string): Promise<T | null> {
  try {
    const db = await openDb();
    const res = await new Promise<{ value: T } | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`${uid}:${key}`);
      req.onsuccess = () => resolve(req.result as { value: T } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res?.value ?? null;
  } catch {
    return null;
  }
}

export async function clearOfflineUserCache(uid: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        for (const k of req.result) {
          if (typeof k === 'string' && k.startsWith(`${uid}:`)) {
            store.delete(k);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
