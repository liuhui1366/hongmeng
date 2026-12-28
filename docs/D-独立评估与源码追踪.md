# P04 标注评估、回归复测和源码追踪

成员 D 的[原始标签](../tests/labels/ground-truth.json)在初次扫描前独立标注。初测发现 3 处误报、1 处漏报。修复后，[检测代码 7abf61b](https://github.com/liuhui1366/hongmeng/tree/7abf61ba8d87e364b0ad79abefc5a7790950f4b3) 在相同的 48 条标签上连续五轮全部匹配。**这些样例已经用于调试，复测结果仅反映原集回归。**

## 1. 如何复算

在含 `package.json` 的目录执行以下命令。归档使用 Windows、Node.js 24.18.0、Playwright Core 1.66.1 和 Microsoft Edge 155.0.4283.45。

```powershell
npm ci
npm run evaluate -- artifacts/evaluation 5
npm run test:all
git diff 72c85ca 7abf61b -- tests/cases tests/labels
```

最后一行仅在含历史记录的 Git 仓库执行。预期没有差异。工程包内的两张测试页、配置和原始标签可直接用于复测。

| 证据 | 用途 |
| --- | --- |
| [门户页](../tests/cases/portal.html)与[边界页](../tests/cases/boundaries.html) | 与综合演示页分开。门户使用 1280 × 900、760 × 1050、375 × 1350 三个视口，边界页为 420 × 1450。 |
| [配置](../tests/cases/evaluation.config.json)与[标签](../tests/labels/ground-truth.json) | 核对正例、反例、设计豁免、预期遮挡方及每条判定理由。 |
| [初次归档](examples/evaluation/baseline-72c85ca.json)与[当时的首轮报告](https://github.com/liuhui1366/hongmeng/tree/72c85ca/docs/examples/evaluation/round-1) | 保留规则调整之前的真实误报、漏报、耗时和旧版评估口径。 |
| [复测统计](examples/evaluation/summary.json)、[首轮报告](examples/evaluation/round-1/index.html)与[原始测量](examples/evaluation/round-1/captures/boundary-standard.json) | 核对每轮状态、问题数量、具体测量、截图和误差清单。 |
| [评估程序](../tests/evaluation/evaluate.mjs)与[校准用例](../tests/evaluation/evaluate.test.mjs) | 检查重复、漏采、遮挡方归因错误、信息级结果、失败隔离和跨轮比较。 |

## 2. 判定方法

以场景 ID、规则 ID、元素选择器作为一对一匹配键。重复标签直接拒绝，重复报警单列。遮挡标签还要核对 `expectedOccluders`。错误归因同时产生一条多报和一条未匹配的预期。标签以外的额外缺陷报警按误报计。`info` 只统计允许省略的信息。

每轮检查选择器是否实际采到及视口是否匹配。场景失败、规则出错或停用、元素未采到、视口不符分别记为未执行。任何误报、漏报、重复、未执行、场景异常、图形回归失败或跨轮签名差异都会使当前版本 `passed` 为假。旧归档的 `passed` 仅表示评估流程当时正常运行。

| 指标 | 算式 | 初测 | 原集复测 |
| --- | --- | ---: | ---: |
| 报警中误报占比 | FP / (TP + FP) | 3/23 = 13.04% | 0/21 = 0% |
| 反例误报率 | FP / (FP + TN) | 3/27 = 11.11% | 0/27 = 0% |
| 漏报率 | FN / (TP + FN) | 1/21 = 4.76% | 0/21 = 0% |
| 精确率 | TP / (TP + FP) | 86.96% | 100% |
| 召回率 | TP / (TP + FN) | 95.24% | 100% |
| F1 | 2TP / (2TP + FP + FN) | 90.91% | 100% |

## 3. 四条规则的回归结果

每行计数顺序均为命中 TP、误报 FP、漏报 FN、正确排除 TN。

| 检测项 | 正例 / 反例 | 初测 | 原集复测 | 样例与修复依据 |
| --- | ---: | ---: | ---: | --- |
| 触控 | 5 / 7 | 5 / 1 / 0 / 6 | 5 / 0 / 0 / 7 | `#lim-pseudo-touch` 的布局框为 28 × 28，伪元素扩展至 48 × 48。仅在扩展区域中心和周边均实际命中后采用扩展热区。 |
| 溢出 | 5 / 7 | 5 / 1 / 0 / 6 | 5 / 0 / 0 / 7 | `#lim-nested-overflow` 宽 400，直接父层宽 260。外层可横向滚到两端。逐轴确认可达性，遇到中间裁剪层就停止向外豁免。 |
| 遮挡 | 6 / 6 | 5 / 0 / 1 / 6 | 6 / 0 / 0 / 6 | `#lim-edge-overlap-btn` 右边 32/200 的区域被侧贴拦截。五个核心点无异常后补测四边，九点中一点命中 `#lim-edge-blocker`。 |
| 文字 | 5 / 7 | 5 / 1 / 0 / 6 | 5 / 0 / 0 / 7 | `#lim-mixed-card` 的装饰带越界，实际文字仍可读。按轴检查文字片段相对可见边界的距离。 |
| 合计 | 21 / 27 | 20 / 3 / 1 / 24 | 21 / 0 / 0 / 27 | 复测每轮另有 4 条允许省略信息，重复、未执行均为零。 |

[新增浏览器对照](../tests/rules/boundaries.browser.test.mjs)使用不同的元素名和几何尺寸。覆盖伪元素不接收指针、热区被裁剪或覆盖、负方向不可达、垂直越界、真实混排截断、边缘层允许名单、子层具有独立 ID 和非矩形点击区。未将这些开发测试合并进 48 条人工标签。

**纯图形回归**　`#bnd-pure-graphic` 可见宽度 78，内容宽度 116。根据旧版的尺寸条件模拟会报警。实测 `hasText=false`，新报告未将其列为文字缺陷，同页横向与纵向截断控件都被检出。回归检查会读取实际报告和两个正对照。

## 4. 重复一致性与阶段耗时

每轮分别与第一轮比较。缺陷键组成的集合用交集大小除以并集大小，空集对空集记 1。表中的 Jaccard 列只比较缺陷键。`stableSignature` 还核对状态、视口、规则错误、信息级结果、定位、矩形、度量和阈值，排除耗时波动。

| 轮次 | 问题 / 信息 | Jaccard | 加载 | 等待 | 采集 | 截图 | 规则 | 报告 | 批次 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 21 / 4 | 1 | 2126 | 972 | 112 | 354 | 3 | 11 | 2179 |
| 2 | 21 / 4 | 1 | 1971 | 905 | 111 | 400 | 3 | 13 | 2118 |
| 3 | 21 / 4 | 1 | 1784 | 865 | 108 | 374 | 3 | 10 | 2021 |
| 4 | 21 / 4 | 1 | 1601 | 832 | 128 | 289 | 2 | 18 | 1781 |
| 5 | 21 / 4 | 1 | 1602 | 858 | 105 | 272 | 2 | 10 | 1793 |
| 中位数 | 21 / 4 | 1 | 1784 | 865 | 111 | 354 | 3 | 11 | 2021 |

时间单位为毫秒。加载至规则各列是四场景耗时之和。双并发下场景会重叠，整批耗时单独测量。这里的 2021 ms 来自标注集。另一个[并发对照](A-联调验收.md)使用综合演示页，串行与双并发中位数为 2447 和 1853 ms。

## 5. 项目与系统源码证据

### 5.1 项目代码

下表链接固定到 `5713a36`，含窄屏报告和筛选修复。归档的检测与性能数据使用 `7abf61b`，两版的四条规则与采集逻辑一致。

<!-- source-index -->

| 位置 | 实现要点 |
| --- | --- |
| [`scan.mjs:7#main`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/scan.mjs#L7) | 统一使用默认规则清单，输出场景和退出码。 |
| [`scanner.mjs:11#createScanner`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/scanner.mjs#L11) | 允许替换插件列表，默认启用四条规则。 |
| [`src/scheduler/config.mjs:19#validateConfig`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/scheduler/config.mjs#L19) | 校验地址、ID、阈值类型和并发边界。 |
| [`src/scheduler/run.mjs:3#runScenarios`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/scheduler/run.mjs#L3) | 并发领取任务并按下标保序。 |
| [`src/driver/browser.mjs:15#waitUntilStable`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/browser.mjs#L15) | 字体、可见性、连续帧和等待预算。 |
| [`src/driver/browser.mjs:50#createCapture`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/browser.mjs#L50) | 截图前后两次快照，变化时重试。 |
| [`src/driver/dom.mjs:3#readPage`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L3) | 同步记录视觉视口、滚动偏移和设备像素比。 |
| [`src/driver/dom.mjs:25#selectorFor`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L25) | 唯一 ID 与结构路径。 |
| [`src/driver/dom.mjs:71#textOf`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L71) | 可见文字片段与内容尺寸分开测量。 |
| [`src/driver/dom.mjs:110#extendedTarget`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L110) | 伪元素候选热区和九点命中核实。 |
| [`src/driver/dom.mjs:143#layoutOf`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L143) | 分轴滚动范围、裁剪祖先和可见框。 |
| [`src/driver/dom.mjs:210#hitTests`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/driver/dom.mjs#L210) | 比较真实命中，识别形状外的点及祖先 ID。 |
| [`src/plugins/runner.mjs:4#createRuleRunner`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/plugins/runner.mjs#L4) | 校验插件定义，隔离单条规则异常。 |
| [`src/rules/touch.mjs:1#touchRule`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/rules/touch.mjs#L1) | 使用有效热区或回退到布局框。 |
| [`src/rules/overflow.mjs:42#overflowRule`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/rules/overflow.mjs#L42) | 分方向判断容差和可达边界。 |
| [`src/rules/overlap.mjs:50#overlapRule`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/rules/overlap.mjs#L50) | 允许名单、核心五点与补充边缘点。 |
| [`src/rules/text.mjs:5#textRule`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/rules/text.mjs#L5) | 纯图形过滤、混排裁剪和主动省略。 |
| [`src/report/report.mjs:304#apply`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/report/report.mjs#L304) | 联动筛选结果、截图红框和卡片计数。 |
| [`src/report/report.mjs:339#writeReport`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/src/report/report.mjs#L339) | 相对路径、JSON 摘要和离线 HTML。 |
| [`tests/evaluation/evaluate.mjs:32#evaluateReport`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/tests/evaluation/evaluate.mjs#L32) | 三元组匹配与未执行处理。 |
| [`tests/evaluation/evaluate.mjs:243#stableSignature`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/tests/evaluation/evaluate.mjs#L243) | 结构化签名，排除计时波动。 |
| [`tests/evaluation/evaluate.mjs:265#verifyPureGraphicRegression`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/tests/evaluation/evaluate.mjs#L265) | 复核反例与两个文字正例。 |
| [`tests/evaluation/evaluate.mjs:295#jaccard`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/tests/evaluation/evaluate.mjs#L295) | 计算两轮问题键集合的交并比。 |
| [`tests/evaluation/evaluate.mjs:304#runMultiRoundEvaluation`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/tests/evaluation/evaluate.mjs#L304) | 各轮复算与统计汇总。 |
| [`scripts/build-window-check.mjs:22#install`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/scripts/build-window-check.mjs#L22) | 单文件离线测量及中断检查。 |
| [`scripts/verify-window.mjs:14#verifyWindow`](https://github.com/liuhui1366/hongmeng/blob/5713a366753ef45239c9128bc0f67bc18242f161/scripts/verify-window.mjs#L14) | 逐样例重放并核对预期。 |

### 5.2 OpenHarmony 窗口焦点切换

参考 [OpenHarmony 窗口管理仓库](https://gitcode.com/openharmony/window_window_manager) 的[固定版本](https://github.com/openharmony/window_window_manager/tree/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7)。以下为系统调用权限、焦点资格和通知条件均满足时的获焦分支。此次核对的是静态源码，运行时是否走到各步需要同版本设备的证据。

| 步骤 | 固定源码位置 | 调用或状态变化 |
| ---: | --- | --- |
| 1 | [`interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:1367#JsWindow::RequestFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/interfaces/kits/napi/window_runtime/window_napi/js_window.cpp#L1367) | 1371 行交给 OnRequestFocus。 |
| 2 | [`interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:10606#JsWindow::OnRequestFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/interfaces/kits/napi/window_runtime/window_napi/js_window.cpp#L10606) | 检查参数和窗口，10637 行构造任务，10640 行调度。 |
| 3 | [`interfaces/kits/napi/window_runtime/window_napi/js_window.cpp:10570#SetRequestFocusTask`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/interfaces/kits/napi/window_runtime/window_napi/js_window.cpp#L10570) | 10587 行向客户端窗口请求变更焦点。 |
| 4 | [`wm/src/window_session_impl.cpp:2195#WindowSessionImpl::RequestFocusByClient`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/wm/src/window_session_impl.cpp#L2195) | 2207 行调用宿主会话的 RequestFocus，跨进程转发见下表。 |
| 5 | [`window_scene/session/host/src/session.cpp:4360#Session::RequestFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/host/src/session.cpp#L4360) | 4362 行检查系统调用权限。4366 至 4367 行设置来源并通知监听器。 |
| 6 | [`window_scene/session_manager/src/scene_session_manager.cpp:9652#SceneSessionManager::RequestSessionFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L9652) | 9662 行按显示屏取焦点组，9667 行检查条件，通过后在 9673 行转移焦点。 |
| 7 | [`window_scene/session_manager/src/scene_session_manager.cpp:10373#SceneSessionManager::ShiftFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L10373) | 10382 行读取原焦点。10385 行先让原窗口失焦，10395 行再让目标窗口获焦，10397 行更新高亮。 |
| 8 | [`window_scene/session_manager/src/scene_session_manager.cpp:10425#SceneSessionManager::UpdateFocusStatus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L10425) | 10453 行更新焦点 ID，10458 行更新会话状态，10465 行进入通知流程。 |
| 9 | [`window_scene/session_manager/src/scene_session_manager.cpp:10469#SceneSessionManager::NotifyFocusStatus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L10469) | 10509 行通知目标会话，Session 在 4342 至 4355 行回调客户端。 |
| 10 | [`wm/src/window_session_impl.cpp:2080#WindowSessionImpl::UpdateFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/wm/src/window_session_impl.cpp#L2080) | 2086 行进入 ProcessUpdateFocus。带时间戳的路径在 2107 行判断过期通知，2115 行更新状态。 |
| 11 | [`wm/src/window_session_impl.cpp:2138#WindowSessionImpl::UpdateFocusState`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/wm/src/window_session_impl.cpp#L2138) | 获焦分支在 2145 至 2147 行写 FOCUS_WINDOW 事件，2153 行通知获焦。6605 至 6609 行转给 UIContent，6578 与 6581 行分别对应失焦和获焦。 |

#### 跨进程转发、监听器与异步任务

| 路径 | 证据 |
| --- | --- |
| 请求发出与接收 | [`window_scene/session/host/src/zidl/session_proxy.cpp:4226#SessionProxy::RequestFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/host/src/zidl/session_proxy.cpp#L4226) 在 4245 行写入请求码。[`window_scene/session/host/src/zidl/session_stub.cpp:2261#SessionStub::HandleRequestFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/host/src/zidl/session_stub.cpp#L2261) 由 302 至 303 行分派，在 2269 行调用服务端实现。 |
| 监听器 | [`window_scene/session/host/src/session.cpp:4248#Session::NotifyRequestFocusStatusNotifyManager`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/host/src/session.cpp#L4248) 在 4253 行回调。[`window_scene/session_manager/src/scene_session_manager.cpp:11289#SceneSessionManager::RegisterRequestFocusStatusNotifyManagerFunc`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L11289) 在 11295 至 11297 行注册了对应处理逻辑。 |
| 任务投递与执行 | [`window_scene/session_manager/src/scene_session_manager.cpp:9501#SceneSessionManager::RequestFocusStatus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session_manager/src/scene_session_manager.cpp#L9501) 的 9522 行投递异步任务。任务内的获焦分支在 9517 行调用 RequestSessionFocus。 |
| 状态回调 | [`window_scene/session/container/src/zidl/session_stage_proxy.cpp:585#SessionStageProxy::UpdateFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/container/src/zidl/session_stage_proxy.cpp#L585) 在 616 行发送通知。[`window_scene/session/container/src/zidl/session_stage_stub.cpp:482#SessionStageStub::HandleUpdateFocus`](https://github.com/openharmony/window_window_manager/blob/8b0d8fe1b973d865904c942c286b3d2a3b9b08e7/window_scene/session/container/src/zidl/session_stage_stub.cpp#L482) 由 118 至 119 行分派，在 495 行转到客户端更新。 |

把该提交的源码解压至本地后，运行 `node scripts/check-focus.mjs <源码根目录>`。[核对脚本](../scripts/check-focus.mjs)按固定行号查找符号。[本轮静态核对](examples/focus.json)覆盖 8 个文件的 65 处位置，全部匹配。脚本只核对指定文本位置，调用条件仍需结合上下文阅读。

窗口焦点通过异步任务和跨进程回调传递。工程上的处理是单独等待页面几何稳定并复核截图前后的快照。仅凭静态路径无法证明某个浏览器窗口曾触发该链路。尚需用真实设备或模拟器核实操作时间、系统构建号、前后截图、HiLog 和可取得的焦点事件。

## 6. 补充断点复核

检测实现固定后，另建[工作坊预约页](../tests/breakpoints/workshop.html)。页面、[6 个视口](../tests/breakpoints/scenarios.json)和[预期矩阵](../tests/breakpoints/expectations.json)在运行前存为 [749886d](https://github.com/liuhui1366/hongmeng/tree/749886d67a73a06f199541976ae5dc1c0e962bc6/tests/breakpoints)。这组样例按 CSS 条件人工构造，用于确认断点两侧的规则行为。统计与原 48 条标签分开。

运行 `npm run check:breakpoints` 后打开 `artifacts/breakpoints/index.html`。每个视口检查日程条、收藏按钮、两行须知和预约按钮各一项。复用现有评估器核对标签、遮挡方、重复项和漏采目标。下表列的是[实测报告](examples/breakpoints/report.json)中的报警原因。

| 宽 × 高（CSS px） | 越界 | 触控 | 文字 | 遮挡 | 缺陷数 |
| --- | --- | --- | --- | --- | ---: |
| 599 × 539 | 右溢 1 px | 高 43 px | 只显示一行 | `#badge` 拦截 | 4 |
| 600 × 539 | 通过 | 高 43 px | 只显示一行 | `#badge` 拦截 | 3 |
| 601 × 539 | 通过 | 通过 | 只显示一行 | 通过 | 1 |
| 599 × 540 | 右溢 1 px | 高 43 px | 通过 | 通过 | 2 |
| 600 × 540 | 通过 | 高 43 px | 通过 | 通过 | 1 |
| 601 × 540 | 通过 | 通过 | 通过 | 通过 | 0 |

[24 项预期](examples/breakpoints/summary.json)中 11 项应报、13 项应放行，均与结果相符。以 600 × 539 为例，内容区刚好容纳宽 536 px 的日程条。收藏按钮仍比阈值矮 1 px。预约按钮右侧的限时标记拦住了 5 个核心点中的 2 个。[离线报告](examples/breakpoints/index.html)保留六个场景各自的截图与采集记录。

## 7. 交付复验

复现步骤和设备记录要求见[交付与彩排](交付与彩排.md)。归档的[离线窗口记录](examples/window/summary.json)来自桌面 Edge 的离线视口。课堂演示可直接打开[综合样例](../demo/index.html)和[报告](examples/acceptance/full/index.html)。
