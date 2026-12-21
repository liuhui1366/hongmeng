export const touchRule = {
  id: 'small-touch-target',
  run({ elements }, { minSize = 44 } = {}) {
    if (!Number.isFinite(minSize) || minSize <= 0) {
      throw new Error('minSize must be positive');
    }
    return elements
      .filter(element => element.interactive && element.visible && !element.disabled && element.bounds &&
        (element.bounds.width < minSize || element.bounds.height < minSize))
      .map(({ selector, bounds }) => {
        const widthLow = bounds.width < minSize;
        const heightLow = bounds.height < minSize;
        const kind = widthLow && heightLow ? 'both' : widthLow ? 'width' : 'height';
        const axis = kind === 'both' ? '宽度和高度均' : kind === 'width' ? '宽度' : '高度';
        return {
          selector,
          bounds,
          measured: { width: bounds.width, height: bounds.height },
          threshold: minSize,
          unit: 'CSS px',
          kind,
          level: 'error',
          reason: `触控区域${axis}低于配置阈值`
        };
      });
  }
};
