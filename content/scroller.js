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

  // ── Persistent state across messages within one injection lifetime ──────────

  /** @type {"window"|"element"} */
  let detectedScrollTarget = "window";

  /** @type {HTMLElement|null} */
  let scrollableElement = null;

  /** @type {{top: number, left: number, width: number, height: number}|null} */
  let elementRect = null;

  /** @type {Array<{el: HTMLElement, originalVisibility: string}>} */
  let fixedStickyElements = [];

  /**
   * Viewport-relative bounding rects measured on the previous frame, keyed
   * by element, for the geometric "pinned" detector (see
   * detectAndTrackPinnedByGeometry). Reset at the start of each capture.
   * @type {Map<HTMLElement, {top:number, left:number, width:number, height:number}>}
   */
  let lastFrameRects = new Map();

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
      };
    }

    // ── SPA / dashboard: scan for the largest inner scrollable element ──
    //
    // This path only exists for genuine 100vh/overflow:hidden app shells
    // (Notion, Slack, dashboards) where the real content lives in a nested
    // scroll container. It must NOT fire on an ordinary page whose main
    // container merely has a few extra pixels of internal overflow (padding,
    // a sticky composer, rounding) — that previously caused two bugs at
    // once: the final image was cropped to just that container (losing
    // surrounding chrome like a fixed sidebar), and elements pinned to the
    // container via flexbox (not position:fixed/sticky, so our sticky-hider
    // never caught them) got captured fresh in every frame, appearing
    // duplicated in the stitched result.
    //
    // A candidate must have substantial, genuine extra content — both an
    // absolute minimum and a meaningful fraction of its own visible height.
    //
    // An earlier version of this also required the candidate to cover a
    // large fraction of the viewport's width and height, on the theory
    // that "the main content area" should be roughly viewport-sized. That
    // turned out to be too fragile in practice — a real, substantially-
    // scrollable chat column can easily sit below a header or beside a
    // sidebar narrow/short enough to fail an arbitrary coverage ratio,
    // which wrongly rejected it and fell back to treating the page as a
    // single viewport (scrollHeight ~= viewportHeight), truncating the
    // capture to one frame. The absolute + relative meaningful-scroll
    // checks below are what actually distinguish "genuinely needs several
    // more screens of content" from "a few stray pixels of padding
    // overflow", so they're kept; the coverage-ratio checks are not.
    let best = null;
    let bestScrollHeight = 0;

    const MIN_MEANINGFUL_SCROLL_PX = 160;
    const MIN_MEANINGFUL_SCROLL_RATIO = 0.3; // at least 30% more content than one view

    const allElements = document.querySelectorAll("*");
    for (let i = 0; i < allElements.length; i++) {
      const el = allElements[i];

      // Skip tiny elements.
      if (el.clientWidth < 10 || el.clientHeight < 10) continue;

      const style = getComputedStyle(el);
      const oy = style.overflowY;
      if (oy !== "auto" && oy !== "scroll") continue;

      const meaningfulScroll = el.scrollHeight - el.clientHeight;
      if (meaningfulScroll < MIN_MEANINGFUL_SCROLL_PX) continue;
      if (meaningfulScroll < el.clientHeight * MIN_MEANINGFUL_SCROLL_RATIO) continue;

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
    };
  }

  // ── Fixed / sticky element management ──────────────────────────────────────

  /**
   * Walk the DOM — including inside open Shadow DOMs — and collect every
   * element whose computed position is `fixed` or `sticky`, skipping tiny
   * elements (< 10 × 10). Stores references + their original visibility
   * value so they can be restored exactly.
   *
   * @param {ParentNode} [root=document] - Root to walk; recurses into
   *   `.shadowRoot` of any element that exposes one (open shadow roots only;
   *   closed shadow roots are not reachable from content-script context).
   */
  function collectFixedStickyElements(root) {
    const scanRoot = root || document;

    const walker = document.createTreeWalker(
      scanRoot === document ? document.documentElement : scanRoot,
      NodeFilter.SHOW_ELEMENT,
      null
    );

    let node = walker.currentNode;
    // When starting from a shadow root, the TreeWalker's currentNode is the
    // root itself (not an Element in the usual sense) — step to the first
    // real child so we don't try to inspect the shadow root as an element.
    if (scanRoot !== document && node === scanRoot) {
      node = walker.nextNode();
    }

    while (node) {
      if (node instanceof HTMLElement) {
        // Skip very small elements to avoid false positives.
        const rect = node.getBoundingClientRect();
        if (rect.width >= 10 && rect.height >= 10) {
          try {
            const pos = getComputedStyle(node).position;
            if (pos === "fixed" || pos === "sticky") {
              // Avoid tracking the same element twice when this runs again
              // on a later frame (see rescanFixedSticky) — a duplicate
              // entry would store a stale originalVisibility and hide/show
              // it redundantly.
              const alreadyTracked = fixedStickyElements.some((e) => e.el === node);
              if (!alreadyTracked) {
                fixedStickyElements.push({
                  el: node,
                  originalVisibility: node.style.getPropertyValue("visibility"),
                });
              }
            }
          } catch (_) {
            // getComputedStyle can throw on detached / special nodes.
          }
        }

        // Recurse into any open shadow root hosted on this element.
        if (node.shadowRoot) {
          try {
            collectFixedStickyElements(node.shadowRoot);
          } catch (_) {
            // Best-effort — some shadow roots may reject traversal.
          }
        }
      }
      node = walker.nextNode();
    }
  }

  const PINNED_CANDIDATE_MIN_SIZE = 28;
  const PINNED_EDGE_MARGIN = 300; // px from the top/bottom viewport edge

  /**
   * CSS-based fixed/sticky detection misses a very common pattern: a chat
   * composer or toolbar that's simply the last flex child of a 100vh flex
   * column (`flex-shrink: 0`), with `position: static`. It visually stays
   * put exactly like a fixed element, but getComputedStyle(...).position
   * never says so, so collectFixedStickyElements never catches it.
   *
   * This is a behavioral/geometric detector instead: it measures each
   * reasonably large element near the top or bottom edge of the viewport
   * every frame, and if an element's viewport-relative rect is identical
   * to what it measured on the PREVIOUS frame despite a real scroll having
   * happened in between, that element didn't move with the page — i.e. odds
   * are overwhelming it's pinned chrome, whatever CSS technique achieves
   * it — and it gets added to the same hide-list as CSS-detected fixed/
   * sticky elements. A brand-new element that only mounts partway through
   * (e.g. a "jump to latest" button) needs one extra frame to be confirmed
   * this way, since the check needs two measurements to compare.
   */
  function detectAndTrackPinnedByGeometry(root) {
    const scanRoot = root || document;
    const viewportH = window.innerHeight;

    const walker = document.createTreeWalker(
      scanRoot === document ? document.documentElement : scanRoot,
      NodeFilter.SHOW_ELEMENT,
      null
    );
    let node = walker.currentNode;
    if (scanRoot !== document && node === scanRoot) node = walker.nextNode();

    const seenThisPass = new Set();

    while (node) {
      if (node instanceof HTMLElement) {
        let rect;
        try {
          rect = node.getBoundingClientRect();
        } catch (_) {
          node = walker.nextNode();
          continue;
        }

        if (rect.width >= PINNED_CANDIDATE_MIN_SIZE && rect.height >= PINNED_CANDIDATE_MIN_SIZE) {
          const nearTop = rect.top <= PINNED_EDGE_MARGIN;
          const nearBottom = viewportH - rect.bottom <= PINNED_EDGE_MARGIN;

          if (nearTop || nearBottom) {
            seenThisPass.add(node);
            const prev = lastFrameRects.get(node);

            if (
              prev &&
              Math.abs(prev.top - rect.top) < 2 &&
              Math.abs(prev.left - rect.left) < 2 &&
              Math.abs(prev.width - rect.width) < 2 &&
              Math.abs(prev.height - rect.height) < 2
            ) {
              const alreadyTracked = fixedStickyElements.some((e) => e.el === node);
              if (!alreadyTracked) {
                fixedStickyElements.push({
                  el: node,
                  originalVisibility: node.style.getPropertyValue("visibility"),
                });
              }
            }

            lastFrameRects.set(node, { top: rect.top, left: rect.left, width: rect.width, height: rect.height });
          }
        }

        if (node.shadowRoot) {
          try {
            detectAndTrackPinnedByGeometry(node.shadowRoot);
          } catch (_) {
            // Best-effort.
          }
        }
      }
      node = walker.nextNode();
    }

    // Drop nodes we no longer see so a detached/replaced element can't leave
    // a stale, ever-matching entry behind.
    if (scanRoot === document) {
      for (const key of lastFrameRects.keys()) {
        if (!seenThisPass.has(key)) lastFrameRects.delete(key);
      }
    }
  }

  /**
   * Re-scan the DOM for fixed/sticky elements and hide the full, up-to-date
   * set. This is the fix for floating UI that doesn't exist in the DOM yet
   * at prepareCapture time — e.g. a "jump to latest" button that only
   * mounts once the user (or our own scroll) has moved away from the live
   * bottom of a chat. A one-time scan at frame 0 would never see it, so it
   * would stay fully visible and get captured fresh in every later frame,
   * appearing duplicated down the stitched page. Re-scanning before each
   * frame catches it as soon as it mounts and hides it from then on; the
   * `alreadyTracked` check in collectFixedStickyElements keeps this cheap
   * and idempotent on frames where nothing new has appeared.
   */
  function rescanAndHideFixedSticky() {
    try {
      collectFixedStickyElements();
    } catch (_) {
      // Best-effort — fall through to hiding whatever we already have.
    }
    try {
      detectAndTrackPinnedByGeometry();
    } catch (_) {
      // Best-effort.
    }
    hideFixedSticky();
  }

  /**
   * Hide all collected fixed/sticky elements by setting
   * `visibility: hidden !important`.
   */
  function hideFixedSticky() {
    for (const entry of fixedStickyElements) {
      try {
        entry.el.style.setProperty("visibility", "hidden", "important");
      } catch (_) {
        // Element may have been removed from the DOM.
      }
    }
  }

  /**
   * Restore all collected fixed/sticky elements to their original visibility.
   */
  function showFixedSticky() {
    for (const entry of fixedStickyElements) {
      try {
        if (entry.originalVisibility) {
          entry.el.style.setProperty("visibility", entry.originalVisibility);
        } else {
          entry.el.style.removeProperty("visibility");
        }
      } catch (_) {
        // Element may have been removed from the DOM.
      }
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
   * Freeze scroll-behavior to "auto" and collect fixed/sticky elements.
   */
  function handlePrepareCapture() {
    const html = document.documentElement;
    const body = document.body;

    try {
      // Store originals.
      originalScrollBehaviorHTML = html.style.getPropertyValue("scroll-behavior");
      originalScrollBehaviorBody = body
        ? body.style.getPropertyValue("scroll-behavior")
        : "";

      // Remember current scroll position.
      if (detectedScrollTarget === "element" && scrollableElement) {
        originalScrollPosition = scrollableElement.scrollTop;
      } else {
        originalScrollPosition =
          window.pageYOffset || html.scrollTop || (body ? body.scrollTop : 0);
      }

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

      // Collect fixed/sticky elements, including inside open Shadow DOMs
      // (don't hide yet — Frame 0 keeps the natural page-top appearance).
      fixedStickyElements = [];
      collectFixedStickyElements();

      // Establish the frame-0 baseline for the geometric pinned-element
      // detector (see detectAndTrackPinnedByGeometry). This first call can
      // only record positions, not match anything yet — nothing is hidden
      // here, matching frame 0's natural look.
      lastFrameRects = new Map();
      detectAndTrackPinnedByGeometry();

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
   * Scroll to `position` and conditionally hide/show fixed/sticky elements
   * based on the frame number.
   *
   * @param {number} position  - desired scrollTop value
   * @param {number} frame     - 0-based frame index
   * @returns {Promise<{scrolled: boolean, actualPosition: number}>}
   */
  async function handleScrollTo(position, frame) {
    // Frame 0 — keep the natural page-top appearance; any floating UI that
    // only appears once scrolled away from the start shouldn't be visible
    // yet anyway, but restore proactively in case a previous run left
    // something hidden.
    if (frame === 0) showFixedSticky();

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

    // ── Fixed/sticky visibility ──────────────────────────────────────
    // Re-scan AFTER scrolling and settling, not before: floating UI such
    // as a "jump to latest" button is often mounted in direct response to
    // the current scroll position, so it may not exist in the DOM yet when
    // this frame's scroll begins. Re-scanning here, right before the
    // screenshot is taken, catches it as soon as it actually appears.
    if (frame > 0) rescanAndHideFixedSticky();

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
      lastFrameRects = new Map();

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
      try {
        sendResponse(handlePrepareCapture());
      } catch (err) {
        sendResponse({ error: err.message || "prepareCapture failed" });
      }
      return false;
    }

    // Async handlers — return true to keep the message channel open.
    if (action === "scrollTo") {
      (async () => {
        try {
          const result = await handleScrollTo(
            message.position ?? 0,
            message.frame ?? 0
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
