/**
 * TotalPage Content Script — scroller.js
 * (c) 2026 Delelu Tech Craft — MIT Licensed
 *
 * Injected by the background service worker to handle:
 *   • DOM measurement & scroll-target detection
 *   • Fixed/sticky element neutralization
 *   • Step-by-step scrolling during capture
 *
 * Communicates with background.js via chrome.runtime.onMessage.
 */
(() => {
  "use strict";

  // Guard against duplicate listener registration when re-injected on the same tab.
  if (window.__totalpageScrollerLoaded) {
    return;
  }
  window.__totalpageScrollerLoaded = true;

  // ── Persistent state across messages within one injection lifetime ──────────

  /** @type {"window"|"element"} */
  let detectedScrollTarget = "window";

  /** @type {HTMLElement|null} */
  let scrollableElement = null;

  /** @type {{top: number, left: number, width: number, height: number}|null} */
  let elementRect = null;

  /** @type {Array<{el: HTMLElement, originalVisibility: string, originalOpacity: string, placement: "top"|"bottom"}>} */
  let fixedStickyElements = [];

  /** Original scroll-behavior values so we can restore them. */
  let originalScrollBehaviorHTML = "";
  let originalScrollBehaviorBody = "";

  /** Original scroll position so we can restore it after capture. */
  let originalScrollPosition = 0;

  // ── Utility helpers ────────────────────────────────────────────────────────

  /**
   * Wait for one animation frame + a small settling timeout.
   * @param {number} [ms=80] extra settle time after rAF
   * @returns {Promise<void>}
   */
  function waitForSettle(ms = 80) {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, ms);
      });
    });
  }

  /**
   * Wait for lazy-loaded images currently inside the viewport (or the
   * scrollable element's visible area) to finish loading. Gives up after
   * `timeout` ms per image.
   * @param {number} [timeout=1500]
   * @returns {Promise<void>}
   */
  function waitForLazyImages(timeout = 1500) {
    const imgs = document.querySelectorAll('img[loading="lazy"]');
    if (imgs.length === 0) return Promise.resolve();

    const promises = [];

    for (const img of imgs) {
      // Only care about images that are (roughly) in the current viewport.
      const rect = img.getBoundingClientRect();
      const inView =
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth;

      if (!inView) continue;
      if (img.complete && img.naturalWidth > 0) continue;

      promises.push(
        new Promise((resolve) => {
          const timer = setTimeout(resolve, timeout);
          img.addEventListener(
            "load",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
          img.addEventListener(
            "error",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        })
      );
    }

    return Promise.all(promises).then(() => {});
  }

  /**
   * Read the page's effective background color so the editor can fill
   * non-scrolling margin areas cleanly.
   * @returns {string}
   */
  function getPageBackgroundColor() {
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const bg = getComputedStyle(el).backgroundColor;
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
        return bg;
      }
    }
    return "#ffffff";
  }

  // ── Scroll-target detection ────────────────────────────────────────────────

  /**
   * Detect whether the page scrolls via the document (window) or via an
   * inner scrollable container (SPA / dashboard / 100vh layout).
   *
   * Populates module-level variables: detectedScrollTarget, scrollableElement,
   * elementRect.
   *
   * @returns {{ scrollHeight: number, scrollWidth: number,
   *             viewportHeight: number, viewportWidth: number,
   *             devicePixelRatio: number, scrollTarget: string,
   *             elementRect: object|null }}
   */
  function detectScrollTarget() {
    const docEl = document.documentElement;
    const body = document.body;

    const docScrollHeight = Math.max(
      docEl.scrollHeight || 0,
      body ? body.scrollHeight || 0 : 0
    );
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;

    // ── Normal document-level scroll ────────────────────────────────────
    if (docScrollHeight > viewportH + 10) {
      detectedScrollTarget = "window";
      scrollableElement = null;
      elementRect = null;

      return {
        scrollHeight: docScrollHeight,
        scrollWidth: Math.max(
          docEl.scrollWidth || 0,
          body ? body.scrollWidth || 0 : 0
        ),
        viewportHeight: viewportH,
        viewportWidth: viewportW,
        devicePixelRatio: window.devicePixelRatio,
        scrollTarget: "window",
        elementRect: null,
        pageBackground: getPageBackgroundColor(),
      };
    }

    // ── SPA / dashboard: scan for the largest inner scrollable element ──
    let best = null;
    let bestScrollHeight = 0;

    const allElements = document.querySelectorAll("*");
    for (let i = 0; i < allElements.length; i++) {
      const el = allElements[i];

      // Skip tiny elements.
      if (el.clientWidth < 10 || el.clientHeight < 10) continue;

      const style = getComputedStyle(el);
      const oy = style.overflowY;
      if (oy !== "auto" && oy !== "scroll") continue;

      const meaningfulScroll = el.scrollHeight - el.clientHeight;
      if (meaningfulScroll <= 10) continue;

      if (el.scrollHeight > bestScrollHeight) {
        bestScrollHeight = el.scrollHeight;
        best = el;
      }
    }

    if (best) {
      detectedScrollTarget = "element";
      scrollableElement = best;

      const rect = best.getBoundingClientRect();
      elementRect = {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };

      return {
        scrollHeight: best.scrollHeight,
        scrollWidth: best.scrollWidth,
        viewportHeight: best.clientHeight,
        viewportWidth: best.clientWidth,
        devicePixelRatio: window.devicePixelRatio,
        scrollTarget: "element",
        elementRect,
        pageBackground: getPageBackgroundColor(),
      };
    }

    // Fallback: treat as window even if there's barely any scroll.
    detectedScrollTarget = "window";
    scrollableElement = null;
    elementRect = null;

    return {
      scrollHeight: docScrollHeight,
      scrollWidth: Math.max(
        docEl.scrollWidth || 0,
        body ? body.scrollWidth || 0 : 0
      ),
      viewportHeight: viewportH,
      viewportWidth: viewportW,
      devicePixelRatio: window.devicePixelRatio,
      scrollTarget: "window",
      elementRect: null,
      pageBackground: getPageBackgroundColor(),
    };
  }

  // ── Stationary element detection & management ─────────────────────────────

  /**
   * Read the current scroll position for the active scroll target.
   * @returns {number}
   */
  function getCurrentScrollTop() {
    if (detectedScrollTarget === "element" && scrollableElement) {
      return scrollableElement.scrollTop;
    }
    return (
      window.pageYOffset ||
      document.documentElement.scrollTop ||
      (document.body ? document.body.scrollTop : 0)
    );
  }

  /**
   * Set the scroll position for the active scroll target instantly.
   * @param {number} pos
   */
  function setCurrentScrollTop(pos) {
    if (detectedScrollTarget === "element" && scrollableElement) {
      scrollableElement.scrollTop = pos;
    } else {
      window.scrollTo({ top: pos, left: 0, behavior: "auto" });
    }
  }

  /**
   * Check whether an element is a transparent full-area wrapper container
   * whose children (headers/composers) should be classified individually.
   * @param {DOMRect} rect
   * @param {CSSStyleDeclaration} style
   * @param {number} refWidth
   * @param {number} refHeight
   * @returns {boolean}
   */
  function isTransparentFullWrapper(rect, style, refWidth, refHeight) {
    return (
      rect.height >= refHeight * 0.75 &&
      rect.width >= refWidth * 0.75 &&
      (!style.backgroundColor ||
        style.backgroundColor === "rgba(0, 0, 0, 0)" ||
        style.backgroundColor === "transparent") &&
      style.backgroundImage === "none"
    );
  }

  /**
   * Classify a stationary element as `"bottom"` or `"top"`.
   * @param {DOMRect} rect
   * @param {number} refTop
   * @param {number} refBottom
   * @param {number} refHeight
   * @returns {"top"|"bottom"}
   */
  function classifyPlacement(rect, refTop, refBottom, refHeight) {
    const isBottomPinned =
      rect.height < refHeight * 0.5 &&
      rect.top > refTop + refHeight * 0.45 &&
      rect.bottom >= refBottom - 150;
    return isBottomPinned ? "bottom" : "top";
  }

  /**
   * Walk the DOM (including open Shadow DOMs) and collect candidate elements
   * for stationary detection:
   *   • `position: fixed` or `position: sticky` elements
   *   • Non-scrolling sibling/overlay elements overlapping `scrollableElement`
   *   • Visible in-viewport elements to be verified by the scroll-probe
   *
   * @param {ParentNode} root
   * @param {Set<HTMLElement>} seen
   * @param {Array<{el: HTMLElement, rect: DOMRect, style: CSSStyleDeclaration, forceCollect: boolean}>} candidates
   * @param {{isElementMode: boolean, elRect: DOMRect|null, vpW: number, vpH: number, refWidth: number, refHeight: number}} ctx
   */
  function gatherCandidates(root, seen, candidates, ctx) {
    const scanRoot = root || document;
    const walker = document.createTreeWalker(
      scanRoot === document ? document.documentElement : scanRoot,
      NodeFilter.SHOW_ELEMENT,
      null
    );

    let node = walker.currentNode;
    if (scanRoot !== document && node === scanRoot) {
      node = walker.nextNode();
    }

    while (node) {
      if (node instanceof HTMLElement && !seen.has(node)) {
        const isRootOrAncestor =
          node === document.documentElement ||
          node === document.body ||
          (ctx.isElementMode &&
            (node === scrollableElement || node.contains(scrollableElement)));

        if (!isRootOrAncestor) {
          const rect = node.getBoundingClientRect();
          const inViewport =
            rect.width >= 10 &&
            rect.height >= 10 &&
            rect.bottom > 0 &&
            rect.top < ctx.vpH &&
            rect.right > 0 &&
            rect.left < ctx.vpW;

          if (inViewport) {
            try {
              const style = getComputedStyle(node);
              const pos = style.position;
              const isFixedOrSticky = pos === "fixed" || pos === "sticky";
              const isNonScrollingOverlay =
                ctx.isElementMode &&
                !scrollableElement.contains(node) &&
                rect.left < ctx.elRect.right &&
                rect.right > ctx.elRect.left &&
                rect.top < ctx.elRect.bottom &&
                rect.bottom > ctx.elRect.top;

              if (!isTransparentFullWrapper(rect, style, ctx.refWidth, ctx.refHeight)) {
                candidates.push({
                  el: node,
                  rect,
                  style,
                  forceCollect: isFixedOrSticky || isNonScrollingOverlay,
                });
              }
            } catch (_) {
              // getComputedStyle can throw on detached / special nodes.
            }
          }
        }

        if (node.shadowRoot) {
          try {
            gatherCandidates(node.shadowRoot, seen, candidates, ctx);
          } catch (_) {
            // Best-effort — some shadow roots may reject traversal.
          }
        }
      }
      node = walker.nextNode();
    }
  }

  /**
   * Collect all stationary elements using both CSS/DOM structure AND a live
   * probe-scroll that measures which elements actually fail to move when the
   * scroll target scrolls.
   */
  async function collectStationaryElements() {
    const isElementMode =
      detectedScrollTarget === "element" && Boolean(scrollableElement);
    const elRect = isElementMode
      ? scrollableElement.getBoundingClientRect()
      : null;
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;
    const refTop = elRect ? elRect.top : 0;
    const refBottom = elRect ? elRect.bottom : vpH;
    const refWidth = elRect ? elRect.width : vpW;
    const refHeight = refBottom - refTop;

    const ctx = { isElementMode, elRect, vpW, vpH, refWidth, refHeight };
    const candidates = [];
    gatherCandidates(document, new Set(), candidates, ctx);

    // Probe-scroll to empirically detect any stationary element regardless of
    // how it is positioned (sticky, fixed, absolute, flex sibling, JS-pinned).
    const maxScroll = isElementMode
      ? Math.max(0, scrollableElement.scrollHeight - scrollableElement.clientHeight)
      : Math.max(0, document.documentElement.scrollHeight - vpH);

    const startScroll = getCurrentScrollTop();
    let probeSuccess = false;
    let actualDelta = 0;

    if (maxScroll >= 30) {
      const probeTarget =
        startScroll + 150 <= maxScroll
          ? startScroll + 150
          : Math.max(0, startScroll - 150);

      if (Math.abs(probeTarget - startScroll) >= 20) {
        setCurrentScrollTop(probeTarget);
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));
        actualDelta = getCurrentScrollTop() - startScroll;
        probeSuccess = Math.abs(actualDelta) >= 20;
      }
    }

    const stationarySet = new Set();

    for (const c of candidates) {
      let isStationary = c.forceCollect;

      if (!isStationary && probeSuccess) {
        const newRect = c.el.getBoundingClientRect();
        const moved = Math.abs(newRect.top - c.rect.top);
        // If the scroll target moved by `actualDelta` but this element moved
        // less than 25% of that delta, it is stationary in the viewport.
        if (moved < Math.abs(actualDelta) * 0.25) {
          // Only collect elements that overlap the scrollable area (or in
          // window mode, anywhere in the viewport).
          const overlapsTarget =
            !isElementMode ||
            (c.rect.left < elRect.right &&
              c.rect.right > elRect.left &&
              c.rect.top < elRect.bottom &&
              c.rect.bottom > elRect.top);
          if (overlapsTarget) {
            isStationary = true;
          }
        }
      }

      if (isStationary) {
        stationarySet.add(c.el);
      }
    }

    // Restore original scroll position immediately after probing.
    if (probeSuccess) {
      setCurrentScrollTop(startScroll);
      await new Promise((r) => requestAnimationFrame(r));
    }

    // Deduplicate: if an ancestor is already in `stationarySet`, skip its
    // descendants so we only toggle the outermost stationary container.
    for (const c of candidates) {
      if (!stationarySet.has(c.el)) continue;

      let hasStationaryAncestor = false;
      let parent = c.el.parentElement;
      while (parent) {
        if (stationarySet.has(parent)) {
          hasStationaryAncestor = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (hasStationaryAncestor) continue;

      fixedStickyElements.push({
        el: c.el,
        originalVisibility: c.el.style.getPropertyValue("visibility"),
        originalOpacity: c.el.style.getPropertyValue("opacity"),
        placement: classifyPlacement(c.rect, refTop, refBottom, refHeight),
      });
    }
  }

  /**
   * Hide a collected element using both `opacity: 0 !important` (cannot be
   * overridden by child `visibility: visible`) and `visibility: hidden !important`.
   * @param {{el: HTMLElement}} entry
   */
  function hideElement(entry) {
    try {
      entry.el.style.setProperty("visibility", "hidden", "important");
      entry.el.style.setProperty("opacity", "0", "important");
    } catch (_) {
      // Element may have been removed from the DOM.
    }
  }

  /**
   * Restore a single collected element to its original visibility & opacity.
   * @param {{el: HTMLElement, originalVisibility: string, originalOpacity: string}} entry
   */
  function restoreElementVisibility(entry) {
    try {
      if (entry.originalVisibility) {
        entry.el.style.setProperty("visibility", entry.originalVisibility);
      } else {
        entry.el.style.removeProperty("visibility");
      }
      if (entry.originalOpacity) {
        entry.el.style.setProperty("opacity", entry.originalOpacity);
      } else {
        entry.el.style.removeProperty("opacity");
      }
    } catch (_) {
      // Element may have been removed from the DOM.
    }
  }

  /**
   * Show or hide collected stationary elements for the current frame.
   * Top/side elements are shown only on frame 0; bottom-pinned elements are
   * shown only on the last frame (or all elements if single-frame).
   *
   * @param {number} frame
   * @param {number} totalFrames
   */
  function updateStationaryVisibility(frame, totalFrames) {
    if (totalFrames <= 1) {
      showFixedSticky();
      return;
    }

    const isFirst = frame === 0;
    const isLast = frame === totalFrames - 1;

    for (const entry of fixedStickyElements) {
      const shouldShow = entry.placement === "bottom" ? isLast : isFirst;
      if (shouldShow) {
        restoreElementVisibility(entry);
      } else {
        hideElement(entry);
      }
    }
  }

  /**
   * Restore all collected fixed/sticky elements to their original visibility.
   */
  function showFixedSticky() {
    for (const entry of fixedStickyElements) {
      restoreElementVisibility(entry);
    }
  }

  // ── Message handlers ───────────────────────────────────────────────────────

  /**
   * handler: getPageInfo
   * Returns page measurement data with smart scroll-target detection.
   */
  function handleGetPageInfo() {
    return detectScrollTarget();
  }

  /**
   * handler: prepareCapture
   * Freeze scroll-behavior to "auto" and collect stationary elements.
   */
  async function handlePrepareCapture() {
    const html = document.documentElement;
    const body = document.body;

    try {
      // Store originals.
      originalScrollBehaviorHTML = html.style.getPropertyValue("scroll-behavior");
      originalScrollBehaviorBody = body
        ? body.style.getPropertyValue("scroll-behavior")
        : "";

      // Remember current scroll position.
      originalScrollPosition = getCurrentScrollTop();

      // Force instant scrolling.
      html.style.setProperty("scroll-behavior", "auto", "important");
      if (body) {
        body.style.setProperty("scroll-behavior", "auto", "important");
      }

      // Hide scrollbars AND freeze CSS animations/transitions so nothing
      // shifts, fades, or re-paints mid-scroll between captured frames.
      // Injected/removed as a single <style> tag for a clean, guaranteed
      // restore regardless of how many elements it affects.
      if (!document.getElementById("totalpage-hide-scrollbar")) {
        const style = document.createElement("style");
        style.id = "totalpage-hide-scrollbar";
        style.textContent = `
          html, body, * {
            scrollbar-width: none !important;
            animation: none !important;
            transition: none !important;
            scroll-behavior: auto !important;
          }
          html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }
        `;
        (document.head || html).appendChild(style);
      }

      // Collect stationary elements (CSS fixed/sticky, non-scrolling overlays,
      // plus empirical scroll-probe detection).
      fixedStickyElements = [];
      await collectStationaryElements();

      return { ready: true };
    } catch (err) {
      // Best-effort cleanup of anything that was already applied, so a
      // failed prepare step never leaves the page half-modified.
      handleRestoreCapture();
      return { error: err && err.message ? err.message : "prepareCapture failed" };
    }
  }

  /**
   * handler: scrollTo
   * Scroll to `position` and conditionally hide/show fixed/sticky/overlapping
   * elements based on the frame number and total frame count.
   *
   * @param {number} position    - desired scrollTop value
   * @param {number} frame       - 0-based frame index
   * @param {number} totalFrames - total frames in this capture
   * @returns {Promise<{scrolled: boolean, actualPosition: number}>}
   */
  async function handleScrollTo(position, frame, totalFrames = 1) {
    // ── Stationary element visibility ────────────────────────────────
    updateStationaryVisibility(frame, totalFrames);

    // ── Perform the scroll ──────────────────────────────────────────
    if (detectedScrollTarget === "element" && scrollableElement) {
      scrollableElement.scrollTop = position;
    } else {
      window.scrollTo({ top: position, left: 0, behavior: "auto" });
    }

    // Let the browser settle (rAF + small timeout).
    await waitForSettle(45);

    // Wait for any lazy images now in the viewport to finish loading.
    await waitForLazyImages(1200);

    // Extra settle after images to allow layout reflow.
    await waitForSettle(25);

    // ── Read actual position ────────────────────────────────────────
    let actualPosition;
    if (detectedScrollTarget === "element" && scrollableElement) {
      actualPosition = scrollableElement.scrollTop;
    } else {
      actualPosition =
        window.pageYOffset ||
        document.documentElement.scrollTop ||
        (document.body ? document.body.scrollTop : 0);
    }

    return { scrolled: true, actualPosition };
  }

  /**
   * handler: restoreCapture
   * Undo everything we changed: visibility, scroll-behavior, scroll position.
   */
  function handleRestoreCapture() {
    const html = document.documentElement;
    const body = document.body;

    try {
      // Remove temporary scrollbar-hiding style.
      const hideStyle = document.getElementById("totalpage-hide-scrollbar");
      if (hideStyle) hideStyle.remove();

      // Restore fixed/sticky visibility.
      showFixedSticky();
      fixedStickyElements = [];

      // Restore scroll-behavior.
      if (originalScrollBehaviorHTML) {
        html.style.setProperty("scroll-behavior", originalScrollBehaviorHTML);
      } else {
        html.style.removeProperty("scroll-behavior");
      }

      if (body) {
        if (originalScrollBehaviorBody) {
          body.style.setProperty(
            "scroll-behavior",
            originalScrollBehaviorBody
          );
        } else {
          body.style.removeProperty("scroll-behavior");
        }
      }

      // Scroll back to original position.
      if (detectedScrollTarget === "element" && scrollableElement) {
        scrollableElement.scrollTop = originalScrollPosition;
      } else {
        window.scrollTo({ top: originalScrollPosition, left: 0, behavior: "auto" });
      }
    } catch (_) {
      // Best-effort restoration.
    }

    return { restored: true };
  }

  // ── Message router ─────────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || !message.action) return false;

    const { action } = message;

    // Synchronous handlers.
    if (action === "getPageInfo") {
      try {
        sendResponse(handleGetPageInfo());
      } catch (err) {
        sendResponse({ error: err.message || "getPageInfo failed" });
      }
      return false; // synchronous — no need to keep channel open
    }

    if (action === "prepareCapture") {
      (async () => {
        try {
          const result = await handlePrepareCapture();
          sendResponse(result);
        } catch (err) {
          sendResponse({ error: err.message || "prepareCapture failed" });
        }
      })();
      return true;
    }

    // Async handlers — return true to keep the message channel open.
    if (action === "scrollTo") {
      (async () => {
        try {
          const result = await handleScrollTo(
            message.position ?? 0,
            message.frame ?? 0,
            message.totalFrames ?? 1
          );
          sendResponse(result);
        } catch (err) {
          sendResponse({ error: err.message || "scrollTo failed" });
        }
      })();
      return true; // keep channel open for async sendResponse
    }

    if (action === "restoreCapture") {
      try {
        sendResponse(handleRestoreCapture());
      } catch (err) {
        sendResponse({ error: err.message || "restoreCapture failed" });
      }
      return false;
    }

    // Unknown action — do not respond.
    return false;
  });
})();
