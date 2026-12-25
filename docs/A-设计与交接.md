# P04 驱动与工程集成设计 · 成员 A

本稿对应[详细分工计划书](../P04详细分工计划书.md)第十节。本阶段命令行入口已集成触控、溢出、遮挡、文字截断四条规则和 C 的正式报告。联调证据来自桌面浏览器。D 的独立评估和鸿蒙窗口实测仍待安排。

## 1.1 背景

同一网页在断点两侧可能呈现不同的点击区域。[保存按钮样例](../fixtures/save.html)以 600 CSS px 为断点。视口从 601 缩至 599 时，按钮依然可见，宽度却从 48 缩至 32。只查页面是否加载成功会漏掉这个变化。

## 1.2 目的

前端开发者可用同一配置复查修改前后的页面。B、C 读取同一份元素数据开发规则与报告，D 根据场景、规则和元素定位核对人工标签。每个人都能从结果追到原始采集值和截图。

## 2.1 总体设计

入口读取页面、视口、等待条件、滚动量和规则配置，按场景采集并运行规则，批次结束后统一输出。顶层 `concurrency` 可取 1 至 4 的整数，默认 1。每个场景使用独立的浏览器上下文，并发时报告仍按 `scenarios` 的原顺序排列。

在仓库根目录按 [README](../README.md) 准备环境，运行 `npm ci` 安装依赖。以下命令均从该目录执行。

| 命令 | 查看结果 |
| --- | --- |
| `npm run scan` | 打开 `artifacts/save/index.html`，检查保存按钮断点两侧的触控结果 |
| `npm run scan -- config/demo.json` | 打开 `artifacts/demo/index.html`，核对桌面与窄屏下四条规则的正常与异常样例 |
| `npm run scan -- config/overlap.json` | 打开 `artifacts/overlap/index.html`。此配置只启用遮挡规则，按设计允许 `#modal-layer` 拦截背景按钮的点击 |
| `npm run scan -- config/recovery.json` | 打开 `artifacts/recovery/index.html`，核对目标缺失超时后其余场景是否完成。此批预期退出码为 1 |
| `npm run acceptance` | 复核四规则全启用、单项停用、页面加载失败、单规则异常和允许遮挡。见[本阶段验收记录](./A-联调验收.md)与[归档摘要](./examples/acceptance/summary.json) |
| `npm run benchmark` | 在同一份演示配置上比较串行与双并发，见[逐轮记录](./examples/benchmark.json) |

下表沿用[首轮提交](https://github.com/liuhui1366/hongmeng/commit/cca4ac506c7a7bb522b0c76b1e89a8672eb67371)的触控与驱动样例。历史报告保留原格式，本阶段复跑以 `artifacts/` 下的正式报告为准。

| 用例 | 复核步骤 | 验收标准 |
| --- | --- | --- |
| [断点两侧](../config/save.json) | 在[采集样例](examples/save/)中查找 `#save`，对照视口、矩形与 PNG | `save-narrow` 为 32×44，报 1 条。`save-wide` 为 48×44，报 0 条。两次均执行成功 |
| [失败续跑](../config/recovery.json) | 在[批次结果](examples/recovery/)中按配置顺序核对场景 | `missing-target` 等待 `#missing` 超时后，`after-scroll` 和 `delayed` 仍有独立结果 |
| 滚动与延迟 | 同批次比较 `before-scroll` 与 `after-scroll`，再核对 `delayed` | 视口宽 600，按钮宽 48。滚动后矩形 y 减少 100 CSS px。延迟按钮应已结束 40 CSS px 的临时左移 |

## 2.2 实现思路

页面加载后逐帧检查目标可见、候选存在且字体就绪，设置滚动位置并比较矩形。示例稳定期为 180 毫秒，覆盖延迟按钮出现后 80 毫秒的临时位移。截图前后再比一次视口、滚动位置、元素定位、矩形和可见状态，如有变化就在同一超时预算内重试。稳定期后仍可能有异步更新，需根据页面选择就绪条件。

四个插件按入口注册顺序读取同一场景的 DOM 快照。未显式停用的已注册规则默认执行。

| 规则与维护人 | 判定依据和边界 |
| --- | --- |
| [触控目标过小](../src/rules/touch.mjs) · C · `small-touch-target` | 可见、可交互且未禁用的元素，宽高任一低于 `minSize` 即报告。默认 44 CSS px 是可调工程初值 |
| [布局溢出](../src/rules/overflow.mjs) · B · `layout-overflow` | 比较元素与直接父容器四边，越界超过容差时记录方向与距离。对允许且实际可滚动的轴免报，默认容差为 0 CSS px |
| [非预期遮挡](../src/rules/overlap.mjs) · B · `unexpected-overlap` | 对可见、可交互、未禁用且能接收指针的目标，检查采样点实际命中的对象。至少有一个点被未许可的外部元素拦截，且拦截比例达到 `minBlockedRatio` 时报告 |
| [非预期文字截断](../src/rules/text.mjs) · C · `unexpected-text-truncation` | 依据自身内容与可见尺寸之差及 `hidden`、`clip` 样式判断，默认容差为 1 CSS px。符合主动省略条件时默认返回 `level: 'info'` |

**如何判读遮挡。** 驱动通过 `document.elementFromPoint` 记录目标可见区中心和四个象限的命中对象。命中目标或其后代时视为正常。配置中的 `allowedOccluders` 默认是空数组，许可项按 `hitSelector` 的精确字符串或祖先路径前缀匹配。`blockedRatio` 等于未许可拦截点数除以总采样点数，阈值 `minBlockedRatio` 取 0 至 1，默认 0。矩形交集仅表示可能受影响的区域。点数比例不能换算成实际遮挡面积，采样点之间的遮挡也可能漏检。

**适用边界。** 文字规则读取 `hasText` 与 `textMetrics`（提交 `876af5c` 起已通过 `hasText === false` 排除无文字纯图形容器），当前仅判定元素自身裁切，尚未直接使用 `clippedBy` 判定跨层祖先裁剪。DOM 矩形无法描述 Canvas 内部绘制的控件。常规检测用截图复核位置，像素差异仅用于 B 的[技术路线对照](./B-技术路线对照.md)。可运行 `npm run route-compare` 重现自建样例实验，见[对照记录](./examples/route/summary.json)。D 已在独立标签集上完成误报与漏报评估，见 [D 的独立评估与源码追踪](./D-独立评估与源码追踪.md)。

## 2.3 系统结构

### 2.3.1 模块划分

```mermaid
flowchart TB
  cli["scan.mjs · 入口与资源管理"] --> cfg["loadConfig · 校验配置"]
  cli --> scan["createScanner / runScenarios · 并发上限与有序汇总"]
  subgraph driver["驱动层 · A"]
    cap["capture · 等待与截图"] --> dom["readPage · DOM 度量"]
  end
  subgraph rules["规则层 · B / C"]
    run["runRules · 启停与错误隔离"] --> touch["touchRule.run · 触控尺寸"]
    run --> overflow["overflowRule.run · 布局溢出"]
    run --> overlap["overlapRule.run · 非预期遮挡"]
    run --> text["textRule.run · 文字截断"]
  end
  subgraph report["报告层 · C"]
    write["writeReport · HTML 与 JSON"]
  end
  scan --> cap
  scan --> run
  scan --> write
```

驱动统一坐标和采集时机，规则共享同一张页面快照。扫描器接收插件列表和报告回调，调度器无需知道每条规则如何判定。B 的遮挡规则仅依赖已采集的命中点及几何信息，无需再次打开页面。C 的 `writeReport` 负责汇总、筛选界面和截图标注。

### 2.3.2 一次窄屏检测的运行时交互

```mermaid
sequenceDiagram
  participant S as runScenarios
  participant A as capture
  participant P as page (Playwright Page)
  participant R as runRules
  participant T as touchRule
  participant O as overflowRule
  participant H as overlapRule
  participant X as textRule
  participant W as writeReport
  S->>A: 请求 599 CSS px 视口
  A->>P: 加载页面，等待 #save 布局稳定
  A->>P: evaluate(readPage, { selectors })
  P-->>A: 实际视口、滚动量和 32×44 的元素矩形
  A->>P: screenshot()
  P-->>A: 视口 PNG
  A->>P: 再次调用 readPage 核对几何数据
  P-->>A: 几何数据与截图前一致
  A-->>S: 采集上下文和截图引用
  S->>R: runRules(context, config)
  R->>T: run(context, options)
  T-->>R: 一条触控问题
  R->>O: run(context, options)
  O-->>R: 无溢出问题
  R->>H: run(context, options)
  H-->>R: 保存按钮未被外部元素拦截
  R->>X: run(context, options)
  X-->>R: 无文字截断问题
  R-->>S: findings 和 ruleErrors
  S->>W: 全批完成后通过报告回调导出有序结果
  W-->>S: 汇总结果和证据路径
```

### 2.3.3 入口、源码与复现文件

```text
hongmeng/
├─ package.json、package-lock.json
├─ scan.mjs、scanner.mjs、smoke.mjs
├─ config/       save.json、recovery.json、demo.json、layout.json、overlap.json、text.json、route.json
├─ demo/         index.html、README.md
├─ fixtures/
│  ├─ save.html、text.html、overlap-modal.html、route-compare.html
│  └─ layout-overflow-defect.html、layout-overflow-scroll.html
├─ scripts/      acceptance.mjs、benchmark.mjs、route-compare.mjs
├─ src/
│  ├─ driver/     browser.mjs、dom.mjs
│  ├─ scheduler/  config.mjs、run.mjs、evidence.mjs（首轮导出，当前入口不调用）
│  ├─ plugins/    runner.mjs
│  ├─ rules/      touch.mjs、overflow.mjs、overlap.mjs、text.mjs
│  └─ report/     report.mjs
├─ tests/
│  ├─ demo.test.mjs
│  ├─ driver/    dom.test.mjs、scan.test.mjs
│  ├─ plugins/   runner.test.mjs
│  ├─ rules/
│  │  ├─ overflow.test.mjs、overflow.browser.test.mjs
│  │  ├─ overlap.test.mjs、overlap.browser.test.mjs
│  │  └─ text.test.mjs、touch.test.mjs
│  └─ report/    report.test.mjs
└─ docs/
   ├─ A-设计与交接.md、A-联调验收.md
   └─ examples/
      ├─ save/、recovery/、layout/、route/、repeat.csv、benchmark.json
      └─ acceptance/  summary.json 和各批配置、报告、采集 JSON、截图
```

## 2.4 模块功能描述

图中矩形为 JavaScript 函数或浏览器对象，灰底为驱动与调度之外的依赖。每个场景使用独立上下文和页面，批次共享浏览器进程。

```mermaid
flowchart LR
  make["createCapture"] -->|返回| cap["capture"]
  sched["runScenarios"] -->|限制并发场景数| cap
  cap --> ctx["Playwright BrowserContext"]
  ctx --> page["Playwright Page"]
  page -->|evaluate| dom["readPage"]
  sched -->|传递上下文| rules["runRules"]
  sched -->|批次结束| out["report 回调 / writeReport"]
  classDef external fill:#e5e7eb,color:#111827,stroke:#6b7280
  class ctx,page,rules,out external
```

| 标识 | 类型 | 目的 | 功能 | 处理 |
| --- | --- | --- | --- | --- |
| `loadConfig` | 函数 | 拦截错误输入 | 加载场景与规则配置 | 校验地址、尺寸、超时、并发数和场景 ID |
| `capture` | 异步闭包 | 为规则保留可复核输入 | 设置视口、等待、采集与截图 | 记录环境和耗时，成功或失败均清理页面资源 |
| `readPage` | 页内函数 | 统一元素参考系 | 读取实际视口和候选元素 | 以视口左上角为原点返回 CSS 像素矩形 |
| `runScenarios` | 异步函数 | 隔离场景故障 | 调度采集、规则与报告 | 按并发上限执行，单场景失败不阻断其他场景。全部完成后按输入顺序汇总 |

## 2.5 用例 · 批量检测

```mermaid
flowchart LR
  user["开发者"] --> batch(["批量检测网页"])
  batch -->|输出| files["HTML、JSON 和视口截图"]
```

下图展示批量检测中每个场景的调用与返回。并发时不同场景的执行可交错，报告回调只在批次结束时调用一次。

```mermaid
sequenceDiagram
  actor U as 开发者
  participant CLI as main (scan.mjs)
  participant S as runScenarios
  participant A as capture
  participant R as runRules
  participant W as report / writeReport
  U->>CLI: npm run scan
  CLI->>CLI: loadConfig，launchBrowser，构造 capture 和四规则扫描器
  CLI->>S: scan({ scenarios, concurrency, capture, config, report })
  loop 每个场景，受 concurrency 限制
    S->>A: capture(scenario)
    alt 采集成功
      A-->>S: context
      S->>R: runRules(context, config)
      R-->>S: findings 和 ruleErrors
      alt 存在规则错误
        S->>S: 记录 partial，保留成功规则结果
      else 启用的规则均执行成功
        S->>S: 记录 ok
      end
    else 页面加载失败或等待超时
      A-->>S: 抛出含 stage 和 timings 的错误
      S->>S: 记录失败，跳过该场景的规则
    end
  end
  S->>W: report({ runs })，按配置顺序传入
  W-->>S: 批次结果和证据路径
  S-->>CLI: 返回结果或抛出导出异常
  CLI->>CLI: 关闭浏览器
  CLI-->>U: 报告路径或错误提示、退出码
```

配置错误在批次开始前处理。运行结束先查状态，再数问题。

| 状态 | 如何解释 |
| --- | --- |
| `ok` | 场景执行成功。查看规则开关和 `findings`，其中 `level: 'info'` 是允许省略的信息，不计入问题数。无问题也可能是规则被停用 |
| `partial` | B 的执行器将单条规则的错误写到 `ruleErrors`，其他规则继续运行。D 只对已完成的规则核对结果 |
| `failed` | 场景失败，查看 `stage` 与 `error`。采集失败时跳过规则，D 单列此场景 |

`npm run scan` 在全部场景执行成功时返回 0，即使检测到了问题。有场景未完整执行返回 1，配置、启动或导出异常返回 2。

## 2.6 接口描述

批次 JSON 使用 `schemaVersion: 1`。交接时用 `git rev-parse HEAD` 记录代码版本，并附配置及环境。运行 `npm test` 核对原型行为，`npm run test:driver` 核对浏览器与正式报告的联调，`npm run test:rules` 核对插件、规则和报告。要一次执行冒烟检查和全部自动化测试，可用 `npm run test:all`。

### 2.6.1 调用接口

| 调用方 → 提供方 | 接口及输入 | 返回值与异常 |
| --- | --- | --- |
| 入口 → 配置 | `loadConfig(configPath)`，JSON 路径 | 校验后的运行配置，输入无效则报错 |
| 调度器 → B | `runRules(context, config)`，按规则 ID 配置 | 返回 `{ findings, ruleErrors }`。问题和规则错误都包含 `ruleId`，停用的规则不执行 |
| 调度器 → C | `report({ runs })` 调用 `writeReport({ runs, config, outputDir, started })`，传入有序结果、注册规则配置、输出目录和批次起始时间 | 写出 `report.json`、`index.html` 和采集 JSON，返回含 `summary`、`runs`、`timings` 的结果。写入异常影响批次导出 |

### 2.6.2 提供接口

| 调用方 → 提供方 | 接口及输入 | 返回值与异常 |
| --- | --- | --- |
| 入口 → 驱动 | `launchBrowser()`、`createCapture(browser, outputDir)` | 浏览器实例和采集函数，启动失败需检查浏览器安装 |
| 调度器 → 驱动 | `capture(scenario)`，含 `id`、`url`、`viewport`、`waitFor`、`selectors`、`timeoutMs`、`stableMs`、`scroll`、`deviceScaleFactor` | 成功返回上下文，失败抛出含 `stage` 和 `timings` 的异常 |
| 入口和测试 → 扫描器 | [`createScanner(plugins)`](../scanner.mjs) 无参默认 `[touchRule, overflowRule, overlapRule]`。[命令行入口](../scan.mjs) 显式传入 `[touchRule, overflowRule, overlapRule, textRule]` | 返回扫描函数，插件 ID 重复或定义无效时拒绝注册 |
| 入口 → 调度器 | `scan({ scenarios, concurrency, capture, config, report })`，批次级 `concurrency` 默认 1 | 返回报告回调的结果。省略回调时返回 `{ runs }` |

**交接检查。** B、C 从 `captures/<id>.json` 取同一场景。请求值在 `scenario`，实测值见 `viewport`、`scroll`、`devicePixelRatio`、`visualViewport`。元素的 `selector` 对应页面节点，`bounds` 单位为 CSS px。计时单位为毫秒。

| 元素字段 | B、C 如何读取 |
| --- | --- |
| `bounds`、`visibleBounds` | 前者为完整的 `{x, y, width, height}`，后者是与视口及裁切祖先相交的矩形近似，不可见时为 `null`。均以视口左上角为原点 |
| `interactive`、`visible`、`disabled` | 可交互、存在可见矩形、禁用状态。浮层覆盖时 `visible` 仍可能为真 |
| `container`、`ancestors` | 前者记录直接父元素的选择器、矩形、滚动位置及尺寸样式，无父元素时为 `null`。后者从直接父元素向外记录每层的 `selector`、`bounds`、`overflowX` 和 `overflowY` |
| `clippedBy`、`scrollContainer` | 前者记录实际裁剪目标的最近祖先 `{selector, bounds}`，单纯超出视口不会产生该记录。后者记录最近的可滚动容器，要求某轴为 `auto`、`scroll` 或兼容值 `overlay`，且该轴内容尺寸超过可见尺寸。找不到对应祖先时各自为 `null` |
| `hasText`、`textMetrics` | `hasText` 以布尔值表示是否找到可见的非空白文本节点，跳过脚本、样式、文本框和下拉框等。后者记录自身尺寸样式和 `whiteSpace`、`textOverflow`、`lineClamp`。采集数据不存正文，截图仍可能显示页面内容 |
| `display`、`fontSize`、`lineHeight`、`pointerEvents` | 浏览器计算后的样式字符串，保留 CSS 单位或关键字 |
| `hitTests` | 可见区中心和四个象限的 `{x, y, hitSelector, hitBounds, withinTarget}`。命中目标或后代时 `withinTarget` 为真。`hitBounds` 给出命中对象的位置，五点采样可能漏掉局部遮挡 |

尺寸样式字段为 `clientWidth`、`clientHeight`、`scrollWidth`、`scrollHeight`、`overflowX` 和 `overflowY`。容器滚动位置为 `scrollLeft`、`scrollTop`。

**截图对齐。** `screenshot` 从导出根目录定位 `screenshots/<id>.png`。按 CSS 像素截取视口，`image.scale` 为 1。恢复样例的设备像素比为 2，600×480 的视口仍导出 600×480 的图。标注原图可直接使用 `bounds`，无需乘设备像素比或添加滚动量。展示时若缩放图片，矩形也按相同比例缩放。

## 3.1 成员贡献

A 负责浏览器驱动、配置、并发调度、四规则集成和验收样例。B 提供[插件执行器、溢出与遮挡规则](./B-插件与布局规则.md)，C 提供[触控、文字规则与正式报告](./C-设计与交接.md)。D 负责独立标注、复测和汇编证据。

### 交给 D 的复核步骤

1. 固定提交号、浏览器版本、视口和规则配置。在查看输出前人工标注[演示页面](../demo/index.html)的正常与异常元素。记录场景 ID、规则 ID、目标选择器、是否应报和依据。遮挡样例还要记录预期遮挡方和允许例外。
2. 重跑 `npm run acceptance`，对照[全启用配置](./examples/acceptance/full/config.json)和[批次报告](./examples/acceptance/full/report.json)。先核对 `runs[].status`、`ruleErrors` 和开关。执行失败、停用和未执行的规则单列，`level: 'info'` 单列为设计允许信息。
3. 用 `scenario.id`、`finding.ruleId`、`finding.selector` 匹配人工标签。每个标签与预测最多匹配一次。对于同一目标被多个对象拦截的情况，再核对 `finding.measured.occluders[].selector`，并保留重复报警记录。
4. 以 `defect-only` 为例，在[原始采集](./examples/acceptance/full/captures/defect-only.json)中查找 `#overlap-defect`，把 `hitTests` 与报告中的 `measured.affectedPoints`、`measured.occluders` 及[场景截图](./examples/acceptance/full/screenshots/defect-only.png)对照。再查看 `overlap-allowed`，确认同一浮层被明确允许后仅消除遮挡报警。

交接时保留完整导出目录、独立标签和复测记录。相同缺陷可在不同视口多次出现，报告问题总数不能直接用作准确率。

## 3.2 困难与思考

排查错位时先比请求与实际视口，再查等待时长、滚动量和图片尺寸。D 固定浏览器版本、页面、配置和规则后，建议保留五轮原始结果，按场景 ID、规则 ID、选择器比较问题集合，分开记录失败次数与成功场景耗时。

| `timings` 字段 | 计时边界（毫秒） |
| --- | --- |
| `loadMs`、`waitMs`、`collectMs` | 上下文与页面加载、稳定等待、读取 DOM。发生重试时累计 |
| `screenshotMs`、`rulesMs` | 截图含几何复核及 PNG 落盘，规则计时覆盖一次场景的规则执行 |
| `totalMs` | 单场景从采集到规则结束，包含清理时间。失败场景计到异常处理结束 |
| `reportMs`、`batchMs` | 前者从进入报告回调开始，后者从启动浏览器前开始，均计到 HTML 写完，不含最后写入批次 JSON 和关闭浏览器 |

### 本阶段联调与调度对照

`npm run acceptance` 调用真实命令行入口，默认在 `artifacts/acceptance/` 生成以下各批配置与报告。先检查 `summary.json` 的 `passed`，再按批次核对单个场景。仓库中的[归档摘要](./examples/acceptance/summary.json)可用于复测对照。

| 批次 | 检查条件 | 预期结果 |
| --- | --- | --- |
| `full` | 启用全部四条规则 | 正常组无问题。异常组分别定位到 `#touch-defect`、`#overflow-defect`、`#overlap-defect` 和 `#text-defect` |
| `touch-off` | 仅关闭触控检测 | 异常组保留溢出、遮挡和文字截断问题 |
| `overlap-off` | 仅关闭遮挡检测 | 异常组保留触控、溢出和文字截断问题 |
| `load-failure` | 先加载不存在的页面 | 首个场景在 `load` 阶段失败，后续异常组仍完成 |
| `rule-error` | 将触控阈值 `minSize` 设为 0 | 场景为 `partial`，触控错误可见，其余三条规则的结果保留 |
| `overlap-error` | 将遮挡阈值 `minBlockedRatio` 设为 2，超出允许范围 | 场景为 `partial`，`ruleErrors` 指向遮挡规则，保留触控、溢出和文字截断结果 |
| `overlap-allowed` | 在异常页的 `allowedOccluders` 中加入 `#cover` | 遮挡规则仍启用，浮层的拦截被允许。场景为 `ok`，保留触控、溢出和文字截断问题 |

`load-failure`、`rule-error` 和 `overlap-error` 的扫描子进程预期退出码为 1，其余批次为 0。这样可以分别验证失败续跑、单规则隔离和允许例外。`overlap-off` 与 `overlap-allowed` 在异常组得到相同的问题集合，复核时需通过 `config` 区分停用和允许遮挡。

`npm run benchmark` 用同一份 [demo.json](../config/demo.json) 对照串行和并发 2 的场景结果与批次用时。并发场景可能同时运行，应直接比较 `batchMs`，避免把场景耗时相加。具体环境、结果与适用范围见 [A 的联调验收记录](./A-联调验收.md)和[基准数据](./examples/benchmark.json)。这项工程验证不代替 D 的独立标注评估。

### 首轮浏览器复跑记录

首轮版本 `cca4ac5` 在 Windows 的 Edge 159.0.4402.55、Node.js 20.15.0 环境中，按 [save.json](../config/save.json) 连续启动 5 个独立批次。每批均先执行 599 再执行 601，固定窗口高 480、DPR 1、阈值 44 CSS px。以下 PowerShell 命令保留每轮文件。在当前版本执行会使用四条规则和正式报告，不能与首轮触控单规则耗时直接比较。

```powershell
foreach ($round in 1..5) {
  node scan.mjs config/save.json "artifacts/round-$round"
  if ($LASTEXITCODE -ne 0) { throw "第 $round 轮未完整执行" }
}
```

[逐轮记录](examples/repeat.csv)共 10 行，每个场景一行。相同轮次的 `reportMs` 与 `batchMs` 属于同一个批次，各计一次。5 轮均仅在 `save-narrow` 的 `#save` 上触发 `small-touch-target`，窄屏与宽屏的按钮尺寸分别固定为 32 × 44 和 48 × 44。批次用时范围 1957–2363 ms，中位数 2037 ms。第一轮附[完整报告](examples/save/report.json)。这些数值仅说明首轮触控样例复跑的一致性。

## 3.3 参考与鸿蒙交接记录

本项目可直接核对[断点样式](../fixtures/save.html#L18-L19)、[延迟渲染](../fixtures/save.html#L37-L44)、[场景调度](../src/scheduler/run.mjs#L3)、[稳定等待](../src/driver/browser.mjs#L15)、[页面采集](../src/driver/dom.mjs#L3)、[裁剪与滚动祖先](../src/driver/dom.mjs#L72)、[命中采样](../src/driver/dom.mjs#L120)、[插件执行](../src/plugins/runner.mjs#L21)、[遮挡判定](../src/rules/overlap.mjs#L52)和[报告导出](../src/report/report.mjs#L320)。归档时以重跑所用提交固定这些位置。

当前证据来自桌面浏览器。鸿蒙设备型号、系统版本、窗口能力及源码链路均待 A、D 实测。若设备支持双窗口，可选 [OpenHarmony 窗口管理](https://gitcode.com/openharmony/window_window_manager) 的焦点切换作为追踪对象。

1. A 记录项目提交号、设备或模拟器、系统构建号、浏览器或 Web 组件版本、窗口模式、页面与场景 ID。
2. 在两个可聚焦窗口之间切换，再切回原窗口。保存前后窗口焦点、可用视口、操作时间、日志与截图。无法观察的字段标为待验证。
3. D 依据系统构建号固定对应源码提交，每跳记录「仓库与 commit｜文件:行号#符号名｜下一跳及调用依据｜运行证据或静态阅读」。A 核对系统版本和时间线。源码版本不明时保留现象记录，暂不归因。
