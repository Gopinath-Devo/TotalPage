/**
 * TotalPage - IndexedDB Storage Module
 *
 * Manages IndexedDB storage for transferring large screenshot data between
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 * background service worker and editor contexts. Uses the exact same schema
 * as background.js (keyPath: "key", index: "timestamp") so both contexts
 * interoperate seamlessly.
 */

(function (ns) {
  "use strict";

  const DB_NAME = "TotalPageDB";
  const DB_VERSION = 1;
  const STORE_NAME = "captures";

  /**
   * Opens (or creates) the TotalPageDB database.
   * @returns {Promise<IDBDatabase>}
   */
  function initDB() {
    return new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);

        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
            store.createIndex("timestamp", "timestamp", { unique: false });
          }
        };

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new Error("Failed to open IndexedDB: " + req.error));
        req.onblocked = () => reject(new Error("IndexedDB open blocked — close other tabs using TotalPageDB"));
      } catch (err) {
        reject(new Error("IndexedDB is not available: " + err.message));
      }
    });
  }

  /**
   * Save a record under an explicit key.
   * @param {string} key
   * @param {Object} data
   * @returns {Promise<void>}
   */
  async function save(key, data) {
    const db = await initDB();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({ key, ...data, timestamp: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new Error("Failed to save record: " + tx.error));
      });
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  /**
   * Load a record by key.
   * @param {string} key
   * @returns {Promise<Object|null>}
   */
  async function load(key) {
    const db = await initDB();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(new Error("Failed to load record: " + req.error));
      });
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  /**
   * Remove a single record by key.
   * @param {string} key
   * @returns {Promise<void>}
   */
  async function remove(key) {
    const db = await initDB();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new Error("Failed to delete record: " + tx.error));
      });
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  /**
   * Load a full capture (master metadata + all frame chunks) by its storageKey.
   * @param {string} key
   * @returns {Promise<{metadata: Object, frames: Array}|null>}
   */
  async function getCapture(key) {
    const meta = await load(key);
    if (!meta) return null;

    const frames = [];
    if (Array.isArray(meta.chunkKeys) && meta.chunkKeys.length > 0) {
      for (const chunkKey of meta.chunkKeys) {
        const chunk = await load(chunkKey);
        if (chunk && Array.isArray(chunk.frames)) {
          frames.push(...chunk.frames);
        }
      }
    } else if (meta.dataURL) {
      // Fallback for single-dataURL records
      frames.push({ index: 0, dataUrl: meta.dataURL, scrollY: 0, isLastFrame: true });
    }

    frames.sort((a, b) => a.index - b.index);
    return { metadata: meta, frames };
  }

  /**
   * Delete a capture and all its associated frame chunks.
   * @param {string} key
   * @returns {Promise<void>}
   */
  async function deleteCapture(key) {
    const meta = await load(key);
    if (meta && Array.isArray(meta.chunkKeys)) {
      for (const ck of meta.chunkKeys) {
        if (ck !== key) {
          await remove(ck);
        }
      }
    }
    await remove(key);
  }

  /**
   * Delete records older than maxAgeMs (default: 1 hour).
   * @param {number} [maxAgeMs=3600000]
   * @returns {Promise<number>}
   */
  async function clearOldCaptures(maxAgeMs = 3600000) {
    const db = await initDB();
    try {
      const cutoff = Date.now() - maxAgeMs;
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const idx = store.index("timestamp");
        const range = IDBKeyRange.upperBound(cutoff);
        const cursorReq = idx.openCursor(range);
        let deleted = 0;

        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            deleted++;
            cursor.continue();
          }
        };

        tx.oncomplete = () => resolve(deleted);
        tx.onerror = () => reject(new Error("Failed to clear old captures: " + tx.error));
      });
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  /**
   * List all master capture records (newest first).
   * @returns {Promise<Array<Object>>}
   */
  async function listCaptures() {
    const db = await initDB();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const items = (req.result || [])
            .filter((r) => r && r.type === "capture")
            .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
          resolve(items);
        };
        req.onerror = () => reject(new Error("Failed to list captures: " + req.error));
      });
    } finally {
      try { db.close(); } catch (_) {}
    }
  }

  ns.TotalPageStorage = {
    initDB,
    save,
    load,
    remove,
    getCapture,
    deleteCapture,
    listCaptures,
    clearOldCaptures,
  };
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this);
