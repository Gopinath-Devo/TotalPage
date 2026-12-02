/**
 * TotalPage — MV3 Service Worker (background.js)
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 *
 * Orchestrates the full-page screenshot capture pipeline:
 *   1. Receives "startCapture" from popup with user settings.
 *   2. Injects the content/scroller.js script into the active tab.
 *   3. Queries page dimensions from the content script.
 *   4. Iteratively scrolls + captures each viewport-sized frame.
 *   5. Persists frame data into IndexedDB via TotalPageStorage.
 *   6. Opens the editor tab with a storage key so the editor can
 *      load frames and stitch / annotate the result.
 *
 * Message protocol (popup ↔ background):
 *   → {action: "startCapture", settings}
 *   → {action: "cancelCapture"}
 *   ← {action: "captureProgress", current, total, status}
 *   ← {action: "captureComplete", storageKey}
 *   ← {action: "captureError", error}
 */

"use strict";

/* =========================================================================
 *  IndexedDB Storage (self.TotalPageStorage)
 *  Mirrors the pattern expected by storage.js so either file can be used.
 * ======================================================================= */

const TotalPageStorage = (() => {
  const DB_NAME = "TotalPageDB";
  const DB_VERSION = 1;
  const STORE_NAME = "captures";

  /** Open (or create) the database. */
  function _openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
          store.createIndex("timestamp", "timestamp", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /** Save a capture record. */
  async function save(key, data) {
    const db = await _openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ key, ...data, timestamp: Date.now() });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  /** Load a capture record by key. */
  async function load(key) {
    const db = await _openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => { db.close(); resolve(req.result || null); };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }

  /** Remove a capture record by key. */
  async function remove(key) {
    const db = await _openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  /** Delete records older than maxAge ms (default 24 h). */
  async function cleanup(maxAge = 24 * 60 * 60 * 1000) {
    const db = await _openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const cutoff = Date.now() - maxAge;
      const idx = store.index("timestamp");
      const range = IDBKeyRange.upperBound(cutoff);
      const cursor = idx.openCursor(range);
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (c) {
          store.delete(c.primaryKey);
          c.continue();
        }
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }

  /** List all capture keys with their timestamps. */
  async function list() {
    const db = await _openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        db.close();
        resolve(
          (req.result || []).map((r) => ({
            key: r.key,
            timestamp: r.timestamp,
            url: r.url,
            title: r.title,
          }))
        );
      };
      req.onerror = () => { db.close(); reject(req.error); };
    });
  }

  return { save, load, remove, cleanup, list };
})();

// Expose globally so other extension pages can importScripts("background.js")
// and get TotalPageStorage if needed.
self.TotalPageStorage = TotalPageStorage;

/* =========================================================================
 *  Constants
 * ======================================================================= */

/** Minimum delay between captureVisibleTab calls to respect rate limits. */
const CAPTURE_RATE_LIMIT_MS = 520;

/** URLs the extension cannot capture. */
const RESTRICTED_URL_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "edge://",
  "about:",
  "chrome.google.com/webstore",
  "microsoftedge.microsoft.com/addons",
  "devtools://",
  "view-source:",
];

/** Maximum single-image pixel dimension browsers can handle safely. */
const MAX_CANVAS_HEIGHT = 32767;

/* =========================================================================
 *  Capture State
 * ======================================================================= */

let captureState = {
  active: false,
  cancelled: false,
  tabId: null,
  windowId: null,
  popupPort: null,
};

/** Reset capture state to idle. */
function resetCaptureState() {
  captureState = {
    active: false,
    cancelled: false,
    tabId: null,
    windowId: null,
    popupPort: null,
  };
}

/* =========================================================================
 *  Helpers
 * ======================================================================= */

/**
 * Returns true if the URL cannot be captured by the extension.
 * @param {string} url
 * @returns {boolean}
 */
function isRestrictedURL(url) {
  if (!url) return false;
  const lower = url.toLowerCase();
  const protocols = ["chrome://", "chrome-extension://", "edge://", "about:", "devtools://", "view-source:"];
  if (protocols.some((p) => lower.startsWith(p))) return true;
  try {
    const parsed = new URL(lower);
    const fullHostPath = `${parsed.hostname}${parsed.pathname}`;
    return (
      fullHostPath.startsWith("chrome.google.com/webstore") ||
      fullHostPath.startsWith("chromewebstore.google.com") ||
      fullHostPath.startsWith("microsoftedge.microsoft.com/addons")
    );
  } catch {
    return false;
  }
}

/**
 * Promise-based delay.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generate a unique storage key for this capture.
 * @param {string} url - The page URL.
 * @returns {string}
 */
function generateStorageKey(url) {
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/\./g, "_");
    } catch {
      return "page";
    }
  })();
  return `capture_${host}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Send a message to the content script in the specified tab.
 * Wraps chrome.tabs.sendMessage in a Promise.
 * @param {number} tabId
 * @param {object} message
 * @returns {Promise<any>}
 */
function sendToContentScript(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

/**
 * Send a progress/status message back to the popup.
 * Uses the stored port if connected, otherwise tries chrome.runtime.sendMessage.
 * @param {object} message
 */
function sendToPopup(message) {
  try {
    if (captureState.popupPort) {
      captureState.popupPort.postMessage(message);
    } else {
      chrome.runtime.sendMessage(message).catch(() => {
        // Popup may have closed — that's fine.
      });
    }
  } catch {
    // Popup is gone — swallow.
  }
}

/* =========================================================================
 *  Core Capture Pipeline
 * ======================================================================= */

/**
 * Run the full capture pipeline. This is the main entry point called on
 * receipt of a "startCapture" message from the popup.
 *
 * @param {object} settings - User-provided capture settings.
 * @param {number} [settings.extraDelay=0] - Additional ms to wait after each scroll.
 * @param {boolean} [settings.autoStamp=false] - Whether to auto-stamp URL/date.
 * @param {string} [settings.format="png"] - Desired output format for the final image.
 */
async function runCapture(settings = {}) {
  if (captureState.active) {
    sendToPopup({ action: "captureError", error: "A capture is already in progress." });
    return;
  }

  captureState.active = true;
  captureState.cancelled = false;

  const extraDelay = Math.max(0, Number(settings.extraDelay) || 0);
  const autoStamp = Boolean(settings.autoStamp);
  const format = settings.format || "png";

  let tab = null;
  let storageKey = null;

  try {
    /* ── Step 1a: Get the active tab ──────────────────────────────── */
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tabs || tabs.length === 0) {
      throw new Error("No active tab found.");
    }
    tab = tabs[0];
    captureState.tabId = tab.id;
    captureState.windowId = tab.windowId;

    /* ── Step 1b–c: Inject content script (with visible-tab fallback) ─ */
    sendToPopup({ action: "captureProgress", current: 0, total: 0, status: "Preparing capture…" });

    let scriptInjected = false;
    if (!isRestrictedURL(tab.url)) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content/scroller.js"],
        });
        scriptInjected = true;
      } catch {
        scriptInjected = false;
      }
    }

    if (!scriptInjected) {
      // Single-viewport fallback (works on PDFs, about:blank, some internal/store pages)
      let fallbackUrl;
      try {
        fallbackUrl = await chrome.tabs.captureVisibleTab(captureState.windowId, { format: "png" });
      } catch {
        throw new Error(
          "Cannot capture this page. Browser internal pages and web store pages are restricted by the browser."
        );
      }

      storageKey = generateStorageKey(tab.url || "page");
      const chunkKey = `${storageKey}_chunk_0`;
      await TotalPageStorage.save(chunkKey, {
        type: "frameChunk",
        chunkIndex: 0,
        totalChunks: 1,
        frames: [{ index: 0, dataUrl: fallbackUrl, scrollY: 0, isLastFrame: true }],
      });
      await TotalPageStorage.save(storageKey, {
        type: "capture",
        url: tab.url || "",
        title: tab.title || "Captured Tab",
        capturedAt: new Date().toISOString(),
        scrollHeight: 0,
        scrollWidth: 0,
        viewportHeight: 0,
        viewportWidth: 0,
        devicePixelRatio: 1,
        scrollTarget: "window",
        elementRect: null,
        totalFrames: 1,
        lastFrameCropHeight: 0,
        format,
        autoStamp,
        chunkKeys: [chunkKey],
        totalPixelHeight: 0,
        exceedsMaxCanvas: false,
      });

      const editorURL = chrome.runtime.getURL(`editor/editor.html?key=${encodeURIComponent(storageKey)}`);
      await chrome.tabs.create({ url: editorURL });
      sendToPopup({ action: "captureComplete", storageKey });
      return;
    }

    // Brief pause to let the content script initialize.
    await delay(150);

    if (captureState.cancelled) throw new Error("Capture cancelled.");

    /* ── Step 1d: Get page dimensions from content script ─────────── */
    sendToPopup({ action: "captureProgress", current: 0, total: 0, status: "Measuring page…" });

    let pageInfo;
    try {
      pageInfo = await sendToContentScript(tab.id, { action: "getPageInfo" });
    } catch (e) {
      throw new Error(`Failed to get page info: ${e.message}`);
    }

    if (!pageInfo || !pageInfo.scrollHeight || !pageInfo.viewportHeight) {
      throw new Error("Content script returned invalid page dimensions.");
    }

    const {
      scrollHeight,
      scrollWidth,
      viewportHeight,
      viewportWidth,
      devicePixelRatio = 1,
      scrollTarget = "window",
      elementRect = null,
    } = pageInfo;

    /* ── Step 1e: Calculate frames ────────────────────────────────── */
    const totalFrames = Math.max(1, Math.ceil(scrollHeight / viewportHeight));

    sendToPopup({
      action: "captureProgress",
      current: 0,
      total: totalFrames,
      status: `Preparing to capture ${totalFrames} frame${totalFrames > 1 ? "s" : ""}…`,
    });

    if (captureState.cancelled) throw new Error("Capture cancelled.");

    /* ── Step 1f: Prepare capture (hide sticky elements, etc.) ────── */
    try {
      const prepResp = await sendToContentScript(tab.id, { action: "prepareCapture" });
      if (prepResp && prepResp.error) {
        // The content script caught an internal error and already ran its
        // own best-effort cleanup — this is still non-fatal for the
        // capture overall (we can proceed without the sticky-hide setup),
        // but it should be visible, not silently swallowed.
        console.warn("prepareCapture reported an error (non-fatal):", prepResp.error);
      }
    } catch (e) {
      // Non-fatal — we can continue without hiding sticky elements.
      console.warn("prepareCapture failed (non-fatal):", e.message);
    }

    /* ── Step 2: Capture loop ─────────────────────────────────────── */
    const frames = [];
    let lastCaptureTime = 0;

    for (let i = 0; i < totalFrames; i++) {
      if (captureState.cancelled) throw new Error("Capture cancelled.");

      const scrollPosition = i * viewportHeight;

      // 2a. Scroll to position and record the browser's actual clamped scrollTop
      let scrollResp;
      try {
        scrollResp = await sendToContentScript(tab.id, {
          action: "scrollTo",
          position: scrollPosition,
          frame: i,
        });
      } catch (e) {
        throw new Error(`Failed to scroll to frame ${i}: ${e.message}`);
      }

      // 2b–c. Pace only the remaining time since the previous captureVisibleTab call
      const elapsed = Date.now() - lastCaptureTime;
      const waitMs = Math.max(0, CAPTURE_RATE_LIMIT_MS - elapsed) + extraDelay;
      if (waitMs > 0) await delay(waitMs);

      if (captureState.cancelled) throw new Error("Capture cancelled.");

      // 2d. Capture the visible tab
      let dataUrl;
      try {
        lastCaptureTime = Date.now();
        dataUrl = await chrome.tabs.captureVisibleTab(captureState.windowId, {
          format: "png",
        });
      } catch (captureErr) {
        throw new Error(`captureVisibleTab failed on frame ${i}: ${captureErr.message}`);
      }

      const actualScrollY =
        scrollResp && typeof scrollResp.actualPosition === "number"
          ? scrollResp.actualPosition
          : scrollPosition;

      // 2f. Store frame
      frames.push({
        index: i,
        dataUrl,
        scrollY: actualScrollY,
        isLastFrame: i === totalFrames - 1,
      });

      // 2e. Report progress
      sendToPopup({
        action: "captureProgress",
        current: i + 1,
        total: totalFrames,
        status: `Captured frame ${i + 1} of ${totalFrames}`,
      });
    }

    if (captureState.cancelled) throw new Error("Capture cancelled.");

    /* ── Step 3: Post-capture ─────────────────────────────────────── */

    // 3a. Restore page state
    try {
      await sendToContentScript(tab.id, { action: "restoreCapture" });
    } catch {
      // Non-fatal.
      console.warn("restoreCapture failed (non-fatal).");
    }

    // 3b–c. Store frames in IndexedDB.
    //
    // For ultra-tall pages the total pixel height may exceed MAX_CANVAS_HEIGHT.
    // We always store frames as an array of dataURLs and let the editor stitch
    // them together on its own canvas (which can tile if needed).

    sendToPopup({ action: "captureProgress", current: totalFrames, total: totalFrames, status: "Saving capture data…" });

    storageKey = generateStorageKey(tab.url);

    // Calculate the last-frame crop height. The final frame may be only
    // partially filled if scrollHeight isn't a perfect multiple of viewportHeight.
    const lastFrameOverlap = (totalFrames * viewportHeight) - scrollHeight;
    const lastFrameCropHeight = viewportHeight - lastFrameOverlap;

    // Break frames into chunks if there are many (each dataURL is large).
    // We store up to 50 frames per chunk to stay well within IDB value limits.
    const FRAMES_PER_CHUNK = 50;
    const totalChunks = Math.ceil(frames.length / FRAMES_PER_CHUNK);
    const chunkKeys = [];

    for (let c = 0; c < totalChunks; c++) {
      const chunkStart = c * FRAMES_PER_CHUNK;
      const chunkEnd = Math.min(chunkStart + FRAMES_PER_CHUNK, frames.length);
      const chunkFrames = frames.slice(chunkStart, chunkEnd).map((f) => ({
        index: f.index,
        dataUrl: f.dataUrl,
        scrollY: f.scrollY,
        isLastFrame: f.isLastFrame,
      }));

      const chunkKey = `${storageKey}_chunk_${c}`;
      chunkKeys.push(chunkKey);

      await TotalPageStorage.save(chunkKey, {
        type: "frameChunk",
        chunkIndex: c,
        totalChunks,
        frames: chunkFrames,
      });
    }

    // Save the master metadata record.
    await TotalPageStorage.save(storageKey, {
      type: "capture",
      url: tab.url,
      title: tab.title || "",
      capturedAt: new Date().toISOString(),
      scrollHeight,
      scrollWidth,
      viewportHeight,
      viewportWidth,
      devicePixelRatio,
      scrollTarget,
      elementRect,
      totalFrames,
      lastFrameCropHeight,
      format,
      autoStamp,
      chunkKeys,
      totalPixelHeight: scrollHeight,
      exceedsMaxCanvas: scrollHeight * devicePixelRatio > MAX_CANVAS_HEIGHT,
    });

    // 3d. Open the editor tab.
    const editorURL = chrome.runtime.getURL(`editor/editor.html?key=${encodeURIComponent(storageKey)}`);
    await chrome.tabs.create({ url: editorURL });

    // 3e. Notify popup of success.
    sendToPopup({ action: "captureComplete", storageKey });

  } catch (err) {
    const errorMessage = err && err.message ? err.message : String(err);

    // If a tab was being captured, attempt to restore its state.
    if (tab && tab.id) {
      try {
        await sendToContentScript(tab.id, { action: "restoreCapture" });
      } catch {
        // Best-effort.
      }
    }

    sendToPopup({ action: "captureError", error: errorMessage });
  } finally {
    resetCaptureState();
  }
}

/* =========================================================================
 *  Cancel Handler
 * ======================================================================= */

/**
 * Handle a "cancelCapture" request.
 */
async function handleCancel() {
  if (!captureState.active) return;

  captureState.cancelled = true;

  // Attempt an immediate page restore.
  if (captureState.tabId) {
    try {
      await sendToContentScript(captureState.tabId, { action: "restoreCapture" });
    } catch {
      // Best-effort.
    }
  }

  sendToPopup({
    action: "captureProgress",
    current: 0,
    total: 0,
    status: "Capture cancelled.",
  });
}

/* =========================================================================
 *  Message Listeners
 * ======================================================================= */

// Long-lived port connection from the popup.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === "totalpage-popup") {
    captureState.popupPort = port;

    port.onMessage.addListener((msg) => {
      if (!msg || !msg.action) return;

      switch (msg.action) {
        case "startCapture":
          runCapture(msg.settings || {});
          break;
        case "cancelCapture":
          handleCancel();
          break;
        default:
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      if (captureState.popupPort === port) {
        captureState.popupPort = null;
      }
    });
  }
});

// One-shot messages (fallback if popup doesn't use a port).
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.action) return false;

  switch (message.action) {
    case "startCapture":
      runCapture(message.settings || {});
      sendResponse({ received: true });
      return false;

    case "cancelCapture":
      handleCancel();
      sendResponse({ received: true });
      return false;

    case "getCaptureStatus":
      sendResponse({
        active: captureState.active,
        cancelled: captureState.cancelled,
      });
      return false;

    case "loadCapture":
      // Utility: allow any extension page to load capture data from IDB.
      TotalPageStorage.load(message.key)
        .then((data) => sendResponse({ data }))
        .catch((err) => sendResponse({ error: err.message }));
      return true; // keep message channel open for async response

    case "loadFrameChunk":
      TotalPageStorage.load(message.chunkKey)
        .then((data) => sendResponse({ data }))
        .catch((err) => sendResponse({ error: err.message }));
      return true;

    case "deleteCapture":
      (async () => {
        try {
          // Load the metadata to find associated chunk keys.
          const meta = await TotalPageStorage.load(message.key);
          if (meta && meta.chunkKeys && Array.isArray(meta.chunkKeys)) {
            for (const ck of meta.chunkKeys) {
              if (ck !== message.key) {
                await TotalPageStorage.remove(ck);
              }
            }
          }
          await TotalPageStorage.remove(message.key);
          sendResponse({ success: true });
        } catch (err) {
          sendResponse({ error: err.message });
        }
      })();
      return true;

    case "listCaptures":
      TotalPageStorage.list()
        .then((items) => sendResponse({ items }))
        .catch((err) => sendResponse({ error: err.message }));
      return true;

    default:
      return false;
  }
});

/* =========================================================================
 *  Service Worker Lifecycle
 * ======================================================================= */

// Clean up stale captures on service worker startup.
(async () => {
  try {
    await TotalPageStorage.cleanup(24 * 60 * 60 * 1000); // 24 hours
  } catch (e) {
    console.warn("TotalPage: startup cleanup failed:", e);
  }
})();

// Also clean up when the extension is installed or updated.
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await TotalPageStorage.cleanup(24 * 60 * 60 * 1000);
  } catch (e) {
    console.warn("TotalPage: onInstalled cleanup failed:", e);
  }
});
