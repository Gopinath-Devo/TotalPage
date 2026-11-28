/**
 * TotalPage — Smart Multi-Page PDF Generator (smart-pdf.js)
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 *
 * 100% original, zero-dependency PDF 1.4 generator & whitespace-row page slicer.
 * Scans horizontal pixel rows near each A4/Letter page boundary to find rows
 * with minimal color variance (blank margins between paragraphs/sections),
 * ensuring text lines and images are never sliced in half.
 */

(function (ns) {
  "use strict";

  const PAGE_SIZES = {
    "letter": { widthPt: 612, heightPt: 792 },
    "letter-landscape": { widthPt: 792, heightPt: 612 },
    "legal": { widthPt: 612, heightPt: 1008 },
    "legal-landscape": { widthPt: 1008, heightPt: 612 },
    "a4": { widthPt: 595.28, heightPt: 841.89 },
    "a4-landscape": { widthPt: 841.89, heightPt: 595.28 },
  };

  /**
   * Compute color variance across a single horizontal row of ImageData.
   * Returns 0 for a perfectly uniform row (e.g. solid white/gray margin).
   *
   * @param {Uint8ClampedArray} data - RGBA pixel data for 1 row.
   * @param {number} width - Row width in pixels.
   * @returns {number} Mean squared deviation from the row's average RGB.
   */
  function computeRowVariance(data, width) {
    if (width <= 0) return 0;

    // Sample every pixel (or stride by 2 on very wide HiDPI canvases for speed)
    const stride = width > 2400 ? 2 : 1;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;

    for (let x = 0; x < width; x += stride) {
      const idx = x * 4;
      sumR += data[idx];
      sumG += data[idx + 1];
      sumB += data[idx + 2];
      count++;
    }

    const meanR = sumR / count;
    const meanG = sumG / count;
    const meanB = sumB / count;

    let variance = 0;
    for (let x = 0; x < width; x += stride) {
      const idx = x * 4;
      const dr = data[idx] - meanR;
      const dg = data[idx + 1] - meanG;
      const db = data[idx + 2] - meanB;
      variance += dr * dr + dg * dg + db * db;
    }

    return variance / count;
  }

  /**
   * Find optimal horizontal cut Y-coordinates on a canvas so pages break on
   * blank/low-variance rows near each nominal page boundary.
   *
   * For each nominal boundary (`targetY`), this scans upward within a
   * generous lookback window (up to ~22% of the page height above
   * `targetY`), finds every contiguous run of near-uniform background rows
   * (a genuine paragraph gap or section margin — not just a 1px gap inside a
   * line of text), and cuts through the center of the thickest such band.
   * If no qualifying band of whitespace exists in the window, it falls back
   * to the single lowest-variance row (biased toward the nominal cut) so a
   * page is never forced to exceed `maxPageHeightPx`.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {number} maxPageHeightPx - Nominal maximum height of one page in canvas pixels.
   * @param {number} [scanWindowPx=60] - How many pixels above the nominal cut to scan.
   * @returns {number[]} Ordered array of cut Y-coordinates (starts at 0, ends at canvas.height).
   */
  function findOptimalCuts(canvas, maxPageHeightPx, scanWindowPx = 60, smart = true) {
    const totalHeight = canvas.height;
    const width = canvas.width;

    if (totalHeight <= maxPageHeightPx) {
      return [0, totalHeight];
    }

    if (!smart) {
      const simpleCuts = [0];
      for (let y = maxPageHeightPx; y < totalHeight; y += maxPageHeightPx) {
        simpleCuts.push(y);
      }
      simpleCuts.push(totalHeight);
      return simpleCuts;
    }

    // Use a dedicated readback canvas with willReadFrequently: true so we never
    // trigger Canvas2D readback warnings on caller canvases.
    const bandCanvas = document.createElement("canvas");
    bandCanvas.width = width;
    bandCanvas.height = Math.max(1, scanWindowPx + 2);
    const bandCtx = bandCanvas.getContext("2d", { willReadFrequently: true });

    const cuts = [0];
    let currentY = 0;

    while (currentY + maxPageHeightPx < totalHeight) {
      const nominalCut = Math.round(currentY + maxPageHeightPx);
      // Scan ONLY at or above nominalCut so page height never exceeds maxPageHeightPx.
      // The lookback window is generous — up to ~22% of one page's height.
      const scanStart = Math.max(currentY + Math.floor(maxPageHeightPx * 0.5), nominalCut - scanWindowPx);
      const scanEnd = Math.min(totalHeight - 1, nominalCut);
      const bandHeight = scanEnd - scanStart + 1;

      let bestY = nominalCut;

      if (bandHeight > 0) {
        bandCtx.clearRect(0, 0, width, bandHeight);
        bandCtx.drawImage(canvas, 0, scanStart, width, bandHeight, 0, 0, width, bandHeight);
        const bandData = bandCtx.getImageData(0, 0, width, bandHeight).data;
        const rowStride = width * 4;

        const rowVariances = new Array(bandHeight);
        let minVariance = Infinity;
        for (let offset = 0; offset < bandHeight; offset++) {
          const rowSlice = bandData.subarray(offset * rowStride, (offset + 1) * rowStride);
          const v = computeRowVariance(rowSlice, width);
          rowVariances[offset] = v;
          if (v < minVariance) minVariance = v;
        }

        // A row counts as "uniform background" if its variance sits close to
        // the quietest row found in the window — this adapts to the page's
        // own contrast instead of a fixed magic number.
        const uniformThreshold = Math.max(4, minVariance * 2.5 + 2);

        // Walk the window and collect every contiguous run of uniform rows.
        let bestRunLength = 0;
        let bestRunCenter = -1;
        let runStart = -1;
        for (let offset = 0; offset <= bandHeight; offset++) {
          const isUniform = offset < bandHeight && rowVariances[offset] <= uniformThreshold;
          if (isUniform && runStart === -1) {
            runStart = offset;
          } else if (!isUniform && runStart !== -1) {
            const runEnd = offset - 1;
            const runLength = runEnd - runStart + 1;
            if (runLength > bestRunLength) {
              bestRunLength = runLength;
              bestRunCenter = runStart + Math.floor(runLength / 2);
            }
            runStart = -1;
          }
        }

        if (bestRunLength >= 2 && bestRunCenter !== -1) {
          // Found a genuine whitespace band — slice through its center.
          bestY = scanStart + bestRunCenter;
        } else {
          // No qualifying band: fall back to the single lowest-variance row,
          // biased toward the nominal cut so we don't wander unnecessarily.
          let lowestScore = Infinity;
          for (let offset = 0; offset < bandHeight; offset++) {
            const distPenalty = Math.abs(scanStart + offset - nominalCut) * 0.01;
            const score = rowVariances[offset] + distPenalty;
            if (score < lowestScore) {
              lowestScore = score;
              bestY = scanStart + offset;
            }
          }
        }
      }

      if (bestY <= currentY) {
        bestY = nominalCut;
      }

      cuts.push(bestY);
      currentY = bestY;
    }

    if (cuts[cuts.length - 1] < totalHeight) {
      cuts.push(totalHeight);
    }

    return cuts;
  }

  /**
   * Render a vertical slice [yStart, yEnd) of a canvas into JPEG bytes.
   *
   * @param {HTMLCanvasElement} sourceCanvas
   * @param {number} yStart
   * @param {number} yEnd
   * @param {number} quality
   * @returns {Promise<{jpegBytes: Uint8Array, width: number, height: number}>}
   */
  async function canvasSliceToJPEGBytes(sourceCanvas, yStart, yEnd, quality) {
    const sliceWidth = sourceCanvas.width;
    const sliceHeight = Math.max(1, yEnd - yStart);

    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = sliceWidth;
    sliceCanvas.height = sliceHeight;

    const ctx = sliceCanvas.getContext("2d");
    // White background so transparent areas don't turn black in JPEG
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, sliceWidth, sliceHeight);
    ctx.drawImage(sourceCanvas, 0, yStart, sliceWidth, sliceHeight, 0, 0, sliceWidth, sliceHeight);

    const blob = await new Promise((resolve, reject) => {
      sliceCanvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to encode PDF page slice as JPEG."))),
        "image/jpeg",
        quality
      );
    });

    const buffer = await blob.arrayBuffer();
    return {
      jpegBytes: new Uint8Array(buffer),
      width: sliceWidth,
      height: sliceHeight,
    };
  }

  /**
   * Build a valid PDF 1.4 binary from an array of JPEG page slices.
   *
   * @param {Array<{jpegBytes: Uint8Array, width: number, height: number}>} pages
   * @param {{widthPt: number, heightPt: number}} pageDims
   * @param {number} marginPt
   * @returns {Uint8Array}
   */
  function buildPDFBytes(pages, pageDims, marginPt) {
    const encoder = new TextEncoder();
    const chunks = [];
    let byteLength = 0;

    function pushBytes(u8) {
      chunks.push(u8);
      byteLength += u8.length;
    }

    function pushStr(str) {
      pushBytes(encoder.encode(str));
    }

    // PDF Header + binary comment marker
    pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // For each page i (0..N-1):
    //   3 + i*3 + 0: Page object
    //   3 + i*3 + 1: Content stream
    //   3 + i*3 + 2: Image XObject
    const offsets = [0]; // index 0 unused (free object 0)
    const pageObjIds = pages.map((_, i) => 3 + i * 3);

    // Object 1: Catalog
    offsets[1] = byteLength;
    pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // Object 2: Pages
    offsets[2] = byteLength;
    pushStr(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`
    );

    const contentWidthPt = pageDims.widthPt - marginPt * 2;
    const contentHeightPt = pageDims.heightPt - marginPt * 2;

    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const pageId = 3 + i * 3;
      const contentId = pageId + 1;
      const imageId = pageId + 2;

      // Scale image to fit contentWidthPt while guaranteeing it never exceeds contentHeightPt
      let scale = contentWidthPt / page.width;
      if (page.height * scale > contentHeightPt) {
        scale = contentHeightPt / page.height;
      }
      const drawW = page.width * scale;
      const drawH = page.height * scale;
      const drawX = marginPt + (contentWidthPt - drawW) / 2;
      const drawY = pageDims.heightPt - marginPt - drawH;

      // Page object
      offsets[pageId] = byteLength;
      pushStr(
        `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R ` +
        `/MediaBox [0 0 ${pageDims.widthPt.toFixed(2)} ${pageDims.heightPt.toFixed(2)}] ` +
        `/Resources << /XObject << /Img${i} ${imageId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>\nendobj\n`
      );

      // Content stream
      const streamCmd = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Img${i} Do\nQ\n`;
      const streamBytes = encoder.encode(streamCmd);
      offsets[contentId] = byteLength;
      pushStr(`${contentId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n`);
      pushBytes(streamBytes);
      pushStr("\nendstream\nendobj\n");

      // Image XObject
      offsets[imageId] = byteLength;
      pushStr(
        `${imageId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image ` +
        `/Width ${page.width} /Height ${page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 ` +
        `/Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
      );
      pushBytes(page.jpegBytes);
      pushStr("\nendstream\nendobj\n");
    }

    // Cross-reference table
    const xrefOffset = byteLength;
    const totalObjects = offsets.length;
    pushStr(`xref\n0 ${totalObjects}\n`);
    pushStr("0000000000 65535 f \n");
    for (let id = 1; id < totalObjects; id++) {
      const offStr = String(offsets[id]).padStart(10, "0");
      pushStr(`${offStr} 00000 n \n`);
    }

    // Trailer
    pushStr(
      `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\n` +
      `startxref\n${xrefOffset}\n%%EOF\n`
    );

    // Combine into a single Uint8Array
    const output = new Uint8Array(byteLength);
    let pos = 0;
    for (const c of chunks) {
      output.set(c, pos);
      pos += c.length;
    }
    return output;
  }

  /**
   * Generate a multi-page PDF Blob from one or more canvases.
   *
   * @param {HTMLCanvasElement|HTMLCanvasElement[]} canvasOrTiles
   * @param {Object} [options]
   * @param {"a4"|"letter"} [options.pageSize="a4"]
   * @param {number} [options.quality=0.92]
   * @param {number} [options.margin=20] - Margin in PDF points.
   * @returns {Promise<Blob>}
   */
  async function generatePDF(canvasOrTiles, options = {}) {
    const pageSizeKey = (options.pageSize || "a4").toLowerCase();
    const quality = typeof options.quality === "number" ? options.quality : 0.92;
    const marginPt = pageSizeKey === "full" ? 0 : (typeof options.margin === "number" ? options.margin : 20);

    const canvases = Array.isArray(canvasOrTiles) ? canvasOrTiles : [canvasOrTiles];
    if (canvases.length === 0 || canvases[0].width === 0) {
      throw new Error("Cannot generate PDF from an empty canvas.");
    }

    if (pageSizeKey === "full") {
      // Full-image mode: each canvas tile becomes one full-bleed page sized to its exact dimensions (at 72pt/96px = 0.75)
      const pages = [];
      for (const canvas of canvases) {
        const slice = await canvasSliceToJPEGBytes(canvas, 0, canvas.height, quality);
        pages.push(slice);
      }
      const totalH = canvases.reduce((sum, c) => sum + c.height, 0);
      const fullDims = {
        widthPt: canvases[0].width * 0.75,
        heightPt: Math.min(14400, totalH * 0.75), // PDF 1.4 max MediaBox 14400pt
      };
      const pdfBytes = buildPDFBytes(pages, fullDims, 0);
      return new Blob([pdfBytes], { type: "application/pdf" });
    }

    const pageDims = PAGE_SIZES[pageSizeKey] || PAGE_SIZES.a4;
    const contentWidthPt = pageDims.widthPt - marginPt * 2;
    const contentHeightPt = pageDims.heightPt - marginPt * 2;

    const smart = options.smartPdf !== false;
    const pages = [];
    for (const canvas of canvases) {
      // Calculate how many canvas pixels fit vertically in one PDF page
      const pxPerPt = canvas.width / contentWidthPt;
      const maxPageHeightPx = Math.max(100, Math.floor(contentHeightPt * pxPerPt));
      // Generous lookback window: scan up to 22% of the page height above
      // each nominal cut for a genuine whitespace band to slice through.
      const scanWindowPx = Math.floor(maxPageHeightPx * 0.22);

      const cuts = findOptimalCuts(canvas, maxPageHeightPx, scanWindowPx, smart);
      for (let i = 0; i < cuts.length - 1; i++) {
        const yStart = cuts[i];
        const yEnd = cuts[i + 1];
        if (yEnd <= yStart) continue;
        const slice = await canvasSliceToJPEGBytes(canvas, yStart, yEnd, quality);
        pages.push(slice);
      }
    }

    const pdfBytes = buildPDFBytes(pages, pageDims, marginPt);
    return new Blob([pdfBytes], { type: "application/pdf" });
  }

  ns.TotalPagePDF = {
    generatePDF,
    findOptimalCuts,
    computeRowVariance,
  };
})(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : this);
