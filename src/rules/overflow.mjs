// 布局溢出检测（成员 B 维护）。规则 ID：layout-overflow。
// 输入为成员 A 的采集上下文；坐标均为 CSS px，原点是视口左上角。

const SIDE_ORDER = ['top', 'right', 'bottom', 'left'];
const SIDE_LABEL = { top: '上', right: '右', bottom: '下', left: '左' };
const SCROLLABLE = new Set(['auto', 'scroll', 'overlay']);
const EPSILON = 1e-6;

const round = value => Math.round(value * 100) / 100;

function isBox(box) {
  return !!box && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(box[key]));
}

function readTolerance(options) {
  const tolerance = options?.tolerance ?? 0;
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new Error('layout-overflow.tolerance 必须是大于等于 0 的有限数（CSS px）');
  }
  return tolerance;
}

// 某一轴可滚动时，该轴的内容按设计可以滚动查看，不按静态越界报警。
function scrollableAxes(container) {
  const axes = [];
  if (SCROLLABLE.has(container.overflowX) &&
    Number.isFinite(container.scrollWidth) && Number.isFinite(container.clientWidth) &&
    container.scrollWidth > container.clientWidth) axes.push('x');
  if (SCROLLABLE.has(container.overflowY) &&
    Number.isFinite(container.scrollHeight) && Number.isFinite(container.clientHeight) &&
    container.scrollHeight > container.clientHeight) axes.push('y');
  return axes;
}

function reasonOf(directions, overflow, container, tolerance) {
  const parts = directions.map(side =>
    SIDE_LABEL[side] + '侧溢出 ' + round(overflow[side]) + ' CSS px');
  return parts.join('，') + '；超过容器 ' + container.selector +
    ' 的边界（容差 ' + tolerance + ' CSS px）';
}

export const overflowRule = {
  id: 'layout-overflow',
  run(context, options) {
    const tolerance = readTolerance(options);
    const elements = Array.isArray(context?.elements) ? context.elements : [];
    const findings = [];

    for (const element of elements) {
      if (!element || element.visible === false) continue;
      if (typeof element.selector !== 'string' || !element.selector) continue;
      const bounds = element.bounds;
      const container = element.container;
      if (!isBox(bounds) || bounds.width <= 0 || bounds.height <= 0) continue;
      if (!container || !container.selector || !isBox(container.bounds)) continue;

      const box = container.bounds;
      const overflow = {
        top: box.y - bounds.y,
        right: (bounds.x + bounds.width) - (box.x + box.width),
        bottom: (bounds.y + bounds.height) - (box.y + box.height),
        left: box.x - bounds.x
      };
      // New captures distinguish each reachable end, including outer scrollers.
      // For older captures keep the original direct-container policy.
      const axes = scrollableAxes(container);
      for (const [axis, start, end] of [['x', 'left', 'right'], ['y', 'top', 'bottom']]) {
        const access = element.scrollAccess === undefined
          ? { start: axes.includes(axis), end: axes.includes(axis) }
          : element.scrollAccess[axis];
        if (access?.start) overflow[start] = 0;
        if (access?.end) overflow[end] = 0;
      }

      const directions = SIDE_ORDER.filter(side => overflow[side] > tolerance + EPSILON);
      if (!directions.length) continue;

      findings.push({
        selector: element.selector,
        bounds: { ...bounds },
        measured: {
          unit: 'CSS px',
          boundary: 'container',
          container: {
            selector: container.selector,
            bounds: { ...box },
            overflowX: container.overflowX,
            overflowY: container.overflowY,
            scrollableAxes: axes
          },
          tolerance,
          ...(element.scrollAccess ? { scrollAccess: element.scrollAccess } : {}),
          overflow: Object.fromEntries(SIDE_ORDER.map(side => [side, Math.max(0, round(overflow[side]))])),
          directions,
          maxOverflow: Math.max(...directions.map(side => round(overflow[side])))
        },
        threshold: tolerance,
        unit: 'CSS px',
        level: 'error',
        reason: reasonOf(directions, overflow, container, tolerance)
      });
    }
    return findings;
  }
};
