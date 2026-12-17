export const touchRule = {
  id: 'small-touch-target',
  run({ elements }, { minSize = 44 } = {}) {
    if (!Number.isFinite(minSize) || minSize <= 0) {
      throw new Error('minSize must be positive');
    }
    return elements
      .filter(element => element.interactive && element.visible && !element.disabled &&
        (element.bounds.width < minSize || element.bounds.height < minSize))
      .map(({ selector, bounds }) => ({
        selector,
        bounds,
        measured: { width: bounds.width, height: bounds.height },
        threshold: minSize,
        unit: 'CSS px',
        reason: '触控区域宽度或高度低于配置阈值'
      }));
  }
};
