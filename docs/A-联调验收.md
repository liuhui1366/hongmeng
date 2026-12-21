# A 的四规则浏览器联调验收

本轮以 [PR #5 合入后的 dc93f6d](https://github.com/liuhui1366/hongmeng/commit/dc93f6d09345addd2bad04ac8fd5a51fb14a8f6e) 为基础。实测环境为 Windows、Node.js 20.15.0、Playwright Core 1.66.1、Microsoft Edge 159.0.4402.72。窄屏来自桌面浏览器设置的视口。鸿蒙设备、窗口行为和 D 的独立标注评估仍待验证。

## 复现本轮验收

在工程 ZIP 解压后的 `hongmeng` 目录，或克隆仓库中含 `package.json` 的目录打开终端。其他浏览器的准备方法见 [README](../README.md)。

```powershell
npm ci
npm run test:all
npm run acceptance
```

本轮冒烟检查和 **54 项自动化测试全部通过**。另外，[验收脚本](../scripts/acceptance.mjs)调用真实命令行入口执行 7 批、13 个场景。查看 `artifacts/acceptance/summary.json`，总结果应为 `passed: true`。复跑结果和[本轮归档](./examples/acceptance/summary.json)分开保存。

| 配置 | 场景数 | 问题数 | 退出码 | 核对重点 | 证据 |
| --- | ---: | ---: | ---: | --- | --- |
| [全启用](./examples/acceptance/full/config.json) | 4 | 12 | 0 | 桌面、窄屏、纯正常、纯缺陷按顺序分别检出 4、4、0、4 条 | [HTML](./examples/acceptance/full/index.html) · [JSON](./examples/acceptance/full/report.json) |
| [关闭触控](./examples/acceptance/touch-off/config.json) | 2 | 3 | 0 | 正常页无问题。缺陷页仍检出溢出、遮挡和截断 | [HTML](./examples/acceptance/touch-off/index.html) · [JSON](./examples/acceptance/touch-off/report.json) |
| [加载失败](./examples/acceptance/load-failure/config.json) | 2 | 4 | 1 | 首项在 `load` 阶段失败，无截图。第二项仍完成四项检测 | [HTML](./examples/acceptance/load-failure/index.html) · [JSON](./examples/acceptance/load-failure/report.json) |
| [触控阈值出错](./examples/acceptance/rule-error/config.json) | 1 | 3 | 1 | `minSize` 设为 0。状态为 `partial`，保留另外三条规则的结果 | [HTML](./examples/acceptance/rule-error/index.html) · [JSON](./examples/acceptance/rule-error/report.json) |
| [关闭遮挡](./examples/acceptance/overlap-off/config.json) | 2 | 3 | 0 | 正常页无问题。缺陷页保留触控、溢出和截断，遮挡开关为关闭 | [HTML](./examples/acceptance/overlap-off/index.html) · [JSON](./examples/acceptance/overlap-off/report.json) |
| [遮挡阈值出错](./examples/acceptance/overlap-error/config.json) | 1 | 3 | 1 | `minBlockedRatio` 设为 2。状态为 `partial`，`ruleErrors` 指向遮挡规则 | [HTML](./examples/acceptance/overlap-error/index.html) · [JSON](./examples/acceptance/overlap-error/report.json) |
| [允许指定遮挡层](./examples/acceptance/overlap-allowed/config.json) | 1 | 3 | 0 | 遮挡规则仍启用，`allowedOccluders` 包含 `#cover`，场景完整执行 | [HTML](./examples/acceptance/overlap-allowed/index.html) · [JSON](./examples/acceptance/overlap-allowed/report.json) |

表中退出码属于各批次的扫描子进程。3 个故意触发错误的批次返回 1。只有错误类型、状态、保留下来的问题、报告汇总以及截图与采集文件均符合预期，验收脚本才会成功退出。单独复现遮挡阈值错误可运行 `node scan.mjs docs/examples/acceptance/overlap-error/config.json artifacts/recheck`。

## 从离线报告定位遮挡

1. 双击 `docs/examples/acceptance/full/index.html`，保留同级 `captures` 和 `screenshots` 目录。选择规则 `unexpected-overlap`，应看到桌面、窄屏和纯缺陷三个场景。选 `normal-only` 后应显示空结果，清除筛选后恢复全部 12 条问题。
2. 对照桌面场景的[原始截图](./examples/acceptance/full/screenshots/desktop-pairs.png)和[采集 JSON](./examples/acceptance/full/captures/desktop-pairs.json)。`#overlap-normal` 的 5 个点都命中目标或其后代。`#overlap-defect` 的 5 个点都落到 `#cover`，遮挡层左上角为 (983, 359)，尺寸为 142 × 48 CSS px。报告中的 `blockedPoints` 为 5，`blockedRatio` 为 1，命中对象及坐标可逐点核对。
3. 对比[窄屏截图](./examples/acceptance/full/screenshots/mobile-pairs.png)与[采集 JSON](./examples/acceptance/full/captures/mobile-pairs.json)。采样比例反映 5 个点的命中情况，不能据此计算任意形状的真实遮挡面积。
4. 对照最后三批。原始采集均保留被挡的 5 个点，报告中都只有其余三条规则的问题。查看 `config`、`status` 和 `ruleErrors` 才能区分规则停用、规则失败和设计允许。

另用 `config/overlap.json` 验证设计允许的模态弹层，检出 0 条问题。`config/save.json` 在 599 和 601 CSS px 下分别检出 1 条和 0 条。`config/recovery.json` 的第二项按预期等待超时，后续滚动和延迟场景都成功。布局样例分别检出 1、0、0 条，文字样例检出 2 条问题和 2 条设计允许信息。

## 同页面、同规则的性能对照

运行 `npm run benchmark`。脚本使用 [demo.json](../config/demo.json)，每轮分别执行串行和双并发，交替先后顺序，每批重启浏览器。共 10 批、40 次场景运行。除计时外，报告中的场景顺序、状态、环境、问题、矩形和测量值均一致。四条规则各检出 3 条问题，每批共 12 条。

| 并发数 | 第 1 轮 | 第 2 轮 | 第 3 轮 | 第 4 轮 | 第 5 轮 | 中位数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3727 | 3564 | 3663 | 3291 | 3924 | 3663 ms |
| 2 | 3066 | 3125 | 2978 | 2746 | 2854 | 2978 ms |

双并发的批次耗时中位数缩短 685 ms，约 **18.7%**。表中单位为毫秒，`batchMs` 从启动浏览器前计至 HTML 写完，排除最后一次报告 JSON 写入和浏览器关闭。并发时多个场景的耗时会重叠。结果仅适用于本机与本组页面，默认仍为串行。详见[逐轮记录](./examples/benchmark.json)和[性能脚本](../scripts/benchmark.mjs)。

## 交给 D 和组长

- D 解压候选包，在独立目录按上述命令复现，记录 ZIP 文件名或提交号、环境、场景 ID、配置与证据。遇到异常时附上对应报告和截图。同一缺陷会在多个视口重复出现，准确率和漏报率需要独立标注后再计算。
- 设备可用后，A 与 D 按[设计与交接说明](./A-设计与交接.md)补齐鸿蒙设备型号、系统构建号、窗口操作、日志、截图和源码调用链。D 反馈问题修复并复测后再冻结最终提交。
- 如需查阅上一轮对照数据，可打开[三规则版本的验收记录](https://github.com/liuhui1366/hongmeng/blob/2d01beda042b97e0a72fcf1eb5f39f8d8922d62e/docs/A-联调验收.md)。
