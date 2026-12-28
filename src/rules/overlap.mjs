// 非预期遮挡检测（成员 B 维护）。规则 ID：unexpected-overlap。
// 以 A 的 hitTests 为准：withinTarget 为真表示实际命中目标或其后代（含自身子元素）。
// 只有可见区采样点实际命中非目标元素、且该命中元素不在允许的遮挡层名单中，才算遮挡。
// 矩形交集用于给出候选遮挡范围；最终判定依据是真实命中采样。

const round = value => Math.round(value * 10000) / 10000;

function isBox(box) {
  return !!box && ['x', 'y', 'width', 'height'].every(key => Number.isFinite(box[key]));
}

function areaOf(box) {
  return box.width * box.height;
}

function intersect(a, b) {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// allowedOccluders 中的选择器是 hitSelector 的精确值，或它的祖先前缀（如 "#modal"）。
function isAllowedOccluder(selector, allowedOccluders) {
  return allowedOccluders.some(pattern => selector === pattern ||
    selector.startsWith(pattern + ' > ') || selector.startsWith(pattern + ' '));
}

function readOptions(options) {
  if (options === undefined || options === null) {
    return { minBlockedRatio: 0, allowedOccluders: [] };
  }
  if (typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('unexpected-overlap 的 options 必须是对象');
  }
  const minBlockedRatio = options.minBlockedRatio ?? 0;
  if (!Number.isFinite(minBlockedRatio) || minBlockedRatio < 0 || minBlockedRatio > 1) {
    throw new Error('unexpected-overlap.minBlockedRatio 必须是 0 到 1 之间的数');
  }
  const allowedOccluders = options.allowedOccluders ?? [];
  if (!Array.isArray(allowedOccluders) ||
    allowedOccluders.some(item => typeof item !== 'string' || !item.trim())) {
    throw new Error('unexpected-overlap.allowedOccluders 必须是非空选择器字符串数组');
  }
  return { minBlockedRatio, allowedOccluders: allowedOccluders.map(item => item.trim()) };
}

export const overlapRule = {
  id: 'unexpected-overlap',
  run(context, options) {
    const { minBlockedRatio, allowedOccluders } = readOptions(options);
    const elements = Array.isArray(context?.elements) ? context.elements : [];
    const findings = [];

    for (const element of elements) {
      if (!element || element.interactive !== true || !isBox(element.bounds)) continue;
      if (element.visible === false || element.disabled === true) continue;
      // pointer-events:none 的目标本就不接收指针，命中落空不能归因于遮挡。
      if (element.pointerEvents === 'none') continue;
      const area = element.visibleBounds === undefined ? element.bounds : element.visibleBounds;
      if (!isBox(area) || area.width <= 0 || area.height <= 0) continue;
      let hits = Array.isArray(element.hitTests) ? element.hitTests : [];
      if (!hits.length) continue;
      // Retain the five-point ratio for established core obstructions. If the
      // core is clear or allowlisted, add side probes and use all nine points.
      const allowedAt = hit => isAllowedOccluder(hit.hitSelector, allowedOccluders) ||
        hit.hitAncestors?.some(selector => isAllowedOccluder(selector, allowedOccluders));
      const blockedAt = hit => hit && !hit.withinTarget && typeof hit.hitSelector === 'string' &&
        hit.hitSelector && !allowedAt(hit);
      if (!hits.some(blockedAt) && Array.isArray(element.edgeHitTests)) {
        hits = hits.concat(element.edgeHitTests);
      }

      const areaSize = areaOf(area);
      const allowedPoints = [];
      const blocked = [];
      for (const hit of hits) {
        if (!hit || hit.withinTarget === true) continue;
        if (typeof hit.hitSelector !== 'string' || !hit.hitSelector) continue;
        if (allowedAt(hit)) allowedPoints.push(hit);
        else blocked.push(hit);
      }
      if (!blocked.length) continue;
      const ratio = blocked.length / hits.length;
      if (ratio < minBlockedRatio) continue;

      const groups = new Map();
      for (const hit of blocked) {
        let group = groups.get(hit.hitSelector);
        if (!group) {
          const hitBox = isBox(hit.hitBounds) ? hit.hitBounds : null;
          const intersection = hitBox ? intersect(area, hitBox) : null;
          group = {
            selector: hit.hitSelector,
            bounds: hitBox ? { ...hitBox } : null,
            hitPoints: 0,
            intersection: intersection ? { ...intersection } : null,
            intersectionArea: intersection ? round(areaOf(intersection)) : null,
            intersectionRatio: intersection ? round(areaOf(intersection) / areaSize) : null
          };
          groups.set(hit.hitSelector, group);
        }
        group.hitPoints += 1;
      }
      const occluders = [...groups.values()];
      const percentage = round(ratio * 100);
      const affectedPoints = blocked.map(({ x, y, hitSelector }) => ({ x, y, hitSelector }));
      findings.push({
        selector: element.selector,
        bounds: { ...element.bounds },
        visibleBounds: { ...area },
        measured: {
          unit: 'CSS px',
          sampledPoints: hits.length,
          blockedPoints: blocked.length,
          blockedRatio: round(ratio),
          threshold: minBlockedRatio,
          occluders,
          affectedPoints,
          ...(allowedPoints.length ? { allowedPoints: allowedPoints.length } : {})
        },
        threshold: minBlockedRatio,
        unit: 'CSS px',
        level: 'error',
        reason: `可见区 ${hits.length} 个采样点中 ${blocked.length} 个被 ${occluders
          .map(occ => occ.selector).join('、')} 拦截（${percentage}%），交互目标被非预期遮挡`
      });
    }
    return findings;
  }
};
