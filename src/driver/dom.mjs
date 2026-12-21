// Playwright serializes this function into the page. Keep every helper local,
// and measure without yielding so all coordinates refer to the same layout.
export function readPage({ selectors }) {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const { width, height, offsetLeft, offsetTop, scale } = window.visualViewport;
  const scroll = { x: window.scrollX, y: window.scrollY };
  const selectorCache = new WeakMap();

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

  function hasText(node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!/\S/.test(text.data)) continue;
      const parent = text.parentElement;
      if (parent.closest('script, style, noscript, template, textarea, select')) continue;
      // A display:contents wrapper has no box but can render its text.
      if (getComputedStyle(parent).visibility !== 'visible') continue;
      let box = parent;
      while (box && getComputedStyle(box).display === 'contents') box = box.parentElement;
      if (box?.checkVisibility({ checkOpacity: true })) return true;
    }
    return false;
  }

  // Bounds are in viewport CSS pixels. Keep viewport clipping separate from
  // the nearest ancestor that actually cuts into the target rectangle.
  function layoutOf(node, bounds) {
    const ancestors = [];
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
    const visibleBounds = right > left && bottom > top &&
      node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      ? { x: left, y: top, width: right - left, height: bottom - top } : null;
    return { visibleBounds, ancestors, scrollContainer, clippedBy };
  }

  function hitTests(node, area) {
    if (!area) return [];
    const points = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
    return points.map(([fx, fy]) => {
      const x = area.x + area.width * fx;
      const y = area.y + area.height * fy;
      const hit = document.elementFromPoint(x, y);
      return {
        x, y, hitSelector: selectorFor(hit), withinTarget: node.contains(hit),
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
    return {
      selector: selectorFor(node),
      interactive: node.matches(controls) || node.tabIndex >= 0 ||
        (node.isContentEditable === true && !node.parentElement?.isContentEditable),
      visible: layout.visibleBounds !== null,
      pointerEvents: style.pointerEvents,
      hasText: hasText(node),
      display: style.display,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      disabled: node.matches(':disabled') || !!node.closest('[inert], [aria-disabled="true" i]'),
      bounds,
      ...layout,
      container: containerOf(node.parentElement),
      textMetrics: {
        ...metricsOf(node, style),
        whiteSpace: style.whiteSpace,
        textOverflow: style.textOverflow,
        lineClamp: style.webkitLineClamp
      },
      hitTests: hitTests(node, layout.visibleBounds)
    };
  });
  return {
    viewport, scroll, devicePixelRatio: window.devicePixelRatio,
    visualViewport: { width, height, offsetLeft, offsetTop, scale },
    elements
  };
}
