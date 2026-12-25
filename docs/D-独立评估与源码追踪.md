# P04 独立标注评估、回归复测与源码锚点证据 · 成员 D

本稿对应[详细分工计划书](../P04详细分工计划书.md)第七节、第十节（2.2 实测选型、2.4 D 评估模块、3.2 困难与思考、3.3 参考与源码锚点）及第十一节评审验收标准。所有指标均由仓库内独立测试样例集、预先编写的人工标签与自动化评估脚本真实运行得出，支持一条命令完整复算。

## 1. 复现命令与产物位置

在仓库根目录（或解压后的工程包 `hongmeng` 目录）执行：

```powershell
npm ci
npm run evaluate
npm run test:all
```

| 类别 | 路径 | 说明 |
| --- | --- | --- |
| 独立测试网页 | [`tests/cases/portal.html`](../tests/cases/portal.html)、[`tests/cases/boundaries.html`](../tests/cases/boundaries.html) | 独立于 `demo/` 与 `fixtures/` 的多端响应式门户页及规则边界压力页 |
| 独立扫描配置 | [`tests/cases/evaluation.config.json`](../tests/cases/evaluation.config.json) | 覆盖桌面 `1280×900`、分屏 `760×1050`、手机窄屏 `375×1350`（DPR 2）与边界集 `420×1450` |
| 人工标签集 | [`tests/labels/ground-truth.json`](../tests/labels/ground-truth.json) | 48 条预先标注的真值（每条规则 12 条：含正例、正常反例、设计豁免、回归与已知局限边界） |
| 自动评估脚本 | [`tests/evaluation/evaluate.mjs`](../tests/evaluation/evaluate.mjs) | 一对一匹配、分规则误差统计、纯图形回归校验与五轮一致性/分段耗时评估 |
| 评估单测与集成测试 | [`tests/evaluation/evaluate.test.mjs`](../tests/evaluation/evaluate.test.mjs) | 手算校准用例（命中/误报/漏报/重复/info/失败隔离）及双轮真实浏览器一致性断言 |
| 归档实测证据 | [`docs/examples/evaluation/summary.json`](./examples/evaluation/summary.json)、[`round-1/`](./examples/evaluation/round-1/index.html) | 五轮完整统计摘要与首轮离线 HTML 报告、采集快照及视口截图 |

验证环境：Windows（`win32`）、Node.js `v24.18.0`、Microsoft Edge `155.0.4283.45`、Playwright Core `1.66.1`。

---

## 2. 评估口径与指标定义

1. **独立标注原则**：在查看扫描输出前，依据页面 CSS 媒体查询断点（`900 CSS px`、`480 CSS px`）、控件实际可点击热区及视觉可读性预先填写 `expected`（是否应报 `error`）与判定理由 `rationale`。
2. **一对一匹配规则**（`tests/evaluation/evaluate.mjs:31#evaluateReport`）：
   - 按 `scenarioId + ruleId + selector` 三元组匹配；遮挡规则同时校验实际命中的 `measured.occluders[].selector` 是否包含预期遮挡方 `expectedOccluders`。
   - 每条人工标签与每条 `error` 级预测最多匹配一次；同一三元组若出现多条重复报警，单列计入 `duplicates`。
   - `level: 'info'`（如 `text-overflow: ellipsis`、`-webkit-line-clamp` 主动省略）单列计入 `infoCount`，不计入缺陷报警。
   - 若场景 `status === 'failed'`、规则出现在 `ruleErrors`（`status === 'partial'`）或配置停用（`enabled: false`），对应标签单列计入 `unexecutedLabels`，不混入 `TN` 或 `FN`。
   - 在已完成场景与规则下，任何未被应报标签覆盖的额外 `error` 报警均计为 `FP`。
3. **统计公式**：
   - **误报占比（False Discovery Rate, FDR）**：$\mathrm{FP} / (\mathrm{TP} + \mathrm{FP})$（报警结果中误报所占比例，对应成员 D 执行计划第 5 天公式）
   - **反例误报率（False Positive Rate, FPR）**：$\mathrm{FP} / (\mathrm{FP} + \mathrm{TN})$（全部正常/边界反例中被误报的比例）
   - **漏报率（Miss Rate / FNR）**：$\mathrm{FN} / (\mathrm{TP} + \mathrm{FN})$（真实缺陷中未被检出的比例）
   - **精确率（Precision）**：$\mathrm{TP} / (\mathrm{TP} + \mathrm{FP})$；**召回率（Recall）**：$\mathrm{TP} / (\mathrm{TP} + \mathrm{FN})$

---

## 3. 四类规则准确性实测结果

本次评估共覆盖 **4 个多屏场景、48 条独立人工标签**（其中缺陷正例 **21 条**、正常与边界反例 **27 条**，每条规则均满足 $\ge 5$ 个缺陷正例与 $\ge 6$ 个反例）。

| 规则 ID | 标签总数（正/反） | 命中 TP | 误报 FP | 漏报 FN | 正确排除 TN | 误报占比 FP/(TP+FP) | 反例误报率 FP/(FP+TN) | 漏报率 FN/(TP+FN) | 精确率 | 召回率 | F1 |
| --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `small-touch-target` | 12 (5 / 7) | 5 | 1 | 0 | 6 | 16.67% | 14.29% | 0.00% | 83.33% | 100.00% | 90.91% |
| `layout-overflow` | 12 (5 / 7) | 5 | 1 | 0 | 6 | 16.67% | 14.29% | 0.00% | 83.33% | 100.00% | 90.91% |
| `unexpected-overlap` | 12 (6 / 6) | 5 | 0 | 1 | 6 | 0.00% | 0.00% | 16.67% | 100.00% | 83.33% | 90.91% |
| `unexpected-text-truncation` | 12 (5 / 7) | 5 | 1 | 0 | 6 | 16.67% | 14.29% | 0.00% | 83.33% | 100.00% | 90.91% |
| **合计 / 总体** | **48 (21 / 27)** | **20** | **3** | **1** | **24** | **13.04%** | **11.11%** | **4.76%** | **86.96%** | **95.24%** | **90.91%** |

附加核对项：`duplicates = 0`（无重复报警）、`unexecutedLabels = 0`（全部场景与规则完整执行）、设计允许省略 `infoCount = 4`（桌面/分屏/手机三视口的 `#p-ellipsis-title` 单行省略 + 边界集 `#bnd-clamp-2` 双行省略均被准确归入折叠信息区，未污染 `error` 统计）。

### 3.1 误报与漏报逐项根因分析（与设计边界印证）

评估检出的 **3 处误报（FP）与 1 处漏报（FN）** 全部落在预先构造的机制边界压力样本上，常规响应式正反例（`portal.html` 三视口 30 条标签）准确率为 **100%（0 误报、0 漏报）**：

| 类型 | 标签 ID | 场景与选择器 | 规则 ID | 现象与根因 | 对应已知局限与后续改进方向 |
| --- | --- | --- | --- | --- | --- |
| **FP** | `L-TOUCH-12` | `boundary-standard` · `#lim-pseudo-touch` | `small-touch-target` | 按钮本体 `bounds` 为 `28×28 CSS px`，但通过 `::after { inset: -10px }` 将真实点击热区扩至 `48×48 CSS px`；规则仅读取元素盒模型导致误报 | 印证 C 规则边界（`src/rules/touch.mjs:8`）：DOM 矩形不含伪元素热区；后续可结合周围网格 `elementFromPoint` 探测有效命中半径 |
| **FP** | `L-OVERFLOW-12` | `boundary-standard` · `#lim-nested-overflow` | `layout-overflow` | `400px` 时间轴位于无滚动中间包装 `#lim-mid-wrap`（`260px`）内，而外层 `#lim-outer-scroll`（`280px`）已开启 `overflow-x: auto` 可完整横向滚动 | 印证 B 规则 v1 边界（`src/rules/overflow.mjs:53`）：当前只比对直接父容器 `element.container`，后续可接入 A 已采集的 `element.scrollContainer` 跨层豁免 |
| **FP** | `L-TEXT-12` | `boundary-standard` · `#lim-mixed-card` | `unexpected-text-truncation` | 卡片内文字“服务正常”完整可见（`hasText: true`），但同容器内 `268px` 顶部装饰色带在 `200px` `overflow: hidden` 下被裁切，触发 `scrollWidth > clientWidth` | 印证 C 规则边界（`src/rules/text.mjs:16`）：`hasText` 已排除纯图形容器，但图文混排容器仍共享外层 `scrollWidth`；后续可改为对文本子节点 `Range.getBoundingClientRect()` 度量 |
| **FN** | `L-OVERLAP-06` | `boundary-standard` · `#lim-edge-overlap-btn` | `unexpected-overlap` | `200×48` 按钮最右侧 `32×48`（横坐标 `84%–100%`）被 `#lim-edge-blocker` 覆盖拦截；5 个采样点位于 `25% / 50% / 75%`（`x = 50, 100, 150`），均未落入右侧 `16%` 窄带 | 印证 B 规则边界（`src/driver/dom.mjs:122#hitTests`）：五点采样兼顾性能但存在边缘窄覆盖盲区；高敏场景可加密为 9 点（含四角内缩点）采样 |

### 3.2 缺陷修复回归复测记录

按分工计划书要求，对成员 C 在提交 `876af5c` 修复的“无文字纯图形裁切误报”进行独立回归核验（`tests/evaluation/evaluate.mjs:251#verifyPureGraphicRegression`）：

| 问题编号 | 基线版本 | 复测样本 | 修复前表现（`3e09615`） | 修复版本 | 复测命令与当前结果 | 证据位置 |
| --- | --- | --- | --- | --- | --- | --- |
| `REG-TEXT-01` | `3e09615` | `boundary-standard` · `#bnd-pure-graphic`（外框 `clientWidth=78`，内部色条 `scrollWidth=116`，`overflow:hidden`，无文本节点） | 未判断 `hasText === false`，误报 1 条横向 `38 CSS px` 文字裁切 | `876af5c` | `npm run evaluate`：`capture` 中 `hasText: false`，当前版本输出 **0 条告警**，同页真实文字截断 `#bnd-text-clip-css` 与 `#bnd-text-vclip` 正常检出 | [`summary.json`](./examples/evaluation/summary.json) `regressionCheck`、[`boundary-standard.json`](./examples/evaluation/round-1/captures/boundary-standard.json) |

---

## 4. 五轮重复一致性与分段耗时独立评估

在同一环境、同一配置（`concurrency: 2`，4 个场景）下连续独立执行 5 轮完整扫描（`docs/examples/evaluation/summary.json`）：

| 轮次 | 批次耗时 `batchMs` | 报告落盘 `reportMs` | 加载累计 `loadMs` | 稳定等待累计 `waitMs` | DOM 采集累计 `collectMs` | 截图校验累计 `screenshotMs` | 规则执行累计 `rulesMs` | 检出问题数 / 信息数 | 与首轮问题集合一致 |
| :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: | :---: |
| 第 1 轮 | 1270 ms | 4 ms | 853 ms | 797 ms | 57 ms | 206 ms | 1 ms | 23 / 4 | 基准 |
| 第 2 轮 | 1160 ms | 4 ms | 826 ms | 785 ms | 52 ms | 190 ms | 0 ms | 23 / 4 | ✅ 一致 |
| 第 3 轮 | 1159 ms | 5 ms | 817 ms | 802 ms | 49 ms | 193 ms | 1 ms | 23 / 4 | ✅ 一致 |
| 第 4 轮 | 1138 ms | 4 ms | 809 ms | 783 ms | 53 ms | 189 ms | 0 ms | 23 / 4 | ✅ 一致 |
| 第 5 轮 | 1188 ms | 4 ms | 855 ms | 792 ms | 50 ms | 199 ms | 1 ms | 23 / 4 | ✅ 一致 |
| **中位数** | **1160 ms** | **4 ms** | **826 ms** | **792 ms** | **52 ms** | **193 ms** | **1 ms** | **23 / 4** | **5/5 轮 Jaccard = 1.0** |

注：双并发下两路浏览器上下文并行运行，因此各场景分段耗时之和高于整批墙钟时间 `batchMs`（中位数 `1160 ms`，波动区间 `1138–1270 ms`）。耗时主要分布在浏览器页面加载（`loadMs`）与 180 ms 帧稳定等待（`waitMs`），四条 DOM 规则判定总耗时仅 `0–1 ms`。五轮输出的场景状态、问题集合、元素选择器与 `bounds` 坐标 **100% 一致**。

---

## 5. 源码锚点证据索引（`文件:行号#符号名`）

### 5.1 本项目核心实现锚点表

以下代码锚点基于本仓库当前提交核实，所有设计文档与报告结论均落到具体 `文件:行号#符号名`：

| 模块与职责 | 锚点（`文件:行号#符号名`） | 关键实现结论与验证证据 |
| --- | --- | --- |
| CLI 入口与默认启用补全 | `scan.mjs:8#main` | 校验未注册规则 ID，按 `[touchRule, overflowRule, overlapRule, textRule]` 补全 `reportConfig` 默认 `enabled: true`，区分退出码 `0 / 1 / 2` |
| 扫描器工厂 | `scanner.mjs:9#createScanner` | 组合 `createRuleRunner(plugins)` 与 `runScenarios`，保持插件与调度解耦 |
| 配置校验 | `src/scheduler/config.mjs:19#validateConfig`、`src/scheduler/config.mjs:74#loadConfig` | 校验 `concurrency`（1–4）、Windows 安全场景 ID、视口范围、URL 协议及凭据过滤 |
| 有界并发保序调度 | `src/scheduler/run.mjs:3#runScenarios`、`src/scheduler/run.mjs:10#runOne` | 工作协程在 `await` 前预占 `runs[index]` 下标，保证并发与单场景异常不打乱报告顺序 |
| 浏览器启动与帧稳定等待 | `src/driver/browser.mjs:8#launchBrowser`、`src/driver/browser.mjs:15#waitUntilStable` | 同时要求目标可见、`document.fonts.status === 'loaded'` 且元素矩形在 `stableMs` 内逐帧恒定 |
| 截图前后双快照一致性 | `src/driver/browser.mjs:50#createCapture` | 截图前后两次执行 `page.evaluate(readPage)` 并比对序列化快照，防止异步浮层导致截图与命中点失配 |
| 页内同步几何与命中采集 | `src/driver/dom.mjs:3#readPage`、`src/driver/dom.mjs:11#selectorFor` | 单次同步遍历采集 CSS px 视口坐标，唯一 ID 锚定结构路径，不序列化表单值或隐私文本 |
| 文本存在性与祖先裁剪识别 | `src/driver/dom.mjs:55#hasText`、`src/driver/dom.mjs:72#layoutOf` | `TreeWalker` 过滤脚本/样式/隐藏节点并兼容 `display:contents`；分离视口边界与最近裁剪/可滚动祖先 |
| 五点真实命中采样 | `src/driver/dom.mjs:120#hitTests` | 在 `visibleBounds` 中心与四象限中心调用 `document.elementFromPoint`，用 `node.contains(hit)` 判定 `withinTarget` |
| 插件注册与单规则异常隔离 | `src/plugins/runner.mjs:4#createRuleRunner`、`src/plugins/runner.mjs:21#runRules` | 注册期拦截空 ID/重复 ID/缺 `run`；运行期捕获单规则异常记入 `ruleErrors` 并保留其余规则 `findings` |
| 布局溢出判定与滚动轴豁免 | `src/rules/overflow.mjs:24#scrollableAxes`、`src/rules/overflow.mjs:42#overflowRule` | 计算元素与直接父容器四边差，对 `auto/scroll/overlay` 且实际存在滚动空间的轴整轴置零豁免 |
| 非预期遮挡判定与白名单 | `src/rules/overlap.mjs:26#isAllowedOccluder`、`src/rules/overlap.mjs:50#overlapRule` | 排除 `pointerEvents === 'none'` 与自身后代命中，支持 `allowedOccluders` 精确值及后代前缀豁免 |
| 触控目标尺寸判定 | `src/rules/touch.mjs:1#touchRule` | 对可见、可交互、未禁用元素检查宽高是否低于 `minSize`（默认 `44 CSS px`），输出触发轴 `kind` |
| 非预期文字截断与主动省略分级 | `src/rules/text.mjs:5#textRule` | 结合 `hasText !== false` 过滤纯图形容器；`hidden/clip` 超容差裁切报 `error`，`ellipsis`/`line-clamp` 输出 `info` |
| 离线 HTML/JSON 报告生成 | `src/report/report.mjs:22#describeMeasure`、`src/report/report.mjs:66#overlayBoxes`、`src/report/report.mjs:320#writeReport` | 剥离 `captures/<id>.json`，内联 CSS/JS 渲染离线筛选页、百分比红框与三态徽标 |
| 离线单文件窗口验证构建 | `scripts/build-window-check.mjs:21#install` | 将 `dom.mjs` 与四条规则 Base64 内联进 `docs/窗口验证.html`，采集期间监测窗口尺寸突变 |
| 独立标注匹配与五轮评估 | `tests/evaluation/evaluate.mjs:31#evaluateReport`、`tests/evaluation/evaluate.mjs:275#runMultiRoundEvaluation` | 按 `scenarioId+ruleId+selector` 一对一匹配标签，统计 TP/FP/FN/TN、五轮稳定性与纯图形回归 |

### 5.2 OpenHarmony 官方参考仓源码追踪链路（`window_window_manager` · 一次焦点切换仲裁）

对照课程《P04 项目分析》第 05 节开源参考实现要求，选取 **`openharmony/window_window_manager`** 的建议追踪链路 **「一次焦点切换仲裁」** 进行逐跳源码核实：

- **参考仓库**：`https://gitcode.com/openharmony/window_window_manager`（镜像同步仓 `https://github.com/openharmony/window_window_manager`）
- **固定版本（Commit SHA）**：`8b0d8fe1b973d865904c942c286b3d2a3b9b08e7`（提交时间 `2026-10-08T03:45:03Z`）
- **验证状态说明**：因当前测试主机无物理鸿蒙设备及 DevEco 本地模拟器，下表全部 11 跳均在固定 commit `8b0d8fe1b973d865904c942c286b3d2a3b9b08e7` 源码上完成**静态调用链逐行核实**；真机 HiLog（`WmsLogTag::WMS_FOCUS`）与 `FOCUS_WINDOW` HiSysEvent 运行时日志列为待真机复核项，不虚构设备日志。

| 跳数 | 锚点（`文件:行号#符号名`） | 下一跳及调用依据 | 核实结论与状态 |
| :---: | --- | --- | --- |
| 1 | `interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:1367#JsWindow::RequestFocus` | 第 `1371` 行解包 `JsWindow* me` 并调用 `me->OnRequestFocus(env, info)` | 静态源码已核实：ArkTS `window.requestFocus(isFocused)` 的 NAPI 入口 |
| 2 | `interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:10606#JsWindow::OnRequestFocus` | 校验系统调用权限、`windowToken_` 与布尔参数后，第 `10637` 行调用 `SetRequestFocusTask(execute, complete, weakToken, isFocused)` 并通过 `NapiAsyncTask::Schedule` 异步派发 | 静态源码已核实：参数非法直接抛 `WM_ERROR_INVALID_PARAM` |
| 3 | `interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:10570#SetRequestFocusTask` | 异步 `execute` 回调第 `10587` 行提升 `weakToken` 并调用 `window->RequestFocusByClient(isFocused)`（同文件标准 C++ 入口另见 `wm/src/window_session_impl.cpp:2185#WindowSessionImpl::RequestFocus`） | 静态源码已核实：从 JS 线程切入窗口客户端会话实现 |
| 4 | `wm/src/window_session_impl.cpp:2195#WindowSessionImpl::RequestFocusByClient` | 校验会话有效后，第 `2207` 行获取 `hostSession` 并发起跨进程请求 `hostSession->RequestFocus(isFocused)`（标准 SA 路径另经 `wm/src/window_adapter.cpp:1373#WindowAdapter::RequestFocusStatus` 第 `1379` 行调 `wmsProxy->RequestFocusStatus`） | 静态源码已核实：客户端经 IPC 代理向服务端会话请求焦点 |
| 5 | `window_scene/session/host/src/session.cpp:4360#Session::RequestFocus` | 服务端 `Session` 接收请求，置 `FocusChangeReason::CLIENT_REQUEST`，第 `4367` 行回调 `NotifyRequestFocusStatusNotifyManager(isFocused, false, reason)` 转入 `SceneSessionManager`（标准入口 `window_scene/session_manager/src/scene_session_manager.cpp:9501#SceneSessionManager::RequestFocusStatus` 第 `9517` 行 `taskScheduler_->PostAsyncTask` 投递 `RequestSessionFocus`） | 静态源码已核实：焦点请求统一收口至 `SceneSessionManager` 异步任务队列串行仲裁 |
| 6 | `window_scene/session_manager/src/scene_session_manager.cpp:9652#SceneSessionManager::RequestSessionFocus` | 获取目标窗口所在屏幕 `displayId` 对应的 `FocusGroup`（第 `9662` 行），第 `9667` 行执行 `RequestSessionFocusCheck(...)` 仲裁可聚焦条件，通过后于第 `9673` 行调用 `ShiftFocus(displayId, sceneSession, false, reason)` | 静态源码已核实：按屏幕 `FocusGroup` 隔离多屏/分屏焦点域 |
| 7 | `window_scene/session_manager/src/scene_session_manager.cpp:10373#SceneSessionManager::ShiftFocus` | 读取当前焦点会话 `focusedSessionId`（第 `10382` 行），**先于第 `10385` 行调用 `UpdateFocusStatus(displayId, focusedSession, false, focusNotifyInfo)` 令旧窗口失焦，再于第 `10395` 行调用 `UpdateFocusStatus(displayId, nextSession, true, focusNotifyInfo)` 令新窗口获焦**，第 `10397` 行同步更新高亮态 | 静态源码已核实：一次焦点切换仲裁的核心状态转移点（先失焦、后获焦） |
| 8 | `window_scene/session_manager/src/scene_session_manager.cpp:10425#SceneSessionManager::UpdateFocusStatus` | 第 `10453` 行更新 `SetFocusedSessionId`，第 `10458` 行调用 `sceneSession->UpdateFocus(isFocused)`（落入 `window_scene/session/host/src/session.cpp:4327#Session::UpdateFocus` 更新服务端 `isFocused_`），第 `10465` 行调用 `NotifyFocusStatus(...)` | 静态源码已核实：服务端状态落盘并检查前后台通知阻塞标志 |
| 9 | `window_scene/session_manager/src/scene_session_manager.cpp:10469#SceneSessionManager::NotifyFocusStatus` | 更新亮度与 `FocusChangeInfo` 广播后，第 `10509` 行调用 `sceneSession->NotifyFocusStatus(focusNotifyInfo, isFocused)` → 落入 `window_scene/session/host/src/session.cpp:4342#Session::NotifyFocusStatus`，于第 `4355` 行通过 IPC 接口 `sessionStage_->UpdateFocus(focusNotifyInfo, isFocused)` 回调客户端 | 静态源码已核实：服务端向客户端 `ISessionStage` 下发带时间戳的 `FocusNotifyInfo` |
| 10 | `wm/src/window_session_impl.cpp:2080#WindowSessionImpl::UpdateFocus` | 第 `2086` 行调用 `wm/src/window_session_impl.cpp:2090#WindowSessionImpl::ProcessUpdateFocus`：在 `focusTimeStampMutex_` 保护下比对 `notifyTime <= updateFocusTime`（第 `2107` 行丢弃乱序过期焦点通知），通过后于第 `2094` / `2115` 行调用 `UpdateFocusState(isFocused, focusNotifyInfo)` | 静态源码已核实：跨进程异步焦点通知通过单调时间戳防止并发切换乱序 |
| 11 | `wm/src/window_session_impl.cpp:2138#WindowSessionImpl::UpdateFocusState` | 获焦分支写入 `FOCUS_WINDOW` 系统行为事件（第 `2145` 行），第 `2153` 行调用 `wm/src/window_session_impl.cpp:6605#WindowSessionImpl::NotifyAfterFocused` → 第 `6609` 行调用 `wm/src/window_session_impl.cpp:6575#WindowSessionImpl::NotifyUIContentFocusStatus` → 第 `6581` 行执行 `CALL_UI_CONTENT(Focus)`（失焦走第 `6578` 行 `CALL_UI_CONTENT(UnFocus)`）将焦点真正下发给 ArkUI / Web `UIContent` | 静态源码已核实（真机 HiSysEvent 日志待设备验证）：完成从窗口仲裁到页面渲染容器的闭环 |

**源码追踪对本项目工程设计的指导意义**：
从第 5、10、11 跳可见，OpenHarmony 窗口切换与焦点下发经过 `PostAsyncTask` 异步队列、跨进程 `sessionStage_->UpdateFocus` 及 `UIContent` 异步刷新，窗口尺寸/焦点事件触发时刻与 Web 内部 DOM 重排完成时刻并非同一同步帧。这从系统底层解释了为什么本工具不能在窗口切换瞬间立刻采集，而必须在 `src/driver/browser.mjs:15#waitUntilStable` 中等待连续帧几何稳定并在截图前后二次校验 `readPage` 快照，也解释了离线 [`docs/窗口验证.html`](./窗口验证.html)（`scripts/build-window-check.mjs:21#install`）在采集过程中检测到 `innerWidth / innerHeight` 变动即主动中止重采的必要性。

---

## 6. 工程包独立解压复验清单

成员 D 在脱离 Git 仓库的全新临时目录对工程 ZIP 执行独立开箱复验，核验项如下：

- [x] 解压后无需外部Web服务器、无需访问外网页面即可运行 `npm run test:all`、`npm run acceptance`、`npm run evaluate`、`npm run route-compare` 与 `node scripts/check-window.mjs`。
- [x] 全部归档 JSON 与 HTML（`docs/examples/acceptance/`、`docs/examples/evaluation/`、`docs/examples/route/`）均使用相对路径，不包含任何本机盘符或绝对路径，移动目录后双击 `index.html` 截图与筛选功能完整可用。
- [x] 冒烟检查 + 全部自动化测试（原 56 项 + 新增 D 评估校准与双轮浏览器集成测试 2 项 = **58 项**）全部通过。
- [x] 7 批 CLI 联调验收（`passed: true`）与 5 轮独立标注评估（48 条标签，`TP=20, FP=3, FN=1, TN=24`，5/5 轮零漂移）全部可复现。
