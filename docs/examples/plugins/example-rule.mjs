// 成员 B → C 的最小插件示例（仅演示接口，不是正式检测规则）。
// 用法：const scan = createScanner([touchRule, exampleDisabledRule]);
// 插件只需要一个唯一 id 和一个 run(context, options) 函数；run 可同步也可异步。
export const exampleDisabledRule = {
  id: 'example-disabled-control',
  run({ elements = [] } = {}, { label = '示例规则' } = {}) {
    return elements
      .filter(element => element.visible && element.disabled)
      .map(({ selector, bounds }) => ({
        selector,
        bounds,
        measured: { width: bounds.width, height: bounds.height },
        reason: label + '：可见控件处于禁用状态（仅用于演示插件接入）'
      }));
  }
};
