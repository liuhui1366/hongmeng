# P04 驱动与工程集成设计 · 成员 A

本稿对应[详细分工计划书](../P04详细分工计划书.md)第十节。首轮交接覆盖浏览器视口模拟、现有触控规则和联调报告。B、C 的新增规则与正式报告、D 的独立评估、鸿蒙窗口实测分别验收。

## 1.1 背景

同一网页在断点两侧可能呈现不同的点击区域。[保存按钮样例](../fixtures/save.html)以 600 CSS px 为断点。视口从 601 缩至 599 时，按钮依然可见，宽度却从 48 缩至 32。只查页面是否加载成功会漏掉这个变化。

## 1.2 目的

前端开发者可用同一配置复查修改前后的页面。B、C 读取同一份元素数据开发规则与报告，D 根据场景、规则和元素定位核对人工标签。每个人都能从结果追到原始采集值和截图。

## 2.1 总体设计

入口读取页面、视口、等待条件、滚动量和规则配置，逐场景采集，批次结束后统一输出。项目目标包括溢出、非预期遮挡、触控目标过小和非预期文字截断。当前入口只注册 `small-touch-target`。

在仓库根目录按 [README](../README.md) 安装依赖。运行 `npm run scan`，打开 `artifacts/save/index.html`。再运行 `npm run scan -- config/recovery.json`，打开 `artifacts/recovery/index.html`。第二批故意触发一次超时，预期退出码为 1。

| 用例 | 复核步骤 | 验收标准 |
| --- | --- | --- |
| [断点两侧](../config/save.json) | 在[采集样例](examples/save/)中查找 `#save`，对照视口、矩形与 PNG | `save-narrow` 为 32×44，报 1 条。`save-wide` 为 48×44，报 0 条。两次均执行成功 |
| [失败续跑](../config/recovery.json) | 在[批次结果](examples/recovery/)中按配置顺序核对场景 | `missing-target` 等待 `#missing` 超时后，`after-scroll` 和 `delayed` 仍有独立结果 |
| 滚动与延迟 | 同批次比较 `before-scroll` 与 `after-scroll`，再核对 `delayed` | 视口宽 600，按钮宽 48。滚动后矩形 y 减少 100 CSS px。延迟按钮应已结束 40 CSS px 的临时左移 |

## 2.2 实现思路

页面加载后逐帧检查目标可见、候选存在且字体就绪，设置滚动位置并比较矩形。示例稳定期为 180 毫秒，覆盖延迟按钮出现后 80 毫秒的临时位移。截图前后再比一次视口、滚动位置、元素定位、矩形和可见状态，如有变化就在同一超时预算内重试。稳定期后仍可能有异步更新，需根据页面选择就绪条件。

触控规则用 DOM 矩形判断可见、可交互且未禁用的元素，宽高任一小于阈值就报告。默认 44 CSS px 是可调工程初值。截图供复核位置，当前未用像素差异作判定。DOM 矩形无法描述 Canvas 内部绘制的控件。路线对照需由 B、D 固定环境并取得独立标注后量化。

## 2.3 系统结构

### 2.3.1 模块划分

```mermaid
flowchart TB
  cli["scan.mjs · 入口与资源管理"] --> cfg["loadConfig · 校验配置"]
  cli --> scan["createScanner / runScenarios · 顺序调度"]
  subgraph driver["驱动层 · A"]
    cap["capture · 等待与截图"] --> dom["readPage · DOM 度量"]
  end
  subgraph rules["规则层 · B / C"]
    run["runRules · 启停与调用"] --> touch["touchRule.run · 触控尺寸"]
  end
  subgraph report["报告层"]
    evidence["writeEvidence · A 联调输出"]
  end
  scan --> cap
  scan --> run
  scan --> evidence
```

驱动统一坐标和采集时机，规则共享同一张页面快照。扫描器接收插件列表和报告回调，新增规则时按 ID 注册，接入 C 的正式报告时替换回调。调度器无需知道每条规则如何判定。

### 2.3.2 一次窄屏检测的运行时交互

```mermaid
sequenceDiagram
  participant S as runScenarios
  participant A as capture
  participant P as page (Playwright Page)
  participant R as runRules
  participant T as touchRule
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
  R-->>S: 含 ruleId 的 findings
```

### 2.3.3 入口、源码与复现文件

```text
hongmeng/
├─ package.json、package-lock.json
├─ scan.mjs、scanner.mjs、smoke.mjs
├─ config/
│  ├─ save.json
│  └─ recovery.json
├─ fixtures/save.html
├─ src/
│  ├─ driver/     browser.mjs、dom.mjs
│  ├─ scheduler/  config.mjs、run.mjs、evidence.mjs
│  ├─ plugins/    runner.mjs
│  ├─ rules/      touch.mjs、overflow.mjs、overlap.mjs、text.mjs
│  └─ report/     C 的正式报告预留目录
├─ tests/driver/  dom.test.mjs、scan.test.mjs
└─ docs/examples/ save/、recovery/
```

## 2.4 模块功能描述

图中矩形为 JavaScript 函数或闭包，灰底为周边对象。每个场景使用独立页面，批次共享浏览器进程。

```mermaid
flowchart LR
  make["createCapture"] -->|返回| cap["capture"]
  sched["runScenarios"] -->|逐场景| cap
  cap --> page["Playwright Page"]
  page -->|evaluate| dom["readPage"]
  sched -->|传递上下文| rules["runRules"]
  sched -->|批次结束| out["report 回调"]
  classDef external fill:#e5e7eb,color:#111827,stroke:#6b7280
  class page,rules external
```

| 标识 | 类型 | 目的 | 功能 | 处理 |
| --- | --- | --- | --- | --- |
| `loadConfig` | 函数 | 拦截错误输入 | 加载场景与规则配置 | 校验地址、尺寸、超时和场景 ID |
| `capture` | 异步闭包 | 为规则保留可复核输入 | 设置视口、等待、采集与截图 | 记录环境和耗时，成功或失败均清理页面资源 |
| `readPage` | 页内函数 | 统一元素参考系 | 读取实际视口和候选元素 | 以视口左上角为原点返回 CSS 像素矩形 |
| `runScenarios` | 异步函数 | 隔离场景故障 | 运行采集、规则与报告 | 按输入顺序记录结果，失败后继续 |

## 2.5 用例 · 批量检测

```mermaid
sequenceDiagram
  actor U as 开发者
  participant CLI as main (scan.mjs)
  participant S as runScenarios
  participant A as capture
  participant R as runRules
  participant W as report / writeEvidence
  U->>CLI: npm run scan
  CLI->>CLI: loadConfig，launchBrowser，构造 capture 和扫描器
  CLI->>S: scan({ scenarios, capture, config, report })
  loop 每个场景
    S->>A: capture(scenario)
    alt 采集成功
      A-->>S: context
      S->>R: runRules(context, config)
      R-->>S: 问题列表、含规则错误的对象或异常
      S->>S: 记录 ok、partial 或 failed
    else 目标缺失或超时
      A-->>S: 抛出错误
      S->>S: 记录失败，跳过该场景的规则
    end
  end
  S->>W: report({ runs })
  W-->>CLI: 批次结果与证据文件
  CLI->>CLI: 关闭浏览器
```

配置错误在批次开始前处理。只有 `ok` 且 `findings` 为空才表示启用的规则未检出问题。`failed` 表示执行失败，D 统计时应单列。调度器也支持 `partial`，能保留成功结果和 `ruleErrors`，待 B 的执行器提供隔离后的规则错误。全部执行成功返回 0，有场景未完整执行返回 1，配置、启动或导出异常返回 2。

## 2.6 接口描述

批次 JSON 使用 `schemaVersion: 1`。交接时用 `git rev-parse HEAD` 记录代码版本，并附配置及环境。驱动提供的 `capture` 也是调度器调用的接口。

### 2.6.1 调用接口

| 调用方 → 提供方 | 接口及输入 | 返回值与异常 |
| --- | --- | --- |
| 入口 → 配置 | `loadConfig(configPath)`，JSON 路径 | 校验后的运行配置，输入无效则报错 |
| 调度器 → B | `runRules(context, config)`，按规则 ID 配置 | 带 `ruleId` 的数组，现有执行器的异常传回调度器 |
| 调度器 → 联调导出 | `report({ runs })`，有序结果 | 写出 `report.json`、`index.html`，写入异常影响批次导出 |

### 2.6.2 提供接口

| 调用方 → 提供方 | 接口及输入 | 返回值与异常 |
| --- | --- | --- |
| 入口 → 驱动 | `launchBrowser()`、`createCapture(browser, outputDir)` | 浏览器实例和采集函数，启动失败需检查浏览器安装 |
| 调度器 → 驱动 | `capture(scenario)`，含 `id`、`url`、`viewport`、`waitFor`、`selectors`、`timeoutMs`、`stableMs`、`scroll`、`deviceScaleFactor` | 成功返回上下文，失败抛出含 `stage` 和 `timings` 的异常 |
| 入口和测试 → 扫描器 | `createScanner(plugins)`，默认 `[touchRule]` | 返回扫描函数，插件 ID 重复或定义无效时拒绝注册 |

**交接检查。** B、C 从 `captures/<id>.json` 取同一场景。请求值在 `scenario`，实测值见 `viewport`、`scroll`、`devicePixelRatio`、`visualViewport`。元素的 `selector` 对应页面节点，`bounds` 单位为 CSS px。计时单位为毫秒。

| 元素字段 | B、C 如何读取 |
| --- | --- |
| `bounds`、`visibleBounds` | 前者为完整的 `{x, y, width, height}`，后者是与视口及裁切祖先相交的矩形近似，不可见时为 `null`。均以视口左上角为原点 |
| `interactive`、`visible`、`disabled` | 可交互、存在可见矩形、禁用状态。浮层覆盖时 `visible` 仍可能为真 |
| `container` | 直接父元素的选择器、矩形、滚动位置及尺寸样式，无父元素时为 `null` |
| `textMetrics` | 元素自身尺寸样式和 `whiteSpace`、`textOverflow`、`lineClamp`，不含正文。允许省略与否需按设计判断 |
| `hitTests` | 可见区中心和四个象限的 `{x, y, hitSelector, withinTarget}`。命中目标或后代为真。五点采样可能漏掉局部遮挡 |

尺寸样式字段为 `clientWidth`、`clientHeight`、`scrollWidth`、`scrollHeight`、`overflowX` 和 `overflowY`。容器滚动位置为 `scrollLeft`、`scrollTop`。

**截图对齐。** `screenshot` 从导出根目录定位 `screenshots/<id>.png`。按 CSS 像素截取视口，`image.scale` 为 1。恢复样例的设备像素比为 2，600×480 的视口仍导出 600×480 的图。标注原图可直接使用 `bounds`，无需乘设备像素比或添加滚动量。展示时若缩放图片，矩形也按相同比例缩放。

## 3.1 成员贡献

A 负责浏览器驱动、配置、批量调度、联调输出与复现样例。B、C 审阅实际采集字段和规则入口，D 以独立标签复测并汇编证据。接收人确认后再合并任务分支。

## 3.2 困难与思考

排查错位时先比请求与实际视口，再查等待时长、滚动量和图片尺寸。D 固定浏览器版本、页面、配置和规则后，建议保留五轮原始结果，按场景 ID、规则 ID、选择器比较问题集合，分开记录失败次数与成功场景耗时。

| `timings` 字段 | 计时边界（毫秒） |
| --- | --- |
| `loadMs`、`waitMs`、`collectMs` | 上下文与页面加载、稳定等待、读取 DOM。发生重试时累计 |
| `screenshotMs`、`rulesMs` | 截图含几何复核及 PNG 落盘，规则计时覆盖一次场景的规则执行 |
| `totalMs` | 单场景从采集到规则结束，包含清理时间。失败场景计到异常处理结束 |
| `reportMs`、`batchMs` | 前者从进入导出开始，后者从启动浏览器前开始，均计到预览写完，不含最后写入批次 JSON 和关闭浏览器 |

### 首轮浏览器复跑记录

在 Windows 的 Edge 159.0.4402.55、Node.js 20.15.0 环境，按 [save.json](../config/save.json) 连续启动 5 个独立批次。每批均先执行 599 再执行 601，固定窗口高 480、DPR 1、阈值 44 CSS px。可用以下 PowerShell 命令重跑并保留原始文件。

```powershell
foreach ($round in 1..5) {
  node scan.mjs config/save.json "artifacts/round-$round"
  if ($LASTEXITCODE -ne 0) { throw "第 $round 轮未完整执行" }
}
```

[逐轮记录](examples/repeat.csv)共 10 行，每个场景一行。相同轮次的 reportMs 与 batchMs 属于同一个批次，各计一次。5 轮均仅在 save-narrow 的 #save 上触发 small-touch-target，宽高分别固定为 32 × 44 和 48 × 44。批次用时范围 1957–2363 ms，中位数 2037 ms。第一轮附[完整报告](examples/save/report.json)。这些数值只说明当前样例复跑的一致性，尚未覆盖其他页面、运行环境或完整规则集。

## 3.3 参考与鸿蒙交接记录

本项目可直接核对[断点样式](../fixtures/save.html#L18-L19)、[延迟渲染](../fixtures/save.html#L37-L44)、[`browser.mjs:15#waitUntilStable`](../src/driver/browser.mjs#L15)、[`dom.mjs:3#readPage`](../src/driver/dom.mjs#L3)、[`dom.mjs:78#hitTests`](../src/driver/dom.mjs#L78) 和 [`touch.mjs:3#touchRule.run`](../src/rules/touch.mjs#L3)。归档时以重跑所用提交固定这些位置。

当前证据来自桌面浏览器。鸿蒙设备型号、系统版本、窗口能力及源码链路均待 A、D 实测。若设备支持双窗口，可选 [OpenHarmony 窗口管理](https://gitcode.com/openharmony/window_window_manager) 的焦点切换作为追踪对象。

1. A 记录项目提交号、设备或模拟器、系统构建号、浏览器或 Web 组件版本、窗口模式、页面与场景 ID。
2. 在两个可聚焦窗口之间切换，再切回原窗口。保存前后窗口焦点、可用视口、操作时间、日志与截图。无法观察的字段标为待验证。
3. D 依据系统构建号固定对应源码提交，每跳记录「仓库与 commit｜文件:行号#符号名｜下一跳及调用依据｜运行证据或静态阅读」。A 核对系统版本和时间线。源码版本不明时保留现象记录，暂不归因。
