# P04 Web 多屏适配智能检测工具

本工具批量检查网页在不同视口下的触控目标、布局溢出、非预期遮挡和文字截断，生成可离线查看的 HTML 报告、JSON 数据和截图。当前已在 Windows 桌面浏览器接入四条规则：`small-touch-target`、`layout-overflow`、`unexpected-overlap`、`unexpected-text-truncation`，并完成成员 D 的 48 条独立人工标签评估与 OpenHarmony 窗口焦点源码链路锚点核实；鸿蒙真机窗口表现仍待物理设备验证。

## 交付与验证

[交付清单与分工](docs/交付与彩排.md) · [独立评估与源码锚点](docs/D-独立评估与源码追踪.md) · [离线窗口验证页](docs/窗口验证.html) · [七批验收](docs/examples/acceptance/summary.json)

检测代码 `876af5c` 已排除纯图形容器的文字裁切误报。窗口验证页可直接复制到设备浏览器，采集当前窗口的测量记录。设备端结论需要实际运行。

## 五分钟复现

在包含 `package.json` 的仓库根目录打开终端。需要 Node.js 20 或更高版本，Windows 默认使用已安装的 Microsoft Edge。验证环境为 Node.js 20.15.0、Edge 159.0.4402.72。页面是随仓库提供的 [HTML 文件](./fixtures/save.html)，无需启动 Web 服务。

```powershell
npm ci
npm test
npm run scan
```

用浏览器打开 `artifacts/save/index.html`。也可查看[首轮存档](./docs/examples/save/report.json)，该存档沿用早期报告格式。两个场景都应为 `ok`。

C 的文字截断样例：`npm run scan -- config/text.json`，打开 `artifacts/text/index.html`。预期 `#truncate`、`#cut` 两条 error，`#ellipsis` 与 `#clamp` 为设计允许的 info，`#scroll` 不报。规则边界与报告字段见 [C 的设计与交接](./docs/C-设计与交接.md)。

| 场景 | 实际视口宽度 | 保存按钮 | 触控问题 | 原始采集 | 截图 |
| --- | ---: | --- | ---: | --- | --- |
| save-narrow | 599 CSS px | 32 × 44 | 1 | [JSON](./docs/examples/save/captures/save-narrow.json) | [PNG](./docs/examples/save/screenshots/save-narrow.png) |
| save-wide | 601 CSS px | 48 × 44 | 0 | [JSON](./docs/examples/save/captures/save-wide.json) | [PNG](./docs/examples/save/screenshots/save-wide.png) |

### 验收四条规则

从 ZIP 复现时，先进入解压后的 `hongmeng` 目录，按上文安装依赖。以下命令直接使用仓库内的[公共演示页](./demo/index.html)。

```powershell
npm run test:all
npm run acceptance
npm run evaluate
npm run benchmark
```

- `test:all` 运行基础检查及全部 **58 项**自动化测试，包括打开离线报告、筛选遮挡问题、核对窄屏截图、评估器校准及双轮独立样本一致性断言。
- `acceptance` 运行 7 批、13 个场景。它核对四规则全启用、分别停用触控或遮挡、加载失败后续跑、两种错误阈值和允许指定遮挡层。脚本会检查故意触发的失败，最终以 `artifacts/acceptance/summary.json` 的 `passed` 为准。
- `evaluate` 运行成员 D 的 4 场景、48 条独立人工标签五轮评估，输出分规则 TP/FP/FN/TN、误报占比（13.04%）、漏报率（4.76%）、纯图形回归验证与五轮分段耗时。查看 `artifacts/evaluation/summary.json` 或[评估归档](./docs/examples/evaluation/summary.json)。
- `benchmark` 交替运行 5 轮串行和 5 轮双并发，逐批核对四条规则、场景顺序和测量值。查看 `artifacts/benchmark/summary.json` 或[本轮性能记录](./docs/examples/benchmark.json)。要另存一轮结果，可运行 `npm run benchmark -- artifacts/benchmark-02`。

**直接看报告**　解压后双击 `docs/examples/acceptance/full/index.html`，保留同级的截图和采集目录。在规则筛选框中选择 `unexpected-overlap`，应有 3 个场景命中 `#overlap-defect`。取消筛选后，4 个场景共 12 条问题，纯正常页为 0 条。只重跑这一批可用 `npm run scan -- config/demo.json`，然后查看 `artifacts/demo/index.html`。

[联调验收记录](./docs/A-联调验收.md)列出七批结果和 D 的复现步骤。另见[四规则归档摘要](./docs/examples/acceptance/summary.json)与[完整报告数据](./docs/examples/acceptance/full/report.json)。

### 进阶复现与交接

- `npm run test:driver` 在真实浏览器验证断点、截图、选择器、命中点、容器裁切、文本度量、等待及故障恢复。原来的 `npm test` 仅验证模拟输入。
- `npm run test:rules` 验证插件注册、启停、单规则错误隔离、B 的 `layout-overflow` / `unexpected-overlap`，以及 C 的触控/文字规则与报告；`npm run scan -- config/layout.json` 运行布局溢出的三个场景（缺陷 1 条、右边缘对齐 0 条、允许横向滚动 0 条）。说明与字段见 [B 的插件与布局规则](./docs/B-插件与布局规则.md) 与 [C 的设计与交接](./docs/C-设计与交接.md)。
- `npm run scan -- config/overlap.json` 运行设计允许的模态弹层样例：弹层覆盖背景按钮，但 `unexpected-overlap.allowedOccluders` 声明 `#modal-layer` 后不计为问题。`config/demo.json` 的异常组会同时报出 `unexpected-overlap:#overlap-defect`（`#cover` 拦截全部 5 个采样点），正常 `#overlap-normal` 为零条。
- `npm run route-compare` 运行 B 的 DOM 度量 / 最小像素基线预实验（`config/route.json`、`fixtures/route-compare.html`），结果在 `artifacts/route/summary.json`；方法、阈值与数据见 [B 的技术路线对照](./docs/B-技术路线对照.md)，归档在 [docs/examples/route](./docs/examples/route/summary.json)。
- `npm run scan -- config/recovery.json` 在 600 CSS px、DPR 2 下运行四个场景。第二项故意等待不存在的 `#missing`，应显示 `failed`，其后滚动和延迟按钮场景仍应成功。查看 `artifacts/recovery/index.html` 或[首轮存档](./docs/examples/recovery/report.json)。此批次按设计返回退出码 1。
- 自定义运行示例为 `npm run scan -- config/save.json artifacts/trial-01`。使用独立目录保留每轮证据。同名输出会更新，以该轮的 `report.json` 为准。退出码 0 表示完整执行，1 表示一个或多个场景失败或部分失败，2 表示配置、启动或导出出错。
- Windows 下没有 Edge 时，可先运行 `npx playwright-core install chromium`，在 PowerShell 设置 `$env:P04_BROWSER = "chromium"` 再启动。macOS 或 Linux 默认使用 Playwright Chromium，首次运行前执行相同的安装命令。已安装 Chrome 时也可选 `chrome`。

### 换成自己的页面

复制 [config/save.json](./config/save.json)，用 `defaults` 写共用值，由 `scenarios` 中的同名字段覆盖。每个 `id` 必须唯一。需要并行运行时，在 JSON 最外层与 `scenarios` 同级添加 `"concurrency": 2`。可填 1 至 4 的整数，默认 1。每个场景使用独立浏览器上下文，结果始终按配置顺序输出。页面 `url` 使用相对仓库根目录的 HTML 路径，或已启动的 HTTP(S) 页面地址。仅扫描你有权测试的页面，发布前检查截图和配置中是否含有私人信息。

| 字段 | 含义 |
| --- | --- |
| `viewport.width/height`、`scroll.x/y` | 请求视口和滚动位置，单位 CSS px。采集文件里同名顶层字段为实测值 |
| `waitFor`、`selectors` | 等待可见的目标与需要采集的候选元素，两者都是 CSS 选择器。可用逗号选择多个候选 |
| `stableMs`、`timeoutMs` | 目标和候选矩形连续不变的时长，以及从打开场景到取得截图的总时限，单位 ms |
| `deviceScaleFactor` | 请求设备像素比。PNG 固定使用视口 CSS 像素，滚动后无需再次加上滚动量 |
| `config["small-touch-target"]` | 用 `enabled` 启停规则，`minSize` 设宽高阈值，单位 CSS px |
| `config["layout-overflow"]` | 用 `enabled` 启停规则，`tolerance` 设容差（CSS px，默认 0）；按直接父容器四边判溢出，可滚动轴按约定不报 |
| `config["unexpected-overlap"]` | 用 `enabled` 启停规则，`allowedOccluders` 声明设计允许的遮挡层（命中选择器或祖先 id 前缀），`minBlockedRatio` 为 0–1 的采样占比阈值（默认 0） |
| `config["unexpected-text-truncation"]` | 用 `enabled` 启停规则，`tolerance` 设溢出容差（CSS px，默认 1），`includeInfo` 默认 true：设计允许的省略（ellipsis/line-clamp）输出 info 并折叠显示 |

若未检出问题，先核对 `status`、规则开关、`captures/<id>.json` 中实际选到的元素和视口。若等待超时，检查 CSS 选择器、网络和动画。若截图错位，核对场景 ID、PNG 尺寸、滚动和页面缩放。批次 JSON、页面快照与相对路径截图可整目录交接，详见 [A 的设计与接口说明](./docs/A-设计与交接.md)。

## 小组计划

| 你想了解什么 | 从哪里开始 |
| --- | --- |
| 项目解决什么问题、为什么使用 DOM 度量 | [项目简介](./P04项目简介.md) |
| 要做哪些功能、怎样在本地跑通一条问题 | [任务需求与上手指南](./P04项目任务需求与上手指南.md) |
| 今天交给谁、哪天联调 | [一周分工表](./P04项目分工方案.md) |
| 采用什么接口、怎样评估、如何提交 | [详细分工计划书](./P04详细分工计划书.md) |
| 插件怎样注册、如何隔离单规则错误、溢出怎么判 | [B 的插件与布局规则](./docs/B-插件与布局规则.md) |
| B 的设计文档供稿（模板 2.2、2.4—2.6） | [B 设计文档 2.4—2.6](./docs/B-设计文档-2.4-2.6.md) |
| DOM 度量 vs 最小像素基线的实测与选型 | [B 技术路线对照](./docs/B-技术路线对照.md) |
| 答辩演示 | [答辩稿](./docs/P04答辩PPT.pptx)、[PDF](./docs/P04答辩PPT.pdf)、[演示视频](./docs/演示视频.mp4) |
| 触控/文字规则与正式报告接口 | [C 的设计与交接](./docs/C-设计与交接.md) |
| C 负责的设计文档 2.4—2.7 与 UI 截图 | [C 设计文档 2.4—2.7](./docs/C-设计文档-2.4-2.7.md)（Word 版同目录 `.docx`） |
| D 的独立标注评估、纯图形回归与鸿蒙源码逐跳锚点 | [D 独立评估与源码追踪](./docs/D-独立评估与源码追踪.md)、[五轮评估数据](./docs/examples/evaluation/summary.json) |

## 开发目录

| 负责人 | 目录 | 用途 |
| --- | --- | --- |
| A | `src/driver/`、`src/scheduler/`、`config/`、`scripts/` | 页面采集、场景调度、联调验收与耗时对照 |
| B | `src/plugins/`、`src/rules/overflow.mjs`、`src/rules/overlap.mjs` | 插件执行、布局溢出和遮挡检测 |
| C | `src/rules/touch.mjs`、`src/rules/text.mjs`、`src/report/` | 触控、文字截断检测和报告生成 |
| D | `tests/cases/`、`tests/labels/`、`tests/evaluation/` | 测试用例、人工标签和评估脚本 |
| 组长 | `demo/` | 公共演示页面 |
| 全组 | `docs/` | 设计文档和各模块说明 |

## 原型的运行方式与接口

在项目根目录运行 `npm test` 或 `node smoke.mjs` 验证核心流程。测试使用模拟采集数据。根入口 `scanner.mjs` 导出 `createScanner`、`touchRule`、`overflowRule` 和 `overlapRule`，默认启用触控、布局溢出和非预期遮挡；正式入口 `scan.mjs` 另外注册 C 的文字截断规则 `textRule`。

驱动接入 createScanner 返回函数的 capture(scenario)，返回 elements 和可选 screenshot。元素提供 selector、interactive、visible、可选 disabled 以及 bounds（CSS 像素的视口坐标和尺寸）。报告接入 report({ runs })，每条运行记录包含 scenario、status，以及 findings 或 error。

规则通过 createScanner([touchRule, otherRule]) 注册。插件提供唯一 id 和 run(context, options)，返回问题数组；执行器为每条问题补 ruleId，单条规则抛错或返回非法结果时记入 ruleErrors 并继续其他规则（runRules 返回 { findings, ruleErrors }）。配置按规则 ID 索引，支持 enabled 和规则参数。触控规则默认采用 44 CSS px 作为可调工程初值，按宽、高任一不足判定，后续需结合样例评估阈值。当前检查输入矩形，实际命中区域由驱动采集质量决定。
