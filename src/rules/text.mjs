// 旧采集未提供 hasText 时，仍用尺寸和裁剪样式判定。
const CLIPPING = new Set(['hidden', 'clip']);
const NO_WRAP = new Set(['nowrap', 'pre']);

export const textRule = {
  id: 'unexpected-text-truncation',
  run({ elements }, options = {}) {
    const tolerance = options.tolerance ?? 1;
    if (!Number.isFinite(tolerance) || tolerance < 0) {
      throw new Error('tolerance must be a non-negative number');
    }
    const includeInfo = options.includeInfo !== false;
    const findings = [];
    for (const element of elements) {
      const metrics = element.textMetrics;
      if (!metrics || element.visible === false || element.hasText === false) continue;
      const {
        clientWidth, clientHeight, scrollWidth, scrollHeight,
        overflowX, overflowY, whiteSpace, textOverflow, lineClamp
      } = metrics;
      // inline 元素 clientWidth/clientHeight 为 0，无法可靠度量，跳过以避免误报。
      if (!(clientWidth > 0) || !(clientHeight > 0)) continue;
      const overflowWidth = scrollWidth - clientWidth;
      const overflowHeight = scrollHeight - clientHeight;
      // Decorations can inflate scroll dimensions even when the text fits.
      const text = metrics.textOverflowPx;
      const clipsX = overflowWidth > tolerance && CLIPPING.has(overflowX) &&
        (text?.x === undefined || text.x > tolerance);
      const clipsY = overflowHeight > tolerance && CLIPPING.has(overflowY) &&
        (text?.y === undefined || text.y > tolerance);
      // overflow: auto/scroll 是可滚动内容，不属于"被裁掉看不见"。
      if (!clipsX && !clipsY) continue;
      const direction = clipsX && clipsY ? 'both' : clipsX ? 'horizontal' : 'vertical';
      const clamp = String(lineClamp ?? 'none').trim().toLowerCase();
      const clampNumber = Number.parseInt(clamp, 10);
      const clamped = Number.isFinite(clampNumber) && clampNumber > 0;
      const ellipsis = textOverflow === 'ellipsis';
      const noWrap = NO_WRAP.has(whiteSpace);
      const allowed = (!clipsY || clamped) && (!clipsX || (ellipsis && noWrap));
      if (allowed && !includeInfo) continue;
      const excess = [];
      const round = value => Math.round(value * 100) / 100;
      if (clipsX) excess.push(`横向 ${round(text?.x ?? overflowWidth)}`);
      if (clipsY) excess.push(`纵向 ${round(text?.y ?? overflowHeight)}`);
      const finding = {
        selector: element.selector,
        bounds: element.bounds,
        measured: { clientWidth, clientHeight, scrollWidth, scrollHeight,
          ...(text ? { textOverflowPx: text } : {}) },
        threshold: null,
        unit: 'CSS px',
        direction,
        level: allowed ? 'info' : 'error',
        reason: allowed
          ? `按设计允许的省略处理（${clamped ? 'line-clamp: ' + lineClamp : 'text-overflow: ellipsis'}）`
          : `文本内容被裁切：${excess.join('，')} CSS px 超出可见区，且未设置允许省略`,
        whiteSpace,
        textOverflow,
        lineClamp
      };
      if (element.visibleBounds !== undefined) finding.visibleBounds = element.visibleBounds;
      if (typeof element.text === 'string') finding.text = element.text;
      findings.push(finding);
    }
    return findings;
  }
};
