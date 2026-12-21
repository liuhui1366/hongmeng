# A 的浏览器联调验收记录

本轮从主分支 [4799c17](https://github.com/liuhui1366/hongmeng/commit/4799c17e89feb9756ee8c3b2c8500b59d6400e83) 集成，使用 Windows、Node.js 20.15.0、Playwright Core 1.66.1 和 Microsoft Edge 159.0.4402.72。当前入口注册触控、布局溢出和文字截断三条规则。这里的手机宽度来自桌面浏览器调整视口，鸿蒙设备和窗口操作仍待实测。

## 从工程包复现

解压后在含 `package.json` 的目录执行。安装和浏览器选择见 [README](../README.md)。

```powershell
npm ci
npm run test:all
npm run acceptance
```

本轮冒烟检查和 41 项自动化测试通过。[验收脚本](../scripts/acceptance.mjs)还会用真实命令行入口跑 4 批共 9 个场景，核对状态、错误、规则、问题定位、HTML 链接、采集数据与 PNG 尺寸。全部符合预期时 `artifacts/acceptance/summary.json` 中的 `passed` 为 `true`。复跑结果与下列[归档](./examples/acceptance/summary.json)分开保存。

| 批次及配置 | 子进程退出码 | 本轮观察 | 证据 |
| --- | ---: | --- | --- |
| [全启用](./examples/acceptance/full/config.json) | 0 | 桌面与窄屏对照各 3 条，纯正常页 0 条，纯缺陷页 3 条。四个场景均执行成功 | [HTML](./examples/acceptance/full/index.html) · [JSON](./examples/acceptance/full/report.json) |
| [关闭触控](./examples/acceptance/touch-off/config.json) | 0 | 正常页显示未发现问题，缺陷页仍检出溢出和截断各 1 条 | [HTML](./examples/acceptance/touch-off/index.html) · [JSON](./examples/acceptance/touch-off/report.json) |
| [加载失败](./examples/acceptance/load-failure/config.json) | 1 | 首个页面故意缺失，在 `load` 阶段失败。后续缺陷页完成并输出 3 条问题 | [HTML](./examples/acceptance/load-failure/index.html) · [JSON](./examples/acceptance/load-failure/report.json) |
| [单规则异常](./examples/acceptance/rule-error/config.json) | 1 | 触控阈值设为 0，场景为 `partial`。`ruleErrors` 指向触控，保留溢出和截断各 1 条 | [HTML](./examples/acceptance/rule-error/index.html) · [JSON](./examples/acceptance/rule-error/report.json) |

要单独重现最后一批，可执行 `node scan.mjs docs/examples/acceptance/rule-error/config.json artifacts/recheck`。预期退出码为 1，打开 `artifacts/recheck/index.html` 查看详情。离线查看 HTML 时保留同级的 `captures` 和 `screenshots` 目录。

## 用同一份数据核对规则

打开桌面场景的[采集 JSON](./examples/acceptance/full/captures/desktop-pairs.json)和[原始截图](./examples/acceptance/full/screenshots/desktop-pairs.png)。矩形单位均为 CSS px，原点在视口左上角。窄屏对照见[采集 JSON](./examples/acceptance/full/captures/mobile-pairs.json)和[截图](./examples/acceptance/full/screenshots/mobile-pairs.png)。

- B 可对比 `#overlap-normal` 和 `#overlap-defect`。前者五点均命中自身或后代，后者五点均落到 `#cover`。桌面遮挡层的 `hitBounds` 为 (983, 359, 142, 48)，目标的 `pointerEvents` 为 `auto`。另有 `ancestors`、`scrollContainer` 和直接父容器 `container`，嵌套滚动示例见[驱动测试](../tests/driver/dom.test.mjs)。这些数据用于开发遮挡规则，尚未计入报告。
- C 可查看 `#text-defect`。它有非空文本，行高 24px，自身内容高 48px，可见内容区高 34px，纵向溢出设为 `hidden`。此处是自身截断，所以只记录祖先裁剪的 `clippedBy` 为 `null`。现有文字规则仍按 `textMetrics` 判定。文字标记只记录布尔值，分享其他页面的截图前仍需复查内容。
- D 可按场景、规则和选择器复核问题。同一缺陷可能在多个视口重复出现，9 条记录不能直接推算准确率。独立复测时请保留所用提交或 ZIP 文件名、浏览器版本、配置、报告与人工标签。

## 串行和双并发耗时

执行 `npm run benchmark`。每轮分别运行一次串行和双并发，交替先后顺序，每批都重新启动浏览器并执行同一份 [demo.json](../config/demo.json)。共 10 批、40 次场景运行。脚本逐批比对去除计时后的场景记录，包括顺序、状态、环境、问题、矩形和测量值。10 批一致，每批 9 条问题。

| 并发数 | 第 1 轮 | 第 2 轮 | 第 3 轮 | 第 4 轮 | 第 5 轮 | 中位数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3344 | 2960 | 3012 | 3056 | 3175 | 3056 ms |
| 2 | 2582 | 2518 | 2569 | 2478 | 2427 | 2518 ms |

按 `batchMs` 比较，双并发的中位耗时缩短 538 ms，约 17.6%。计时从浏览器启动前到 HTML 写完，排除最后一次报告 JSON 写入和浏览器关闭。并发下多个场景会同时执行，各自耗时不能直接相加。结果仅适用于本机和该组页面。默认仍为串行，资源足够时可在配置最外层设置 `"concurrency": 2`。详见[逐轮记录](./examples/benchmark.json)和[脚本](../scripts/benchmark.mjs)。

## 下次集成

B 提供非预期遮挡插件后，A 需在 `scan.mjs` 注册，补齐验收脚本的第四个目标与启停测试，重新生成证据并确认报告展示。B、C 复核新增字段后，D 独立解压复现并核对标签。设备可用后，A 与 D 按[鸿蒙交接记录](./A-设计与交接.md)补齐系统版本、窗口操作、日志与截图，再由 A 固定最终版本。
