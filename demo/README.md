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

扫描范围为 `[data-sample]`，生成的报告位于 `artifacts/demo/index.html`。窄屏场景使用加高视口，保证八个目标同时进入截图。`scanner.mjs` 默认注册触控、溢出、遮挡三条规则（`tests/demo.test.mjs` 按这三条断言）；正式入口 `scan.mjs` 额外注册 C 的文字截断规则，因此 `npm run scan -- config/demo.json` 的对照组和仅异常组各报四条（含 `unexpected-overlap:#overlap-defect` 和 `unexpected-text-truncation:#text-defect`），仅正常组报零条。浏览器测试另行核对遮挡命中点、实际点击和文字裁切。
