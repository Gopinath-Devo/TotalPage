/**
 * TotalPage — Popup Controller (popup.js)
 * Zero-click instant capture with segmented box loader & cancel button.
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 */

(function () {
  "use strict";

  const RING_CIRCUMFERENCE = 251.2; // 2 * PI * r(40), matches the SVG in popup.html
  const DEFAULT_SETTINGS = {
    autoStamp: false,
    extraDelay: 0,
    defaultFormat: "png",
  };

  const els = {
    status: document.getElementById("status"),
    progressContainer: document.getElementById("progressContainer"),
    ringProgress: document.getElementById("ringProgress"),
    progressPercent: document.getElementById("progressPercent"),
    stepStatus: document.getElementById("stepStatus"),
    cancelBtn: document.getElementById("cancelBtn"),
    settingsToggle: document.getElementById("settingsToggle"),
    settingsPanel: document.getElementById("settingsPanel"),
    autoStamp: document.getElementById("autoStamp"),
    extraDelay: document.getElementById("extraDelay"),
    defaultFormat: document.getElementById("defaultFormat"),
    errorDisplay: document.getElementById("errorDisplay"),
  };

  let port = null;
  let currentSettings = { ...DEFAULT_SETTINGS };

  /**
   * Smoothly fills the circular progress ring to `pct` (0–100). The ring's
   * CSS transition on stroke-dashoffset handles the easing; this just sets
   * the target offset, and the SVG keeps rotating continuously via CSS so
   * the loader always reads as live, circular motion rather than a static
   * fill bar.
   */
  function updateRing(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    const offset = RING_CIRCUMFERENCE - (clamped / 100) * RING_CIRCUMFERENCE;
    els.ringProgress.style.strokeDashoffset = String(offset);
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
      currentSettings = {
        autoStamp: Boolean(stored.autoStamp),
        extraDelay: Math.max(0, Number(stored.extraDelay) || 0),
        defaultFormat: stored.defaultFormat || "png",
      };
    } catch {
      currentSettings = { ...DEFAULT_SETTINGS };
    }
    els.autoStamp.checked = currentSettings.autoStamp;
    els.extraDelay.value = String(currentSettings.extraDelay);
    els.defaultFormat.value = currentSettings.defaultFormat;
  }

  async function saveSettings() {
    currentSettings = {
      autoStamp: els.autoStamp.checked,
      extraDelay: Math.max(0, Number(els.extraDelay.value) || 0),
      defaultFormat: els.defaultFormat.value || "png",
    };
    try { await chrome.storage.local.set(currentSettings); } catch {}
  }

  function showProgress(current, total, statusText) {
    els.errorDisplay.hidden = true;
    els.progressContainer.hidden = false;
    els.status.textContent = "Screen capture in progress…";

    let pct = 0;
    if (total > 0) pct = Math.min(100, Math.round((current / total) * 100));

    updateRing(pct);
    els.progressPercent.textContent = `${pct}%`;
    els.stepStatus.textContent = statusText || (total > 0 ? `Section ${current} of ${total}` : "Preparing…");
  }

  function showError(message) {
    els.progressContainer.hidden = true;
    els.status.textContent = "Capture unavailable";
    els.errorDisplay.textContent = message || "An unexpected error occurred.";
    els.errorDisplay.hidden = false;
  }

  function handleBackgroundMessage(msg) {
    if (!msg || !msg.action) return;
    switch (msg.action) {
      case "captureProgress":
        showProgress(msg.current || 0, msg.total || 0, msg.status);
        break;
      case "captureComplete":
        showProgress(1, 1, "Opening TotalPage…");
        els.status.textContent = "Complete!";
        els.cancelBtn.disabled = true;
        setTimeout(() => window.close(), 300);
        break;
      case "captureError":
        showError(msg.error);
        break;
      default:
        break;
    }
  }

  function connectAndStartCapture() {
    port = chrome.runtime.connect({ name: "totalpage-popup" });
    port.onMessage.addListener(handleBackgroundMessage);
    showProgress(0, 0, "Starting capture…");
    port.postMessage({
      action: "startCapture",
      settings: {
        autoStamp: currentSettings.autoStamp,
        extraDelay: currentSettings.extraDelay,
        format: currentSettings.defaultFormat,
      },
    });
  }

  chrome.runtime.onMessage.addListener(handleBackgroundMessage);

  els.settingsToggle.addEventListener("click", () => {
    els.settingsPanel.hidden = !els.settingsPanel.hidden;
  });

  els.autoStamp.addEventListener("change", saveSettings);
  els.extraDelay.addEventListener("change", saveSettings);
  els.defaultFormat.addEventListener("change", saveSettings);

  els.cancelBtn.addEventListener("click", () => {
    els.cancelBtn.disabled = true;
    els.stepStatus.textContent = "Cancelling…";
    if (port) port.postMessage({ action: "cancelCapture" });
    else chrome.runtime.sendMessage({ action: "cancelCapture" }).catch(() => {});
  });

  document.addEventListener("DOMContentLoaded", async () => {
    updateRing(0);
    await loadSettings();
    connectAndStartCapture();
  });
})();
