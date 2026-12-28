// Playwright serializes this function into the page. Keep every helper local,
// and measure without yielding so all coordinates refer to the same layout.
export function readPage({ selectors }) {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const { width, height, offsetLeft, offsetTop, scale } = window.visualViewport ??
    { ...viewport, offsetLeft: 0, offsetTop: 0, scale: 1 };
  const scroll = { x: window.scrollX, y: window.scrollY };
  const selectorCache = new WeakMap();

  // Some embedded browsers support hit testing but predate checkVisibility.
  function isRendered(node) {
    if (typeof node.checkVisibility === 'function') {
      return node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    }
    if (!node.getClientRects().length || getComputedStyle(node).visibility !== 'visible') return false;
    for (let current = node; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (style.opacity === '0' || style.contentVisibility === 'hidden') return false;
    }
    return true;
  }

  // A duplicate ID is not a locator. Anchor the structural path at the
  // nearest unique ID without copying text, form values or arbitrary attributes.
  function selectorFor(node) {
    if (!node) return null;
    if (selectorCache.has(node)) return selectorCache.get(node);
    const id = node.id && '#' + CSS.escape(node.id);
    let selector = ':root';
    if (id && document.querySelectorAll(id).length === 1) {
      selector = id;
    } else if (node.parentElement) {
      const parent = node.parentElement;
      const index = Array.prototype.indexOf.call(parent.children, node) + 1;
      selector = selectorFor(parent) + ' > :nth-child(' + index + ')';
    }
    selectorCache.set(node, selector);
    return selector;
  }

  function boundsOf(node) {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  }

  function metricsOf(node, style) {
    const { clientWidth, clientHeight, scrollWidth, scrollHeight } = node;
    const { overflowX, overflowY } = style;
    return { clientWidth, clientHeight, scrollWidth, scrollHeight, overflowX, overflowY };
  }

  // Cache ancestor geometry for this synchronous sample only. A later
  // screenshot check must re-read the layout, even for the same nodes.
  const containerCache = new WeakMap();
  function containerOf(parent) {
    if (!parent) return null;
    if (!containerCache.has(parent)) {
      containerCache.set(parent, {
        selector: selectorFor(parent),
        bounds: boundsOf(parent),
        ...metricsOf(parent, getComputedStyle(parent)),
        scrollLeft: parent.scrollLeft,
        scrollTop: parent.scrollTop
      });
    }
    return containerCache.get(parent);
  }

  // Measure fragments only when scroll dimensions suggest clipping. Keep
  // aggregate distances, never the text or a per-character layout trace.
  function textOf(node, bounds, metrics) {
    const clips = value => value === 'hidden' || value === 'clip';
    const measure = (metrics.scrollWidth > metrics.clientWidth && clips(metrics.overflowX)) ||
      (metrics.scrollHeight > metrics.clientHeight && clips(metrics.overflowY));
    const range = measure ? document.createRange() : null;
    const sx = bounds.width / node.offsetWidth || 1;
    const sy = bounds.height / node.offsetHeight || 1;
    const left = bounds.x + node.clientLeft * sx;
    const top = bounds.y + node.clientTop * sy;
    const right = left + metrics.clientWidth * sx;
    const bottom = top + metrics.clientHeight * sy;
    let hasText = false;
    let fragments = 0, x = 0, y = 0;
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!/\S/.test(text.data)) continue;
      const parent = text.parentElement;
      if (parent.closest('script, style, noscript, template, textarea, select')) continue;
      // A display:contents wrapper has no box but can render its text.
      if (getComputedStyle(parent).visibility !== 'visible') continue;
      let box = parent;
      while (box && getComputedStyle(box).display === 'contents') box = box.parentElement;
      if (!box || !isRendered(box)) continue;
      hasText = true;
      if (!range) break;
      range.selectNodeContents(text);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        fragments++;
        x = Math.max(x, (left - rect.left) / sx, (rect.right - right) / sx);
        y = Math.max(y, (top - rect.top) / sy, (rect.bottom - bottom) / sy);
      }
    }
    if (fragments) metrics.textOverflowPx = { x, y };
    return hasText;
  }

  // A negative inset is only a candidate. Verify that the expanded area
  // accepts hits, including its perimeter, without resizing the layout box.
  function extendedTarget(node, bounds, style) {
    if (style.position === 'static' || style.pointerEvents === 'none' ||
      !node.offsetWidth || !node.offsetHeight) return null;
    const sx = bounds.width / node.offsetWidth, sy = bounds.height / node.offsetHeight;
    const px = value => value.endsWith('px') ? Number.parseFloat(value) : NaN;
    let best = null;
    for (const name of ['::before', '::after']) {
      const p = getComputedStyle(node, name);
      if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' ||
        p.display === 'none' || p.pointerEvents === 'none' || p.visibility !== 'visible' ||
        p.transform !== 'none') continue;
      const extra = p.boxSizing === 'border-box' ? 0 : 1;
      const x = bounds.x + (node.clientLeft + px(p.left) + px(p.marginLeft) - node.scrollLeft) * sx;
      const y = bounds.y + (node.clientTop + px(p.top) + px(p.marginTop) - node.scrollTop) * sy;
      const width = (px(p.width) + extra * (px(p.paddingLeft) + px(p.paddingRight) +
        px(p.borderLeftWidth) + px(p.borderRightWidth))) * sx;
      const height = (px(p.height) + extra * (px(p.paddingTop) + px(p.paddingBottom) +
        px(p.borderTopWidth) + px(p.borderBottomWidth))) * sy;
      if (![x, y, width, height].every(Number.isFinite) ||
        x > bounds.x || y > bounds.y || x + width < bounds.x + bounds.width ||
        y + height < bounds.y + bounds.height || width * height <= bounds.width * bounds.height) continue;
      const xs = [x + .5, x + width / 2, x + width - .5];
      const ys = [y + .5, y + height / 2, y + height - .5];
      if (xs.every(a => ys.every(b => node.contains(document.elementFromPoint(a, b)))) &&
        (!best || Math.min(width, height) > Math.min(best.width, best.height))) {
        best = { x, y, width, height };
      }
    }
    return best;
  }

  // Bounds are in viewport CSS pixels. Keep viewport clipping separate from
  // the nearest ancestor that actually cuts into the target rectangle.
  function layoutOf(node, bounds) {
    const ancestors = [];
    const scrollAccess = {};
    let scrollContainer = null;
    let clippedBy = null;
    let left = bounds.x;
    let top = bounds.y;
    let right = left + bounds.width;
    let bottom = top + bounds.height;
    const canScroll = value => value === 'scroll' || value === 'auto' || value === 'overlay';

    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const info = containerOf(parent);
      const { selector, bounds: box, overflowX, overflowY } = info;
      ancestors.push({ selector, bounds: box, overflowX, overflowY });
      if (parent === document.documentElement) continue;
      if (!scrollContainer && (
        (canScroll(overflowX) && info.scrollWidth > info.clientWidth) ||
        (canScroll(overflowY) && info.scrollHeight > info.clientHeight)
      )) scrollContainer = info;

      if (overflowX === 'visible' && overflowY === 'visible') continue;
      const sx = parent.offsetWidth ? box.width / parent.offsetWidth : 1;
      const sy = parent.offsetHeight ? box.height / parent.offsetHeight : 1;
      const x = box.x + parent.clientLeft * sx;
      const y = box.y + parent.clientTop * sy;
      const xEnd = x + info.clientWidth * sx;
      const yEnd = y + info.clientHeight * sy;
      // Only the first non-visible ancestor on each axis can grant access.
      // A mask between the target and a scrolling ancestor blocks that path.
      function checkAxis(axis, overflow, client, content, offset, start, end, reverse) {
        if (overflow === 'visible' || axis in scrollAccess) return;
        scrollAccess[axis] = null;
        if (!canScroll(overflow) || content <= client) return;
        const origin = offset + (reverse ? content - client : 0);
        const low = start + origin, high = end + origin;
        // CSSOM scroll extents are rounded to integer CSS pixels.
        const beyond = reverse ? low < content - client : high > client;
        if (parent !== node.parentElement && !beyond) return;
        scrollAccess[axis] = { selector, start: low >= -.5, end: high <= content + .5 };
      }
      if (overflowX !== 'visible') {
        checkAxis('x', overflowX, info.clientWidth, info.scrollWidth, info.scrollLeft,
          (bounds.x - x) / sx, (bounds.x + bounds.width - x) / sx, getComputedStyle(parent).direction === 'rtl');
      }
      checkAxis('y', overflowY, info.clientHeight, info.scrollHeight, info.scrollTop,
        (bounds.y - y) / sy, (bounds.y + bounds.height - y) / sy, false);
      if (overflowX !== 'visible' && (left < x || right > xEnd)) {
        clippedBy ??= { selector, bounds: box };
        left = Math.max(left, x);
        right = Math.min(right, xEnd);
      }
      if (overflowY !== 'visible' && (top < y || bottom > yEnd)) {
        clippedBy ??= { selector, bounds: box };
        top = Math.max(top, y);
        bottom = Math.min(bottom, yEnd);
      }
    }
    left = Math.max(0, left);
    top = Math.max(0, top);
    right = Math.min(viewport.width, right);
    bottom = Math.min(viewport.height, bottom);
    const visibleBounds = right > left && bottom > top && isRendered(node)
      ? { x: left, y: top, width: right - left, height: bottom - top } : null;
    return { visibleBounds, ancestors, scrollContainer, scrollAccess, clippedBy };
  }

  function hitTests(node, area, points) {
    if (!area) return [];
    return points.map(([fx, fy]) => {
      const x = area.x + area.width * fx;
      const y = area.y + area.height * fy;
      const hit = document.elementFromPoint(x, y);
      const withinTarget = node.contains(hit);
      // A clip-path or a rounded corner can exclude a point from the target
      // altogether. That is different from another layer intercepting it.
      if (!withinTarget && !document.elementsFromPoint(x, y).some(el => node.contains(el))) {
        return { x, y, hitSelector: null, withinTarget: false, hitBounds: null, outsideShape: true };
      }
      const hitAncestors = [];
      if (!withinTarget) {
        for (let parent = hit?.parentElement; parent; parent = parent.parentElement) {
          if (parent.id) hitAncestors.push(selectorFor(parent));
        }
      }
      return {
        x, y, hitSelector: selectorFor(hit), withinTarget,
        ...(hitAncestors.length ? { hitAncestors } : {}),
        hitBounds: hit ? boundsOf(hit) : null
      };
    });
  }

  const controls = [
    'a[href]', 'button', 'input:not([type=hidden])', 'select', 'textarea', 'summary',
    '[onclick]', '[role=button]', '[role=link]', '[role=checkbox]', '[role=radio]',
    '[role=switch]', '[role=tab]', '[role=menuitem]', '[role=combobox]'
  ].join(',');
  const elements = Array.from(document.querySelectorAll(selectors), node => {
    const style = getComputedStyle(node);
    const bounds = boundsOf(node);
    const layout = layoutOf(node, bounds);
    const interactive = node.matches(controls) || node.tabIndex >= 0 ||
      (node.isContentEditable === true && !node.parentElement?.isContentEditable);
    const touchBounds = interactive && layout.visibleBounds ? extendedTarget(node, bounds, style) : null;
    const metrics = metricsOf(node, style);
    const hasText = textOf(node, bounds, metrics);
    const core = hitTests(node, layout.visibleBounds,
      [[.5, .5], [.25, .25], [.75, .25], [.25, .75], [.75, .75]]);
    const edges = interactive && core.length
      ? hitTests(node, layout.visibleBounds, [[.08, .5], [.92, .5], [.5, .08], [.5, .92]]) : [];
    return {
      selector: selectorFor(node),
      interactive,
      ...(touchBounds ? { touchBounds } : {}),
      visible: layout.visibleBounds !== null,
      pointerEvents: style.pointerEvents,
      hasText,
      display: style.display,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      disabled: node.matches(':disabled') || !!node.closest('[inert], [aria-disabled="true" i]'),
      bounds,
      ...layout,
      container: containerOf(node.parentElement),
      textMetrics: {
        ...metrics,
        whiteSpace: style.whiteSpace,
        textOverflow: style.textOverflow,
        lineClamp: style.webkitLineClamp
      },
      hitTests: core,
      ...(edges.length ? { edgeHitTests: edges } : {})
    };
  });
  return {
    viewport, scroll, devicePixelRatio: window.devicePixelRatio,
    visualViewport: { width, height, offsetLeft, offsetTop, scale },
    elements
  };
}
