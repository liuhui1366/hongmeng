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

  function containerOf(parent) {
    if (!parent) return null;
    return {
      selector: selectorFor(parent),
      bounds: boundsOf(parent),
      ...metricsOf(parent, getComputedStyle(parent)),
      scrollLeft: parent.scrollLeft,
      scrollTop: parent.scrollTop
    };
  }

  // Geometry only. A covered control stays visible here so B can distinguish
  // clipping from an overlapping layer using the actual pointer hits below.
  function visiblePart(node, bounds) {
    if (!node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null;
    let left = Math.max(0, bounds.x);
    let top = Math.max(0, bounds.y);
    let right = Math.min(viewport.width, bounds.x + bounds.width);
    let bottom = Math.min(viewport.height, bounds.y + bounds.height);
    for (let parent = node.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(parent);
      if (overflowX === 'visible' && overflowY === 'visible') continue;
      const box = boundsOf(parent);
      if (overflowX !== 'visible') {
        const sx = parent.offsetWidth ? box.width / parent.offsetWidth : 1;
        const x = box.x + parent.clientLeft * sx;
        left = Math.max(left, x);
        right = Math.min(right, x + parent.clientWidth * sx);
      }
      if (overflowY !== 'visible') {
        const sy = parent.offsetHeight ? box.height / parent.offsetHeight : 1;
        const y = box.y + parent.clientTop * sy;
        top = Math.max(top, y);
        bottom = Math.min(bottom, y + parent.clientHeight * sy);
      }
    }
    if (right <= left || bottom <= top) return null;
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function hitTests(node, area) {
    if (!area) return [];
    const points = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
    return points.map(([fx, fy]) => {
      const x = area.x + area.width * fx;
      const y = area.y + area.height * fy;
      const hit = document.elementFromPoint(x, y);
      return { x, y, hitSelector: selectorFor(hit), withinTarget: node.contains(hit) };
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
    const visibleBounds = visiblePart(node, bounds);
    return {
      selector: selectorFor(node),
      interactive: node.matches(controls) || node.tabIndex >= 0 ||
        (node.isContentEditable === true && !node.parentElement?.isContentEditable),
      visible: visibleBounds !== null,
      disabled: node.matches(':disabled') || !!node.closest('[inert], [aria-disabled="true" i]'),
      bounds,
      visibleBounds,
      container: containerOf(node.parentElement),
      textMetrics: {
        ...metricsOf(node, style),
        whiteSpace: style.whiteSpace,
        textOverflow: style.textOverflow,
        lineClamp: style.webkitLineClamp
      },
      hitTests: hitTests(node, visibleBounds)
    };
  });
  return {
    viewport, scroll, devicePixelRatio: window.devicePixelRatio,
    visualViewport: { width, height, offsetLeft, offsetTop, scale },
    elements
  };
}
