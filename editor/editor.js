/**
 * TotalPage — 4-View Viewer, Annotation Studio, Files & Settings (editor.js)
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 */

(function () {
  "use strict";

  const MAX_CANVAS_HEIGHT = 32767;
  const MAX_CLIPBOARD_PIXELS = 25000000;

  const els = {
    backBtn: document.getElementById("backBtn"),
    brandTitle: document.getElementById("brandTitle"),
    editToolbar: document.getElementById("editToolbar"),
    viewActions: document.getElementById("viewActions"),
    editActions: document.getElementById("editActions"),
    enterEditBtn: document.getElementById("enterEditBtn"),
    viewCopyBtn: document.getElementById("viewCopyBtn"),
    viewDeleteBtn: document.getElementById("viewDeleteBtn"),
    viewPdfBtn: document.getElementById("viewPdfBtn"),
    viewDownloadBtn: document.getElementById("viewDownloadBtn"),
    navFilesBtn: document.getElementById("navFilesBtn"),
    navSettingsBtn: document.getElementById("navSettingsBtn"),

    layersSidebar: document.getElementById("layersSidebar"),
    layersList: document.getElementById("layersList"),
    toggleLayersBtn: document.getElementById("toggleLayersBtn"),
    togglePropsBtn: document.getElementById("togglePropsBtn"),
    workspace: document.getElementById("workspace"),
    loading: document.getElementById("loadingIndicator"),
    stageWrapper: document.getElementById("stageWrapper"),
    stampBannerTop: document.getElementById("stampBannerTop"),
    stampBannerBottom: document.getElementById("stampBannerBottom"),
    mainCanvas: document.getElementById("mainCanvas"),
    overlayCanvas: document.getElementById("overlayCanvas"),
    frameSidebar: document.getElementById("frameSidebar"),
    frameOptionsPanel: document.getElementById("frameOptionsPanel"),
    elementPropsPanel: document.getElementById("elementPropsPanel"),
    filesView: document.getElementById("filesView"),
    settingsView: document.getElementById("settingsView"),

    propLayerTitle: document.getElementById("propLayerTitle"),
    propX: document.getElementById("propX"),
    propY: document.getElementById("propY"),
    propW: document.getElementById("propW"),
    propH: document.getElementById("propH"),
    propFillSection: document.getElementById("propFillSection"),
    propFillEnabled: document.getElementById("propFillEnabled"),
    propFillColor: document.getElementById("propFillColor"),
    propOutlineSection: document.getElementById("propOutlineSection"),
    propColor: document.getElementById("propColor"),
    propWidth: document.getElementById("propWidth"),
    propRadiusSection: document.getElementById("propRadiusSection"),
    propRadiusHeading: document.getElementById("propRadiusHeading"),
    propRadius: document.getElementById("propRadius"),
    propTextSection: document.getElementById("propTextSection"),
    propFontSize: document.getElementById("propFontSize"),
    propTextContent: document.getElementById("propTextContent"),
    propDeleteBtn: document.getElementById("propDeleteBtn"),

    exportBtn: document.getElementById("exportBtn"),
    exportMenu: document.getElementById("exportMenu"),
    exportCopy: document.getElementById("exportCopy"),
    exportPng: document.getElementById("exportPng"),
    exportJpg: document.getElementById("exportJpg"),
    exportPdf: document.getElementById("exportPdf"),
    jpgQuality: document.getElementById("jpgQuality"),
    jpgQualityVal: document.getElementById("jpgQualityVal"),
    pdfPageSize: document.getElementById("pdfPageSize"),

    colorPicker: document.getElementById("colorPicker"),
    strokeWidth: document.getElementById("strokeWidth"),
    fontSize: document.getElementById("fontSize"),
    undoBtn: document.getElementById("undoBtn"),
    redoBtn: document.getElementById("redoBtn"),
    zoomOutBtn: document.getElementById("zoomOutBtn"),
    zoomInBtn: document.getElementById("zoomInBtn"),
    zoomLabel: document.getElementById("zoomLabel"),

    cropOverlay: document.getElementById("cropOverlay"),
    cropBox: document.getElementById("cropBox"),
    cropDimensions: document.getElementById("cropDimensions"),
    cropApply: document.getElementById("cropApply"),
    cropCancel: document.getElementById("cropCancel"),

    filesList: document.getElementById("filesList"),
    filesSelectAll: document.getElementById("filesSelectAll"),
    filesSelectedCount: document.getElementById("filesSelectedCount"),
    filesBulkDownload: document.getElementById("filesBulkDownload"),
    filesBulkDelete: document.getElementById("filesBulkDelete"),

    optFormatGroup: document.getElementById("optFormatGroup"),
    optPaperSize: document.getElementById("optPaperSize"),
    optSmartPdf: document.getElementById("optSmartPdf"),
    optAutoStamp: document.getElementById("optAutoStamp"),
    optDirectory: document.getElementById("optDirectory"),
    optSaveAs: document.getElementById("optSaveAs"),
    optAutoDownload: document.getElementById("optAutoDownload"),
    optExtraDelay: document.getElementById("optExtraDelay"),
    optFitDocs: document.getElementById("optFitDocs"),

    permFileBadge: document.getElementById("permFileBadge"),
    permFileNote: document.getElementById("permFileNote"),
    permFileBtn: document.getElementById("permFileBtn"),
    permHostBadge: document.getElementById("permHostBadge"),
    permHostBtn: document.getElementById("permHostBtn"),
    permDownloadsBadge: document.getElementById("permDownloadsBadge"),
    permDownloadsBtn: document.getElementById("permDownloadsBtn"),
    permClipboardBadge: document.getElementById("permClipboardBadge"),
    permClipboardBtn: document.getElementById("permClipboardBtn"),
    bmcBtn: document.getElementById("bmcBtn"),

    toast: document.getElementById("toast"),
  };

  const mainCtx = els.mainCanvas.getContext("2d", { willReadFrequently: true });
  const overlayCtx = els.overlayCanvas.getContext("2d");

  const state = {
    mode: "view",
    storageKey: null,
    tool: "select",
    color: "#ef4444",
    strokeWidth: 3,
    fontSize: 18,
    annotations: [],
    undoStack: [],
    redoStack: [],
    selectedIndex: -1,
    isDrawing: false,
    isDragging: false,
    dragLastX: 0,
    dragLastY: 0,
    startX: 0,
    startY: 0,
    currentPoints: [],
    baseCanvas: null,
    extraTiles: [],
    metadata: null,
    frameStyle: "none",
    dateStyle: "none",
    zoom: "fit",
    cropRect: null,
    jpgQuality: 0.92,
    settings: {
      defaultFormat: "png",
      pdfPageSize: "a4",
      smartPdf: true,
      autoStamp: false,
      directory: "",
      saveAs: false,
      autoDownload: false,
      extraDelay: 0,
      fitGoogleDocs: true,
    },
  };

  let toastTimer = null;

  /* =========================================================================
   *  Mode & Zoom Management
   * ======================================================================= */

  function setMode(mode) {
    state.mode = mode;
    document.body.className = `mode-${mode}`;

    const isCaptureView = mode === "view" || mode === "edit";
    els.workspace.classList.toggle("hidden", !isCaptureView);
    els.filesView.classList.toggle("hidden", mode !== "files");
    els.settingsView.classList.toggle("hidden", mode !== "settings");

    els.editToolbar.classList.toggle("hidden", mode !== "edit");
    els.editActions.classList.toggle("hidden", mode !== "edit");
    els.layersSidebar.classList.toggle("hidden", mode !== "edit");
    els.frameSidebar.classList.toggle("hidden", mode !== "edit");
    els.viewActions.classList.toggle("hidden", mode !== "view");

    els.backBtn.classList.toggle("hidden", mode === "view" || !state.baseCanvas);
    els.navFilesBtn.classList.toggle("active", mode === "files");
    els.navSettingsBtn.classList.toggle("active", mode === "settings");

    if (mode === "edit") {
      els.brandTitle.textContent = "Editor";
      if (state.zoom === "fit") state.zoom = 0.75;
      applyZoom();
      renderLayersSidebar();
      renderPropertiesSidebar();
    } else if (mode === "files") {
      els.brandTitle.textContent = "TotalPage";
      renderFilesList();
    } else if (mode === "settings") {
      els.brandTitle.textContent = "TotalPage";
      syncSettingsUI();
      refreshPermissionsUI();
    } else {
      els.brandTitle.textContent = "TotalPage";
      state.zoom = "fit";
      state.selectedIndex = -1;
      applyZoom();
    }
    redraw();
  }

  function applyZoom() {
    if (!state.baseCanvas) return;
    if (state.zoom === "fit") {
      els.stageWrapper.classList.add("fit-view");
      els.stageWrapper.style.width = "";
      els.mainCanvas.style.width = "";
      els.zoomLabel.textContent = "Fit";
    } else {
      els.stageWrapper.classList.remove("fit-view");
      const dpr = state.metadata?.devicePixelRatio || 1;
      const cssW = Math.max(100, Math.round((state.baseCanvas.width / dpr) * state.zoom));
      els.stageWrapper.style.width = `${cssW}px`;
      els.mainCanvas.style.width = `${cssW}px`;
      els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
    }
  }

  /* =========================================================================
   *  Utilities & History
   * ======================================================================= */

  function showToast(msg, duration = 2400) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), duration);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to decode captured frame."));
      img.src = src;
    });
  }

  function cloneAnnotations(list) {
    return list.map((a) => (a.points ? { ...a, points: a.points.map((p) => ({ ...p })) } : { ...a }));
  }

  function cloneCanvas(src) {
    const copy = document.createElement("canvas");
    copy.width = src.width;
    copy.height = src.height;
    copy.getContext("2d").drawImage(src, 0, 0);
    return copy;
  }

  function pushUndo(includeBase = false) {
    state.undoStack.push({
      annotations: cloneAnnotations(state.annotations),
      baseCanvas: includeBase ? cloneCanvas(state.baseCanvas) : null,
    });
    if (state.undoStack.length > 40) state.undoStack.shift();
    state.redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    els.undoBtn.disabled = state.undoStack.length === 0;
    els.redoBtn.disabled = state.redoStack.length === 0;
  }

  function undo() {
    if (state.undoStack.length === 0) return;
    const prev = state.undoStack.pop();
    state.redoStack.push({
      annotations: cloneAnnotations(state.annotations),
      baseCanvas: prev.baseCanvas ? cloneCanvas(state.baseCanvas) : null,
    });
    if (prev.baseCanvas) {
      state.baseCanvas = prev.baseCanvas;
      syncCanvasSizes(state.baseCanvas.width, state.baseCanvas.height);
    }
    state.annotations = prev.annotations;
    state.selectedIndex = -1;
    updateHistoryButtons();
    renderLayersSidebar();
    renderPropertiesSidebar();
    redraw();
  }

  function redo() {
    if (state.redoStack.length === 0) return;
    const next = state.redoStack.pop();
    state.undoStack.push({
      annotations: cloneAnnotations(state.annotations),
      baseCanvas: next.baseCanvas ? cloneCanvas(state.baseCanvas) : null,
    });
    if (next.baseCanvas) {
      state.baseCanvas = next.baseCanvas;
      syncCanvasSizes(state.baseCanvas.width, state.baseCanvas.height);
    }
    state.annotations = next.annotations;
    state.selectedIndex = -1;
    updateHistoryButtons();
    renderLayersSidebar();
    renderPropertiesSidebar();
    redraw();
  }

  function syncCanvasSizes(width, height) {
    els.mainCanvas.width = width;
    els.mainCanvas.height = height;
    els.overlayCanvas.width = width;
    els.overlayCanvas.height = height;
  }

  function getCanvasCoords(e) {
    const rect = els.mainCanvas.getBoundingClientRect();
    const scaleX = els.mainCanvas.width / rect.width;
    const scaleY = els.mainCanvas.height / rect.height;
    return {
      x: Math.max(0, Math.min(els.mainCanvas.width, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(els.mainCanvas.height, (e.clientY - rect.top) * scaleY)),
    };
  }

  /* =========================================================================
   *  Frame Stitching
   * ======================================================================= */

  async function stitchCapture(capture) {
    const { metadata, frames } = capture;
    if (!frames || frames.length === 0) throw new Error("No captured frames found.");

    const dpr = metadata.devicePixelRatio || 1;
    const isElementTarget = metadata.scrollTarget === "element" && metadata.elementRect;
    const firstImg = await loadImage(frames[0].dataUrl);

    // For an inner-scrollable-element capture (e.g. a chat app whose sidebar
    // is fixed and only the main column scrolls), every frame is still a
    // FULL viewport screenshot — only the container's own column actually
    // has new content between frames. The final image is therefore full
    // viewport width (so the sidebar/header survive), with extra height
    // added only for whatever scrolled content doesn't fit in one view.
    let containerLeftPx = 0, containerTopPx = 0, containerWidthPx = 0, containerClientHeightPx = 0;
    let targetWidthPx, totalHeightPx;
    if (isElementTarget) {
      const rect = metadata.elementRect;
      containerLeftPx = Math.max(0, Math.round(rect.left * dpr));
      containerTopPx = Math.max(0, Math.round(rect.top * dpr));
      containerClientHeightPx = Math.round(rect.height * dpr);
      targetWidthPx = firstImg.naturalWidth;
      containerWidthPx = Math.min(targetWidthPx - containerLeftPx, Math.round(rect.width * dpr));
      totalHeightPx = Math.max(
        firstImg.naturalHeight,
        containerTopPx + Math.round((metadata.scrollHeight || rect.height) * dpr)
      );
    } else {
      targetWidthPx = firstImg.naturalWidth;
      totalHeightPx = Math.max(
        firstImg.naturalHeight,
        Math.round((metadata.scrollHeight || firstImg.naturalHeight / dpr) * dpr)
      );
    }

    const primaryHeight = Math.min(totalHeightPx, MAX_CANVAS_HEIGHT);
    const primaryCanvas = document.createElement("canvas");
    primaryCanvas.width = targetWidthPx;
    primaryCanvas.height = primaryHeight;
    const pCtx = primaryCanvas.getContext("2d");

    const extraTiles = [];
    let remainingHeight = totalHeightPx - primaryHeight;
    let tileOffsetY = primaryHeight;
    while (remainingHeight > 0) {
      const tileH = Math.min(remainingHeight, MAX_CANVAS_HEIGHT);
      const tileCanvas = document.createElement("canvas");
      tileCanvas.width = targetWidthPx;
      tileCanvas.height = tileH;
      extraTiles.push({ canvas: tileCanvas, offsetY: tileOffsetY });
      tileOffsetY += tileH;
      remainingHeight -= tileH;
    }

    // For the inner-scroll-element case, pre-fill every canvas/tile that
    // extends past one full viewport with the pixel row from the bottom
    // edge of frame 0, stretched downward. Most app shells have a solid
    // (or near-solid) background beside the scroll column, so this reads
    // as a seamless continuation of the sidebar/chrome rather than a blank
    // gap, without us having to fabricate content that was never captured.
    if (isElementTarget && totalHeightPx > firstImg.naturalHeight) {
      const edgeSrcY = Math.max(0, firstImg.naturalHeight - 1);
      const fillInto = (ctx, canvasOffsetY, canvasHeight) => {
        const fillStart = Math.max(firstImg.naturalHeight, canvasOffsetY);
        const fillEnd = canvasOffsetY + canvasHeight;
        if (fillEnd <= fillStart) return;
        ctx.drawImage(
          firstImg,
          0, edgeSrcY, firstImg.naturalWidth, 1,
          0, fillStart - canvasOffsetY, targetWidthPx, fillEnd - fillStart
        );
      };
      fillInto(pCtx, 0, primaryHeight);
      for (const tile of extraTiles) {
        fillInto(tile.canvas.getContext("2d"), tile.offsetY, tile.canvas.height);
      }
    }

    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const img = i === 0 ? firstImg : await loadImage(frame.dataUrl);

      let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight, destY, drawW = targetWidthPx;

      if (isElementTarget && i === 0) {
        // Frame 0 is the full shell (sidebar/header + the container's
        // initial view) drawn exactly where it was captured — this is what
        // naturally places the container's first screenful at
        // containerTopPx, with no special-case math needed.
        destY = 0;
      } else if (isElementTarget) {
        // Every later frame only contributes the container's own column —
        // everything else in that screenshot is the same fixed chrome
        // already drawn from frame 0, so redrawing it would just repeat it.
        sx = containerLeftPx;
        sy = Math.max(0, Math.round(metadata.elementRect.top * dpr));
        sw = Math.min(img.naturalWidth - sx, containerWidthPx);
        sh = Math.min(img.naturalHeight - sy, containerClientHeightPx);
        drawW = sw;
        destY = containerTopPx + Math.round((frame.scrollY || 0) * dpr);
      } else {
        destY = Math.round((frame.scrollY || 0) * dpr);
      }

      let drawH = sh;

      if (frame.isLastFrame && frames.length > 1 && metadata.lastFrameCropHeight) {
        const cropPx = Math.round(metadata.lastFrameCropHeight * dpr);
        if (cropPx > 0 && cropPx < sh) {
          sy += sh - cropPx;
          drawH = cropPx;
          destY = totalHeightPx - cropPx;
        }
      }

      const destX = isElementTarget && i > 0 ? containerLeftPx : 0;

      if (destY < primaryHeight) {
        const clipH = Math.min(drawH, primaryHeight - destY);
        pCtx.drawImage(img, sx, sy, sw, clipH, destX, destY, drawW, clipH);
      }

      for (const tile of extraTiles) {
        const tileStart = tile.offsetY;
        const tileEnd = tileStart + tile.canvas.height;
        const overlapStart = Math.max(tileStart, destY);
        const overlapEnd = Math.min(tileEnd, destY + drawH);
        if (overlapEnd > overlapStart) {
          const sliceSrcY = sy + (overlapStart - destY);
          const sliceH = overlapEnd - overlapStart;
          tile.canvas.getContext("2d").drawImage(img, sx, sliceSrcY, sw, sliceH, destX, overlapStart - tileStart, drawW, sliceH);
        }
      }
    }

    state.baseCanvas = primaryCanvas;
    state.extraTiles = extraTiles.map((t) => t.canvas);
    syncCanvasSizes(primaryCanvas.width, primaryCanvas.height);
  }

  /* =========================================================================
   *  URL & Browser Frame + Date/Time Banner
   * ======================================================================= */

  function formatCaptureDate() {
    const dt = state.metadata?.capturedAt ? new Date(state.metadata.capturedAt) : new Date();
    switch (state.dateStyle) {
      case "date": return dt.toLocaleDateString();
      case "datetime": return dt.toLocaleString();
      case "iso": return dt.toISOString();
      default: return "";
    }
  }

  function renderStampBanners() {
    const urlText = state.metadata?.url || "";
    const dateText = formatCaptureDate();

    els.stampBannerTop.className = "stamp-banner hidden";
    els.stampBannerBottom.className = "stamp-banner hidden";
    els.stampBannerTop.innerHTML = "";
    els.stampBannerBottom.innerHTML = "";

    if (state.frameStyle === "none" && state.dateStyle === "none") return;

    if (state.frameStyle === "macos") {
      els.stampBannerTop.className = "stamp-banner macos-frame";
      els.stampBannerTop.innerHTML = `
        <div class="frame-top-row">
          <div class="mac-dots"><span></span><span></span><span></span></div>
          <span class="stamp-date-text">${escapeHtml(dateText)}</span>
        </div>
        <div class="frame-url-bar">${escapeHtml(urlText)}</div>
      `;
    } else if (state.frameStyle === "windows") {
      els.stampBannerTop.className = "stamp-banner windows-frame";
      els.stampBannerTop.innerHTML = `
        <div class="frame-top-row">
          <span class="stamp-date-text">${escapeHtml(dateText)}</span>
          <div class="win-controls"><span>—</span><span>□</span><span>✕</span></div>
        </div>
        <div class="frame-url-bar">${escapeHtml(urlText)}</div>
      `;
    } else if (state.frameStyle === "url-bottom") {
      els.stampBannerBottom.className = "stamp-banner";
      els.stampBannerBottom.innerHTML = `
        <span class="stamp-url-only">${escapeHtml(urlText)}</span>
        <span class="stamp-date-text">${escapeHtml(dateText)}</span>
      `;
    } else {
      els.stampBannerTop.className = "stamp-banner";
      els.stampBannerTop.innerHTML = `
        <span class="stamp-url-only">${state.frameStyle === "url-top" ? escapeHtml(urlText) : ""}</span>
        <span class="stamp-date-text">${escapeHtml(dateText)}</span>
      `;
    }
  }

  /* =========================================================================
   *  Canvas Rendering & Annotations (incl. Fill, Rounded Corners, Blur Radius)
   * ======================================================================= */

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const rx = Math.min(x, x + w);
    const ry = Math.min(y, y + h);
    const rw = Math.abs(w);
    const rh = Math.abs(h);
    const rad = Math.max(0, Math.min(r || 0, rw / 2, rh / 2));
    ctx.beginPath();
    if (rad === 0) {
      ctx.rect(rx, ry, rw, rh);
    } else {
      ctx.roundRect(rx, ry, rw, rh, rad);
    }
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, strokeWidth) {
    const headLen = Math.max(12, strokeWidth * 4);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = strokeWidth;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(angle) * (headLen * 0.5), y2 - Math.sin(angle) * (headLen * 0.5));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHighlight(ctx, points, color, strokeWidth) {
    if (!points || points.length < 2) return;
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = color;
    ctx.lineWidth = strokeWidth * 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
    ctx.restore();
  }

  function drawPixelate(ctx, x, y, w, h, pixelSize = 12) {
    const size = Math.max(2, Number(pixelSize) || 12);
    const rx = Math.max(0, Math.round(Math.min(x, x + w)));
    const ry = Math.max(0, Math.round(Math.min(y, y + h)));
    const rw = Math.min(ctx.canvas.width - rx, Math.round(Math.abs(w)));
    const rh = Math.min(ctx.canvas.height - ry, Math.round(Math.abs(h)));
    if (rw <= 0 || rh <= 0) return;

    const imgData = ctx.getImageData(rx, ry, rw, rh);
    const data = imgData.data;

    for (let by = 0; by < rh; by += size) {
      for (let bx = 0; bx < rw; bx += size) {
        const bw = Math.min(size, rw - bx);
        const bh = Math.min(size, rh - by);
        let r = 0, g = 0, b = 0, count = 0;
        for (let py = 0; py < bh; py++) {
          for (let px = 0; px < bw; px++) {
            const idx = ((by + py) * rw + (bx + px)) * 4;
            r += data[idx]; g += data[idx + 1]; b += data[idx + 2]; count++;
          }
        }
        const avgR = Math.round(r / count), avgG = Math.round(g / count), avgB = Math.round(b / count);
        for (let py = 0; py < bh; py++) {
          for (let px = 0; px < bw; px++) {
            const idx = ((by + py) * rw + (bx + px)) * 4;
            data[idx] = avgR; data[idx + 1] = avgG; data[idx + 2] = avgB;
          }
        }
      }
    }
    ctx.putImageData(imgData, rx, ry);
  }

  function getAnnotationBounds(a) {
    switch (a.type) {
      case "arrow":
        return { x: Math.min(a.x1, a.x2) - 8, y: Math.min(a.y1, a.y2) - 8, w: Math.abs(a.x2 - a.x1) + 16, h: Math.abs(a.y2 - a.y1) + 16 };
      case "rect":
      case "blur":
        return { x: Math.min(a.x, a.x + a.w), y: Math.min(a.y, a.y + a.h), w: Math.abs(a.w), h: Math.abs(a.h) };
      case "ellipse":
        return { x: a.cx - a.rx, y: a.cy - a.ry, w: a.rx * 2, h: a.ry * 2 };
      case "highlight": {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of a.points) {
          if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
        }
        return { x: minX - 10, y: minY - 10, w: maxX - minX + 20, h: maxY - minY + 20 };
      }
      case "text": {
        mainCtx.save();
        mainCtx.font = `600 ${a.fontSize}px system-ui, sans-serif`;
        const lines = a.text.split("\n");
        const maxW = Math.max(...lines.map((l) => mainCtx.measureText(l).width), 20);
        mainCtx.restore();
        return { x: a.x - 4, y: a.y - a.fontSize, w: maxW + 8, h: lines.length * a.fontSize * 1.25 };
      }
      default:
        return { x: 0, y: 0, w: 0, h: 0 };
    }
  }

  function drawAnnotation(ctx, a) {
    ctx.save();
    switch (a.type) {
      case "arrow":
        drawArrow(ctx, a.x1, a.y1, a.x2, a.y2, a.color, a.strokeWidth);
        break;
      case "rect":
        drawRoundedRectPath(ctx, a.x, a.y, a.w, a.h, a.borderRadius || 0);
        if (a.fillEnabled) {
          ctx.fillStyle = a.fillColor || "#ffffff";
          ctx.fill();
        }
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.strokeWidth;
        ctx.stroke();
        break;
      case "ellipse":
        ctx.beginPath();
        ctx.ellipse(a.cx, a.cy, Math.max(1, a.rx), Math.max(1, a.ry), 0, 0, Math.PI * 2);
        if (a.fillEnabled) {
          ctx.fillStyle = a.fillColor || "#ffffff";
          ctx.fill();
        }
        ctx.strokeStyle = a.color;
        ctx.lineWidth = a.strokeWidth;
        ctx.stroke();
        break;
      case "highlight":
        drawHighlight(ctx, a.points, a.color, a.strokeWidth);
        break;
      case "text":
        ctx.fillStyle = a.color;
        ctx.font = `600 ${a.fontSize}px system-ui, sans-serif`;
        a.text.split("\n").forEach((line, idx) => ctx.fillText(line, a.x, a.y + idx * a.fontSize * 1.25));
        break;
      case "blur":
        drawPixelate(ctx, a.x, a.y, a.w, a.h, a.pixelSize || 12);
        break;
      default:
        break;
    }
    ctx.restore();
  }

  function redraw() {
    if (!state.baseCanvas) return;
    mainCtx.clearRect(0, 0, els.mainCanvas.width, els.mainCanvas.height);
    mainCtx.drawImage(state.baseCanvas, 0, 0);
    for (const a of state.annotations) drawAnnotation(mainCtx, a);
    if (state.mode === "edit" && state.selectedIndex >= 0 && state.annotations[state.selectedIndex]) {
      const b = getAnnotationBounds(state.annotations[state.selectedIndex]);
      mainCtx.save();
      mainCtx.strokeStyle = "#2563eb";
      mainCtx.lineWidth = 2;
      mainCtx.setLineDash([6, 4]);
      mainCtx.strokeRect(b.x, b.y, b.w, b.h);
      mainCtx.restore();
    }
  }

  /* =========================================================================
   *  Left Layers Sidebar & Right Element Properties Sidebar
   * ======================================================================= */

  function renderLayersSidebar() {
    if (state.annotations.length === 0) {
      els.layersList.innerHTML = `<div class="layers-empty">No layers yet. Draw shapes, text, or blur on the image.</div>`;
      return;
    }

    const labelMap = { rect: "rectangle", ellipse: "ellipse", arrow: "arrow", highlight: "highlight", text: "text", blur: "blur" };
    els.layersList.innerHTML = state.annotations.map((a, idx) => {
      const label = labelMap[a.type] || a.type;
      const activeClass = idx === state.selectedIndex ? "active" : "";
      return `<button type="button" class="layer-item ${activeClass}" data-idx="${idx}"><span>${escapeHtml(label)}</span></button>`;
    }).join("");

    els.layersList.querySelectorAll(".layer-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedIndex = Number(btn.dataset.idx);
        setTool("select", false);
        renderLayersSidebar();
        renderPropertiesSidebar();
        redraw();
      });
    });
  }

  function renderPropertiesSidebar() {
    const a = state.selectedIndex >= 0 ? state.annotations[state.selectedIndex] : null;
    if (!a) {
      els.frameOptionsPanel.classList.remove("hidden");
      els.elementPropsPanel.classList.add("hidden");
      return;
    }

    els.frameOptionsPanel.classList.add("hidden");
    els.elementPropsPanel.classList.remove("hidden");

    const titleMap = { rect: "Rectangle", ellipse: "Ellipse", arrow: "Arrow", highlight: "Highlighter", text: "Text", blur: "Blur / Redact" };
    els.propLayerTitle.textContent = titleMap[a.type] || "Element";

    const b = getAnnotationBounds(a);
    els.propX.value = Math.round(b.x);
    els.propY.value = Math.round(b.y);
    els.propW.value = Math.round(b.w);
    els.propH.value = Math.round(b.h);

    const hasFill = a.type === "rect" || a.type === "ellipse";
    const hasOutline = a.type === "rect" || a.type === "ellipse" || a.type === "arrow" || a.type === "highlight";
    const hasRadius = a.type === "rect" || a.type === "blur";
    const isText = a.type === "text";

    els.propFillSection.classList.toggle("hidden", !hasFill);
    els.propOutlineSection.classList.toggle("hidden", !hasOutline);
    els.propRadiusSection.classList.toggle("hidden", !hasRadius);
    els.propTextSection.classList.toggle("hidden", !isText);

    if (hasFill) {
      els.propFillEnabled.checked = Boolean(a.fillEnabled);
      els.propFillColor.value = a.fillColor || "#ffffff";
    }
    if (hasOutline) {
      els.propColor.value = a.color || "#ef4444";
      els.propWidth.value = a.strokeWidth || 3;
    }
    if (a.type === "blur") {
      els.propRadiusHeading.textContent = "Blur";
      els.propRadius.value = a.pixelSize || 12;
    } else if (a.type === "rect") {
      els.propRadiusHeading.textContent = "Rounded corners";
      els.propRadius.value = a.borderRadius || 0;
    }
    if (isText) {
      els.propColor.value = a.color || "#ef4444";
      els.propOutlineSection.classList.remove("hidden");
      els.propFontSize.value = a.fontSize || 18;
      els.propTextContent.value = a.text || "";
    }
  }

  function updateSelectedFromProps() {
    const a = state.selectedIndex >= 0 ? state.annotations[state.selectedIndex] : null;
    if (!a) return;

    const nx = Number(els.propX.value) || 0;
    const ny = Number(els.propY.value) || 0;
    const nw = Math.max(4, Number(els.propW.value) || 10);
    const nh = Math.max(4, Number(els.propH.value) || 10);

    if (a.type === "rect" || a.type === "blur") {
      a.x = nx; a.y = ny; a.w = nw; a.h = nh;
    } else if (a.type === "ellipse") {
      a.cx = nx + nw / 2; a.cy = ny + nh / 2; a.rx = nw / 2; a.ry = nh / 2;
    } else if (a.type === "text") {
      a.x = nx + 4; a.y = ny + (a.fontSize || 18);
    }

    if (a.type === "rect" || a.type === "ellipse") {
      a.fillEnabled = els.propFillEnabled.checked;
      a.fillColor = els.propFillColor.value;
    }
    if (a.type === "rect" || a.type === "ellipse" || a.type === "arrow" || a.type === "highlight" || a.type === "text") {
      a.color = els.propColor.value;
      if (a.type !== "text") a.strokeWidth = Math.max(1, Number(els.propWidth.value) || 3);
    }
    if (a.type === "blur") {
      a.pixelSize = Math.max(2, Math.min(64, Number(els.propRadius.value) || 12));
    } else if (a.type === "rect") {
      a.borderRadius = Math.max(0, Number(els.propRadius.value) || 0);
    }
    if (a.type === "text") {
      a.fontSize = Math.max(8, Number(els.propFontSize.value) || 18);
      a.text = els.propTextContent.value || "Text";
    }

    redraw();
  }

  [els.propX, els.propY, els.propW, els.propH, els.propFillEnabled, els.propFillColor, els.propColor, els.propWidth, els.propRadius, els.propFontSize, els.propTextContent]
    .forEach((el) => {
      el.addEventListener("input", updateSelectedFromProps);
      el.addEventListener("change", updateSelectedFromProps);
    });

  els.propDeleteBtn.addEventListener("click", () => {
    if (state.selectedIndex < 0) return;
    pushUndo();
    state.annotations.splice(state.selectedIndex, 1);
    state.selectedIndex = -1;
    renderLayersSidebar();
    renderPropertiesSidebar();
    redraw();
  });

  /* =========================================================================
   *  Tool & Crop Controls
   * ======================================================================= */

  function setTool(tool, clearSelection = true) {
    state.tool = tool;
    if (clearSelection) state.selectedIndex = -1;
    document.querySelectorAll(".tool-btn[data-tool]").forEach((btn) => btn.classList.toggle("active", btn.dataset.tool === tool));
    if (tool !== "crop") hideCropOverlay();
    els.overlayCanvas.style.cursor = tool === "select" ? "default" : tool === "text" ? "text" : "crosshair";
    renderLayersSidebar();
    renderPropertiesSidebar();
    redraw();
  }

  function hideCropOverlay() {
    state.cropRect = null;
    els.cropOverlay.classList.add("hidden");
  }

  function updateCropOverlayUI() {
    if (!state.cropRect) return;
    const rect = els.mainCanvas.getBoundingClientRect();
    const scaleX = rect.width / els.mainCanvas.width;
    const scaleY = rect.height / els.mainCanvas.height;
    const { x, y, w, h } = state.cropRect;
    els.cropOverlay.classList.remove("hidden");
    els.cropBox.style.left = `${x * scaleX}px`;
    els.cropBox.style.top = `${y * scaleY}px`;
    els.cropBox.style.width = `${w * scaleX}px`;
    els.cropBox.style.height = `${h * scaleY}px`;
    els.cropDimensions.textContent = `${Math.round(w)} × ${Math.round(h)}`;
  }

  function applyCrop() {
    if (!state.cropRect || state.cropRect.w < 10 || state.cropRect.h < 10) {
      hideCropOverlay();
      return;
    }
    pushUndo(true);
    const cx = Math.round(state.cropRect.x), cy = Math.round(state.cropRect.y);
    const cw = Math.round(state.cropRect.w), ch = Math.round(state.cropRect.h);
    const cropped = document.createElement("canvas");
    cropped.width = cw; cropped.height = ch;
    cropped.getContext("2d").drawImage(state.baseCanvas, cx, cy, cw, ch, 0, 0, cw, ch);
    state.baseCanvas = cropped;
    state.extraTiles = [];
    syncCanvasSizes(cw, ch);
    state.annotations = state.annotations.map((a) => moveAnnotation(a, -cx, -cy));
    hideCropOverlay();
    setTool("select");
    applyZoom();
    redraw();
    showToast(`Cropped to ${cw} × ${ch}px`);
  }

  function moveAnnotation(a, dx, dy) {
    const copy = a.points ? { ...a, points: a.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) } : { ...a };
    if ("x" in copy) copy.x += dx;
    if ("y" in copy) copy.y += dy;
    if ("x1" in copy) { copy.x1 += dx; copy.x2 += dx; }
    if ("y1" in copy) { copy.y1 += dy; copy.y2 += dy; }
    if ("cx" in copy) { copy.cx += dx; copy.cy += dy; }
    return copy;
  }

  function openTextPrompt(imgX, imgY, clientX, clientY) {
    const input = document.createElement("textarea");
    input.placeholder = "Type text, Enter to place…";
    Object.assign(input.style, {
      position: "fixed", left: `${clientX}px`, top: `${clientY}px`, zIndex: "2000",
      minWidth: "180px", minHeight: "34px", padding: "6px 8px",
      font: `600 ${state.fontSize}px system-ui, sans-serif`, color: state.color,
      background: "rgba(255,255,255,0.96)", border: `2px solid ${state.color}`, borderRadius: "8px", outline: "none",
    });
    document.body.appendChild(input);
    input.focus();

    let committed = false;
    function commit() {
      if (committed) return;
      committed = true;
      const val = input.value.trim();
      input.remove();
      if (val) {
        pushUndo();
        state.annotations.push({ type: "text", x: imgX, y: imgY + state.fontSize, text: val, color: state.color, fontSize: state.fontSize });
        state.selectedIndex = state.annotations.length - 1;
        renderLayersSidebar();
        renderPropertiesSidebar();
        redraw();
      }
    }
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); commit(); }
      else if (ev.key === "Escape") { committed = true; input.remove(); }
    });
    input.addEventListener("blur", commit);
  }

  /* =========================================================================
   *  Export Builders (with willReadFrequently: true)
   * ======================================================================= */

  function buildExportCanvas() {
    const hasFrame = state.frameStyle !== "none" || state.dateStyle !== "none";
    const isBrowserFrame = state.frameStyle === "macos" || state.frameStyle === "windows";
    const topH = hasFrame && state.frameStyle !== "url-bottom" ? (isBrowserFrame ? 76 : 42) : 0;
    const bottomH = state.frameStyle === "url-bottom" ? 42 : 0;

    const out = document.createElement("canvas");
    out.width = els.mainCanvas.width;
    out.height = Math.min(MAX_CANVAS_HEIGHT, els.mainCanvas.height + topH + bottomH);
    const ctx = out.getContext("2d", { willReadFrequently: true });

    const urlText = state.metadata?.url || "";
    const dateText = formatCaptureDate();

    if (topH > 0) {
      ctx.fillStyle = state.frameStyle === "macos" ? "#f1f5f9" : "#f8fafc";
      ctx.fillRect(0, 0, out.width, topH);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(0, topH - 1, out.width, 1);

      if (isBrowserFrame) {
        if (state.frameStyle === "macos") {
          ["#ff5f56", "#ffbd2e", "#27c93f"].forEach((c, i) => {
            ctx.fillStyle = c;
            ctx.beginPath(); ctx.arc(20 + i * 18, 18, 5.5, 0, Math.PI * 2); ctx.fill();
          });
        } else {
          ctx.fillStyle = "#64748b"; ctx.font = "500 13px system-ui, sans-serif";
          ctx.fillText("—   □   ✕", out.width - 78, 22);
        }
        if (dateText) {
          ctx.fillStyle = "#64748b"; ctx.font = "400 12px system-ui, sans-serif";
          const dw = ctx.measureText(dateText).width;
          ctx.fillText(dateText, state.frameStyle === "macos" ? out.width - dw - 16 : 16, 22);
        }
        ctx.fillStyle = "#ffffff"; ctx.fillRect(14, 34, out.width - 28, 30);
        ctx.strokeStyle = "#cbd5e1"; ctx.strokeRect(14, 34, out.width - 28, 30);
        ctx.fillStyle = "#475569"; ctx.font = "400 13px system-ui, sans-serif";
        ctx.fillText(urlText, 24, 54, out.width - 48);
      } else {
        ctx.fillStyle = "#475569"; ctx.font = "400 13px system-ui, sans-serif";
        if (state.frameStyle === "url-top") ctx.fillText(urlText, 16, 26, out.width - 240);
        if (dateText) {
          const dw = ctx.measureText(dateText).width;
          ctx.fillText(dateText, out.width - dw - 16, 26);
        }
      }
    }

    ctx.drawImage(els.mainCanvas, 0, topH);

    if (bottomH > 0) {
      const by = topH + els.mainCanvas.height;
      ctx.fillStyle = "#f8fafc"; ctx.fillRect(0, by, out.width, bottomH);
      ctx.fillStyle = "#e2e8f0"; ctx.fillRect(0, by, out.width, 1);
      ctx.fillStyle = "#475569"; ctx.font = "400 13px system-ui, sans-serif";
      ctx.fillText(urlText, 16, by + 26, out.width - 240);
      if (dateText) {
        const dw = ctx.measureText(dateText).width;
        ctx.fillText(dateText, out.width - dw - 16, by + 26);
      }
    }

    return out;
  }

  function makeFilename(ext) {
    let host = "page";
    try { host = new URL(state.metadata.url).hostname.replace(/[^a-z0-9.-]/gi, "_"); } catch {}
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return `TotalPage_${host}_${ts}.${ext}`;
  }

  function triggerDownload(url, filename) {
    const dir = (state.settings.directory || "").trim().replace(/^\/+|\/+$/g, "").replace(/[^a-zA-Z0-9_\-\/]/g, "");
    const fullPath = dir ? `${dir}/${filename}` : filename;
    if (typeof chrome !== "undefined" && chrome.downloads && chrome.downloads.download) {
      chrome.downloads.download(
        {
          url,
          filename: fullPath,
          saveAs: Boolean(state.settings.saveAs),
        },
        () => {
          if (chrome.runtime.lastError) {
            const a = document.createElement("a");
            a.href = url; a.download = filename;
            document.body.appendChild(a); a.click(); a.remove();
          }
        }
      );
    } else {
      const a = document.createElement("a");
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
    }
  }

  async function copyToClipboard() {
    try {
      let canvas = buildExportCanvas();
      if (state.settings.fitGoogleDocs && canvas.width * canvas.height > MAX_CLIPBOARD_PIXELS) {
        const ratio = Math.sqrt(MAX_CLIPBOARD_PIXELS / (canvas.width * canvas.height));
        const scaled = document.createElement("canvas");
        scaled.width = Math.floor(canvas.width * ratio);
        scaled.height = Math.floor(canvas.height * ratio);
        scaled.getContext("2d").drawImage(canvas, 0, 0, scaled.width, scaled.height);
        canvas = scaled;
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      showToast("Copied to clipboard!");
    } catch (err) {
      showToast("Clipboard copy failed: " + err.message, 3200);
    }
  }

  function downloadPNG() {
    const canvas = buildExportCanvas();
    triggerDownload(canvas.toDataURL("image/png"), makeFilename("png"));
    showToast("Downloaded PNG");
  }

  function downloadJPG() {
    const canvas = buildExportCanvas();
    const out = document.createElement("canvas");
    out.width = canvas.width; out.height = canvas.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    triggerDownload(out.toDataURL("image/jpeg", state.jpgQuality), makeFilename("jpg"));
    showToast("Downloaded JPG");
  }

  async function downloadPDF() {
    try {
      showToast("Generating Smart PDF…");
      const primary = buildExportCanvas();
      const blob = await window.TotalPagePDF.generatePDF([primary, ...state.extraTiles], {
        pageSize: state.settings.pdfPageSize,
        quality: state.jpgQuality,
        smartPdf: state.settings.smartPdf,
      });
      const url = URL.createObjectURL(blob);
      triggerDownload(url, makeFilename("pdf"));
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("Downloaded Smart PDF");
    } catch (err) {
      showToast("PDF export failed: " + err.message, 3500);
    }
  }

  /* =========================================================================
   *  Files History View (with adapted .tp-checkbox)
   * ======================================================================= */

  async function renderFilesList() {
    const items = await window.TotalPageStorage.listCaptures();
    els.filesSelectAll.checked = false;
    updateFilesToolbar();

    if (items.length === 0) {
      els.filesList.innerHTML = `<div class="files-empty">No saved captures yet. Click the TotalPage icon on any page to capture it.</div>`;
      return;
    }

    els.filesList.innerHTML = items.map((item) => {
      const dateStr = item.capturedAt ? new Date(item.capturedAt).toLocaleString() : "";
      const dims = item.scrollWidth && item.scrollHeight ? `${item.scrollWidth}×${item.scrollHeight}` : "";
      const name = item.title || item.key;
      const k = escapeHtml(item.key);
      return `
        <div class="file-row" data-key="${k}">
          <label class="tp-checkbox">
            <input class="tp-checkbox__input file-check" type="checkbox" data-key="${k}">
            <span class="tp-checkbox__box">
              <svg class="tp-checkbox__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </span>
          </label>
          <div class="file-info">
            <button type="button" class="file-title-link" data-open="${k}">${escapeHtml(name)}</button>
            <div class="file-url">${escapeHtml(item.url || "")}</div>
          </div>
          <div class="file-meta">${escapeHtml(dims)} &nbsp; ${escapeHtml(dateStr)}</div>
        </div>
      `;
    }).join("");

    els.filesList.querySelectorAll(".file-title-link").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.location.search = `?key=${encodeURIComponent(btn.dataset.open)}`;
      });
    });

    els.filesList.querySelectorAll(".file-check").forEach((cb) => {
      cb.addEventListener("change", updateFilesToolbar);
    });
  }

  function getSelectedFileKeys() {
    return Array.from(els.filesList.querySelectorAll(".file-check:checked")).map((cb) => cb.dataset.key);
  }

  function updateFilesToolbar() {
    const keys = getSelectedFileKeys();
    els.filesSelectedCount.textContent = `(${keys.length} Selected)`;
    els.filesBulkDownload.disabled = keys.length === 0;
    els.filesBulkDelete.disabled = keys.length === 0;
  }

  els.filesSelectAll.addEventListener("change", () => {
    const checked = els.filesSelectAll.checked;
    els.filesList.querySelectorAll(".file-check").forEach((cb) => { cb.checked = checked; });
    updateFilesToolbar();
  });

  els.filesBulkDelete.addEventListener("click", async () => {
    const keys = getSelectedFileKeys();
    for (const k of keys) await window.TotalPageStorage.deleteCapture(k);
    showToast(`Deleted ${keys.length} capture(s)`);
    renderFilesList();
  });

  els.filesBulkDownload.addEventListener("click", () => {
    const keys = getSelectedFileKeys();
    if (keys.length > 0) window.location.search = `?key=${encodeURIComponent(keys[0])}`;
  });

  /* =========================================================================
   *  Settings View
   * ======================================================================= */

  async function loadSettings() {
    try {
      const stored = await chrome.storage.local.get({
        defaultFormat: "png",
        pdfPageSize: "a4",
        smartPdf: true,
        autoStamp: false,
        directory: "",
        saveAs: false,
        autoDownload: false,
        extraDelay: 0,
        fitGoogleDocs: true,
      });
      state.settings = stored;
      els.pdfPageSize.value = stored.pdfPageSize || "a4";
    } catch {}
  }

  async function saveSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    try { await chrome.storage.local.set(state.settings); } catch {}
  }

  function syncSettingsUI() {
    els.optFormatGroup.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("active", b.dataset.val === state.settings.defaultFormat);
    });
    els.optPaperSize.value = state.settings.pdfPageSize;
    els.optSmartPdf.checked = Boolean(state.settings.smartPdf);
    els.optAutoStamp.checked = Boolean(state.settings.autoStamp);
    els.optDirectory.value = state.settings.directory || "";
    els.optSaveAs.checked = Boolean(state.settings.saveAs);
    els.optAutoDownload.checked = Boolean(state.settings.autoDownload);
    els.optExtraDelay.value = String(state.settings.extraDelay || 0);
    els.optFitDocs.checked = Boolean(state.settings.fitGoogleDocs);
  }

  els.optFormatGroup.querySelectorAll("button").forEach((b) => {
    b.addEventListener("click", () => { saveSettings({ defaultFormat: b.dataset.val }); syncSettingsUI(); });
  });
  els.optPaperSize.addEventListener("change", () => { saveSettings({ pdfPageSize: els.optPaperSize.value }); els.pdfPageSize.value = els.optPaperSize.value; });
  els.optSmartPdf.addEventListener("change", () => saveSettings({ smartPdf: els.optSmartPdf.checked }));
  els.optAutoStamp.addEventListener("change", () => saveSettings({ autoStamp: els.optAutoStamp.checked }));
  els.optDirectory.addEventListener("change", () => saveSettings({ directory: els.optDirectory.value.trim() }));
  els.optSaveAs.addEventListener("change", () => saveSettings({ saveAs: els.optSaveAs.checked }));
  els.optAutoDownload.addEventListener("change", () => saveSettings({ autoDownload: els.optAutoDownload.checked }));
  els.optExtraDelay.addEventListener("change", () => saveSettings({ extraDelay: Math.max(0, Number(els.optExtraDelay.value) || 0) }));
  els.optFitDocs.addEventListener("change", () => saveSettings({ fitGoogleDocs: els.optFitDocs.checked }));

  /* =========================================================================
   *  Permissions Manager
   *
   *  Live GRANTED / NOT GRANTED status for every optional permission, with
   *  one-click chrome.permissions.request() / .remove() toggles. Local file
   *  access cannot be requested from a prompt — Chrome and Edge only allow
   *  turning that on from chrome://extensions, so we check it and link there.
   * ======================================================================= */

  function setPermBadge(badgeEl, granted) {
    if (!badgeEl) return;
    badgeEl.textContent = granted ? "GRANTED" : "NOT GRANTED";
    badgeEl.classList.toggle("granted", granted);
    badgeEl.classList.toggle("not-granted", !granted);
  }

  async function refreshFileAccessStatus() {
    let allowed = false;
    try {
      allowed = await new Promise((resolve) => {
        if (chrome.extension && chrome.extension.isAllowedFileSchemeAccess) {
          chrome.extension.isAllowedFileSchemeAccess((result) => resolve(Boolean(result)));
        } else {
          resolve(false);
        }
      });
    } catch {
      allowed = false;
    }
    setPermBadge(els.permFileBadge, allowed);
    els.permFileNote.classList.toggle("hidden", allowed);
    els.permFileBtn.textContent = allowed ? "Open Extension Settings" : "Enable in Extension Settings";
    return allowed;
  }

  async function refreshOptionalPermStatus() {
    try {
      const hostGranted = await chrome.permissions.contains({ origins: ["<all_urls>"] });
      setPermBadge(els.permHostBadge, hostGranted);
      els.permHostBtn.textContent = hostGranted ? "Revoke" : "Request";
      els.permHostBtn.classList.toggle("revoke", hostGranted);
    } catch {
      setPermBadge(els.permHostBadge, false);
    }

    try {
      const downloadsGranted = await chrome.permissions.contains({ permissions: ["downloads"] });
      setPermBadge(els.permDownloadsBadge, downloadsGranted);
      els.permDownloadsBtn.textContent = downloadsGranted ? "Revoke" : "Request";
      els.permDownloadsBtn.classList.toggle("revoke", downloadsGranted);
    } catch {
      setPermBadge(els.permDownloadsBadge, false);
    }

    // Clipboard writes use the standard Clipboard API via a user gesture and
    // need no chrome.permissions grant, but we still surface live status so
    // the person can see whether the browser is currently blocking it.
    try {
      let clipboardGranted = true;
      if (navigator.permissions && navigator.permissions.query) {
        try {
          const status = await navigator.permissions.query({ name: "clipboard-write" });
          clipboardGranted = status.state === "granted" || status.state === "prompt";
        } catch {
          clipboardGranted = true; // Unsupported query — assume available via user gesture.
        }
      }
      setPermBadge(els.permClipboardBadge, clipboardGranted);
      els.permClipboardBtn.textContent = clipboardGranted ? "Re-check" : "Request";
    } catch {
      setPermBadge(els.permClipboardBadge, false);
    }
  }

  async function refreshPermissionsUI() {
    await Promise.all([refreshFileAccessStatus(), refreshOptionalPermStatus()]);
  }

  els.permFileBtn.addEventListener("click", async () => {
    // Chrome and Edge do not let an extension request file:// access from a
    // prompt — it can only be toggled by the person on the extensions page.
    // We just get them there and re-check status when they come back.
    try {
      await chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
    } catch {
      showToast("Open chrome://extensions and enable \"Allow access to file URLs\".");
    }
  });

  // Re-check file-access status whenever the settings tab regains focus,
  // since the person may have just flipped it on from chrome://extensions.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.mode === "settings") {
      refreshFileAccessStatus();
    }
  });

  els.permHostBtn.addEventListener("click", async () => {
    try {
      const granted = await chrome.permissions.contains({ origins: ["<all_urls>"] });
      if (granted) {
        await chrome.permissions.remove({ origins: ["<all_urls>"] });
        showToast("All-sites access revoked");
      } else {
        const ok = await chrome.permissions.request({ origins: ["<all_urls>"] });
        showToast(ok ? "All-sites access granted" : "Permission request was denied");
      }
    } catch (e) {
      showToast("Could not update permission: " + (e.message || e));
    }
    refreshOptionalPermStatus();
  });

  els.permDownloadsBtn.addEventListener("click", async () => {
    try {
      const granted = await chrome.permissions.contains({ permissions: ["downloads"] });
      if (granted) {
        await chrome.permissions.remove({ permissions: ["downloads"] });
        showToast("Downloads permission revoked");
      } else {
        const ok = await chrome.permissions.request({ permissions: ["downloads"] });
        showToast(ok ? "Downloads permission granted" : "Permission request was denied");
      }
    } catch (e) {
      showToast("Could not update permission: " + (e.message || e));
    }
    refreshOptionalPermStatus();
  });

  els.permClipboardBtn.addEventListener("click", async () => {
    try {
      // Trigger a tiny clipboard write under this user gesture so the browser
      // resolves the permission state, then report it back.
      await navigator.clipboard.writeText("");
      showToast("Clipboard access is available");
    } catch {
      showToast("Clipboard access is blocked by the browser for this page");
    }
    refreshOptionalPermStatus();
  });

  /* =========================================================================
   *  Buy Me a Coffee (Settings → Support)
   *
   *  The BMC floating-widget <script> cannot run inside an extension page —
   *  Chrome/Edge's MV3 content-security-policy for extension_pages only
   *  allows scripts from 'self', so a remote host like cdnjs.buymeacoffee.com
   *  is blocked outright. Linking out to the hosted BMC page in a new tab is
   *  the reliable equivalent inside an extension.
   * ======================================================================= */

  els.bmcBtn.addEventListener("click", () => {
    chrome.tabs.create({ url: "https://www.buymeacoffee.com/DeluluTechCraft" });
  });

  /* =========================================================================
   *  Pointer & Toolbar Event Wiring
   * ======================================================================= */

  els.mainCanvas.addEventListener("click", () => {
    if (state.mode !== "view") return;
    state.zoom = state.zoom === "fit" ? 1 : "fit";
    applyZoom();
  });

  els.enterEditBtn.addEventListener("click", () => setMode("edit"));
  els.backBtn.addEventListener("click", () => setMode("view"));
  els.toggleLayersBtn.addEventListener("click", () => {
    const collapsed = els.layersSidebar.classList.toggle("collapsed");
    els.toggleLayersBtn.textContent = collapsed ? "▶" : "◀";
    els.toggleLayersBtn.title = collapsed ? "Expand Layers" : "Collapse Layers";
  });
  els.togglePropsBtn.addEventListener("click", () => {
    const collapsed = els.frameSidebar.classList.toggle("collapsed");
    els.togglePropsBtn.textContent = collapsed ? "◀" : "▶";
    els.togglePropsBtn.title = collapsed ? "Expand Panel" : "Collapse Panel";
  });
  els.navFilesBtn.addEventListener("click", () => setMode(state.mode === "files" ? "view" : "files"));
  els.navSettingsBtn.addEventListener("click", () => setMode(state.mode === "settings" ? "view" : "settings"));

  els.viewCopyBtn.addEventListener("click", copyToClipboard);
  els.viewPdfBtn.addEventListener("click", downloadPDF);
  els.viewDownloadBtn.addEventListener("click", () => {
    if (state.settings.defaultFormat === "jpg") downloadJPG(); else downloadPNG();
  });
  els.viewDeleteBtn.addEventListener("click", async () => {
    if (!state.storageKey) return;
    await window.TotalPageStorage.deleteCapture(state.storageKey);
    state.baseCanvas = null; state.storageKey = null;
    showToast("Capture deleted");
    setMode("files");
  });

  els.zoomOutBtn.addEventListener("click", () => {
    const cur = state.zoom === "fit" ? 1 : state.zoom;
    state.zoom = Math.max(0.25, +(cur - 0.15).toFixed(2));
    applyZoom();
  });
  els.zoomInBtn.addEventListener("click", () => {
    const cur = state.zoom === "fit" ? 0.75 : state.zoom;
    state.zoom = Math.min(2.0, +(cur + 0.15).toFixed(2));
    applyZoom();
  });

  document.querySelectorAll("#frameStyleOptions .option-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#frameStyleOptions .option-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.frameStyle = btn.dataset.frame;
      renderStampBanners();
    });
  });

  document.querySelectorAll("#dateStyleOptions .option-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#dateStyleOptions .option-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.dateStyle = btn.dataset.date;
      renderStampBanners();
    });
  });

  els.overlayCanvas.addEventListener("mousedown", (e) => {
    if (state.mode !== "edit" || e.button !== 0) return;
    const { x, y } = getCanvasCoords(e);
    if (state.tool === "text") { openTextPrompt(x, y, e.clientX, e.clientY); return; }
    if (state.tool === "select") {
      let hit = -1;
      for (let i = state.annotations.length - 1; i >= 0; i--) {
        const b = getAnnotationBounds(state.annotations[i]);
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { hit = i; break; }
      }
      state.selectedIndex = hit;
      if (hit >= 0) { pushUndo(); state.isDragging = true; state.dragLastX = x; state.dragLastY = y; }
      renderLayersSidebar();
      renderPropertiesSidebar();
      redraw();
      return;
    }
    state.isDrawing = true; state.startX = x; state.startY = y; state.currentPoints = [{ x, y }];
  });

  window.addEventListener("mousemove", (e) => {
    if (state.isDragging && state.selectedIndex >= 0) {
      const { x, y } = getCanvasCoords(e);
      state.annotations[state.selectedIndex] = moveAnnotation(state.annotations[state.selectedIndex], x - state.dragLastX, y - state.dragLastY);
      state.dragLastX = x; state.dragLastY = y;
      renderPropertiesSidebar();
      redraw();
      return;
    }
    if (!state.isDrawing) return;
    const { x, y } = getCanvasCoords(e);
    overlayCtx.clearRect(0, 0, els.overlayCanvas.width, els.overlayCanvas.height);

    switch (state.tool) {
      case "crop":
        state.cropRect = { x: Math.min(state.startX, x), y: Math.min(state.startY, y), w: Math.abs(x - state.startX), h: Math.abs(y - state.startY) };
        updateCropOverlayUI();
        break;
      case "arrow": drawArrow(overlayCtx, state.startX, state.startY, x, y, state.color, state.strokeWidth); break;
      case "rect": overlayCtx.strokeStyle = state.color; overlayCtx.lineWidth = state.strokeWidth; overlayCtx.strokeRect(state.startX, state.startY, x - state.startX, y - state.startY); break;
      case "ellipse":
        overlayCtx.strokeStyle = state.color; overlayCtx.lineWidth = state.strokeWidth;
        overlayCtx.beginPath(); overlayCtx.ellipse((state.startX + x) / 2, (state.startY + y) / 2, Math.max(1, Math.abs(x - state.startX) / 2), Math.max(1, Math.abs(y - state.startY) / 2), 0, 0, Math.PI * 2); overlayCtx.stroke();
        break;
      case "highlight": state.currentPoints.push({ x, y }); drawHighlight(overlayCtx, state.currentPoints, state.color, state.strokeWidth); break;
      case "blur":
        overlayCtx.save(); overlayCtx.strokeStyle = "#2563eb"; overlayCtx.lineWidth = 2; overlayCtx.setLineDash([6, 4]);
        overlayCtx.fillStyle = "rgba(37, 99, 235, 0.15)"; overlayCtx.fillRect(state.startX, state.startY, x - state.startX, y - state.startY);
        overlayCtx.strokeRect(state.startX, state.startY, x - state.startX, y - state.startY); overlayCtx.restore();
        break;
      default: break;
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (state.isDragging) { state.isDragging = false; return; }
    if (!state.isDrawing) return;
    state.isDrawing = false;
    const { x, y } = getCanvasCoords(e);
    overlayCtx.clearRect(0, 0, els.overlayCanvas.width, els.overlayCanvas.height);

    const dist = Math.hypot(x - state.startX, y - state.startY);
    if (state.tool === "crop") { if (dist < 8) hideCropOverlay(); return; }
    if (dist < 4 && state.tool !== "highlight") return;

    pushUndo();
    switch (state.tool) {
      case "arrow": state.annotations.push({ type: "arrow", x1: state.startX, y1: state.startY, x2: x, y2: y, color: state.color, strokeWidth: state.strokeWidth }); break;
      case "rect": state.annotations.push({ type: "rect", x: state.startX, y: state.startY, w: x - state.startX, h: y - state.startY, color: state.color, strokeWidth: state.strokeWidth, fillEnabled: false, fillColor: "#ffffff", borderRadius: 0 }); break;
      case "ellipse": state.annotations.push({ type: "ellipse", cx: (state.startX + x) / 2, cy: (state.startY + y) / 2, rx: Math.abs(x - state.startX) / 2, ry: Math.abs(y - state.startY) / 2, color: state.color, strokeWidth: state.strokeWidth, fillEnabled: false, fillColor: "#ffffff" }); break;
      case "highlight": state.annotations.push({ type: "highlight", points: state.currentPoints, color: state.color, strokeWidth: state.strokeWidth }); break;
      case "blur": state.annotations.push({ type: "blur", x: state.startX, y: state.startY, w: x - state.startX, h: y - state.startY, pixelSize: 12 }); break;
      default: break;
    }
    state.selectedIndex = state.annotations.length - 1;
    renderLayersSidebar();
    renderPropertiesSidebar();
    redraw();
  });

  document.querySelectorAll(".tool-btn[data-tool]").forEach((btn) => btn.addEventListener("click", () => setTool(btn.dataset.tool)));
  els.colorPicker.addEventListener("input", (e) => { state.color = e.target.value; });
  els.strokeWidth.addEventListener("change", (e) => { state.strokeWidth = Number(e.target.value); });
  els.fontSize.addEventListener("change", (e) => { state.fontSize = Math.max(10, Number(e.target.value) || 18); });
  els.undoBtn.addEventListener("click", undo);
  els.redoBtn.addEventListener("click", redo);
  els.cropApply.addEventListener("click", applyCrop);
  els.cropCancel.addEventListener("click", () => { hideCropOverlay(); setTool("select"); });

  els.exportBtn.addEventListener("click", (e) => { e.stopPropagation(); els.exportMenu.classList.toggle("hidden"); });
  document.addEventListener("click", (e) => { if (!els.exportMenu.contains(e.target) && e.target !== els.exportBtn) els.exportMenu.classList.add("hidden"); });
  els.exportCopy.addEventListener("click", () => { els.exportMenu.classList.add("hidden"); copyToClipboard(); });
  els.exportPng.addEventListener("click", () => { els.exportMenu.classList.add("hidden"); downloadPNG(); });
  els.exportJpg.addEventListener("click", () => { els.exportMenu.classList.add("hidden"); downloadJPG(); });
  els.exportPdf.addEventListener("click", () => { els.exportMenu.classList.add("hidden"); downloadPDF(); });
  els.jpgQuality.addEventListener("input", (e) => { state.jpgQuality = Number(e.target.value); els.jpgQualityVal.textContent = `${Math.round(state.jpgQuality * 100)}%`; });
  els.pdfPageSize.addEventListener("change", (e) => { state.settings.pdfPageSize = e.target.value; });

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT") return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "c") { e.preventDefault(); copyToClipboard(); return; }
    if (state.mode !== "edit") return;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && state.selectedIndex >= 0) {
      e.preventDefault(); pushUndo(); state.annotations.splice(state.selectedIndex, 1); state.selectedIndex = -1;
      renderLayersSidebar(); renderPropertiesSidebar(); redraw(); return;
    }
    if (e.key === "Escape") {
      state.selectedIndex = -1; hideCropOverlay(); els.exportMenu.classList.add("hidden");
      renderLayersSidebar(); renderPropertiesSidebar(); redraw(); return;
    }
    const shortcuts = { v: "select", c: "crop", a: "arrow", r: "rect", e: "ellipse", h: "highlight", t: "text", b: "blur" };
    if (shortcuts[e.key.toLowerCase()] && !mod) setTool(shortcuts[e.key.toLowerCase()]);
  });

  /* =========================================================================
   *  Init
   * ======================================================================= */

  document.addEventListener("DOMContentLoaded", async () => {
    await loadSettings();
    const params = new URLSearchParams(window.location.search);
    const key = params.get("key");
    const requestedMode = params.get("mode");

    if (requestedMode === "settings" || requestedMode === "files") {
      els.loading.classList.add("hidden");
      setMode(requestedMode);
      return;
    }

    try {
      if (!key) {
        els.loading.classList.add("hidden");
        setMode("files");
        return;
      }

      const capture = await window.TotalPageStorage.getCapture(key);
      if (!capture) throw new Error("Capture data not found or expired.");

      state.storageKey = key;
      state.metadata = capture.metadata;
      await stitchCapture(capture);

      if (capture.metadata.autoStamp || state.settings.autoStamp) {
        state.frameStyle = "url-top";
        state.dateStyle = "datetime";
        document.querySelectorAll("#frameStyleOptions .option-item").forEach((b) => b.classList.toggle("active", b.dataset.frame === "url-top"));
        document.querySelectorAll("#dateStyleOptions .option-item").forEach((b) => b.classList.toggle("active", b.dataset.date === "datetime"));
      }
      renderStampBanners();

      els.loading.classList.add("hidden");
      els.stageWrapper.classList.remove("hidden");
      setMode("view");
      redraw();

      if (state.settings.autoDownload) {
        if (state.settings.defaultFormat === "jpg") downloadJPG();
        else downloadPNG();
      }
    } catch (err) {
      els.loading.innerHTML = `<p style="color:#ef4444;font-weight:600;">${escapeHtml(err.message)}</p>`;
    }
  });
})();
