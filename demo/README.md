# 四类多屏适配样例

用浏览器直接打开 [index.html](./index.html)。页面默认左右对照，点击顶部按钮可单独查看正常或异常样例。地址末尾加 `?mode=normal` 或 `?mode=defect` 可直接进入对应视图。

| 样例 | 正常 | 异常 |
| --- | --- | --- |
| 布局溢出 | `#overflow-normal` 与容器右边界齐平 | `#overflow-defect` 右侧超出 24 CSS px |
| 元素遮挡 | `#overlap-normal` 点击后显示“已领取” | `#overlap-defect` 的点击由 `#cover` 拦截 |
| 触控目标 | `#touch-normal` 为 48 × 48 CSS px | `#touch-defect` 为 32 × 32 CSS px，低于默认阈值 44 |
| 文字截断 | `#text-normal` 显示完整通知 | `#text-defect` 限高 34 CSS px，第二行被裁切 |

在仓库根目录安装依赖后运行以下命令。浏览器要求见[项目说明](../README.md)。

```sh
node --test tests/demo.test.mjs
npm run scan -- config/demo.json
```

扫描范围为 `[data-sample]`，生成的报告位于 `artifacts/demo/index.html`。窄屏场景使用加高视口，保证八个目标同时进入截图。命令行和无参 `createScanner()` 默认启用相同的四条规则。桌面、窄屏、仅正常和仅异常分别报告 4、4、0、4 条问题。[演示页测试](../tests/demo.test.mjs)另外显式指定三条规则，验证插件子集和交互行为。

页面显示的“裁切高度”取内容高度与可用高度之差，综合页为 48 − 34 = 14 CSS px。报告另测文字片段，当前 Edge 的文字下缘超出可见区 11 CSS px。两项读数的差异来自行内留白。[核对原始测量](../docs/examples/acceptance/full/report.json)

另有[预约页](../tests/breakpoints/workshop.html)用于断点复核。运行 `npm run check:breakpoints`，检查 599、600、601 三种宽度和 539、540 两种高度组合下的 [24 项预期](../tests/breakpoints/expectations.json)。
