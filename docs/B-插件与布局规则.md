# P04 插件机制与布局规则设计 · 成员 B

本稿对应详细分工计划书第五节，记录成员 B 的插件契约、最小插件示例、`layout-overflow` 与 `unexpected-overlap` 两条布局规则、正反例和验证结果。采集字段与调度接口来自 A 的驱动与验收版本（原采集基线 `168fa82d`）。第 1–2 天的溢出规则见第 3 节，第 3 天起的遮挡规则见第 4 节；差异样例修复与 DOM/像素路线实验另行记录。

## 1 插件契约（B → A、C）

### 1.1 插件对象与注册

| 成员 | 要求 | 说明 |
| --- | --- | --- |
| `id` | 非空字符串，注册表内唯一 | 同时是 `config` 的键和 `finding.ruleId` |
| `run` | `(context, options) => finding[]` 或返回 Promise | 同步、异步均可；必须返回问题数组，否则记为规则错误 |

- 注册：`createScanner(plugins)` 调 `createRuleRunner(plugins)`，按传入顺序执行。无效插件（非对象、`id` 不是非空字符串、`run` 不是函数）或重复 `id` 在**创建扫描器时**抛错，不会进入场景采集。错误信息带 `Invalid rule ...` / `Duplicate rule id: ...`。
- 启停：`config[id].enabled === false` 时跳过该规则，不调用 `run`，不记入 `ruleErrors`。未配置或缺少 `options` 时由规则使用默认值。
- 参数：`config[id]` 原样作为 `options` 传给 `run`。除 `enabled` 外的参数由规则自己校验；参数非法时抛错，按 1.3 记为规则错误。
- 问题顺序：规则注册顺序，组内保持 `run` 返回顺序。每条 finding 由执行器在末尾写入 `ruleId`（覆盖插件自填值），执行器不修改规则返回的原对象。

### 1.2 问题记录（finding）

| 字段 | 谁填 | 要求 |
| --- | --- | --- |
| `selector` | 规则 | 与 `context.elements[i].selector` 一致，可回到页面定位元素 |
| `bounds` | 规则 | 元素矩形，CSS px，视口左上角为原点 |
| `measured` | 规则 | 测量依据；至少能重算判定（本规则见 3.3） |
| `reason` | 规则 | 给人看的判定理由，包含方向、数值和容器 |
| `threshold` / `unit` | 规则（可选） | 阈值或容差及单位；溢出规则用容差作为 `threshold` |
| `ruleId` | 执行器 | 自动补写，规则不要依赖自己填写 |

示例（`config/layout.json` 的 `overflow-defect` 实际输出，`ruleId` 由执行器补）：

```json
{
  "selector": "#overflow-card",
  "bounds": { "x": 0, "y": 122.1875, "width": 344, "height": 84.6875 },
  "measured": {
    "unit": "CSS px",
    "boundary": "container",
    "container": {
      "selector": "#layout-overflow-container",
      "bounds": { "x": 0, "y": 0, "width": 320, "height": 230.875 },
      "overflowX": "visible",
      "overflowY": "visible",
      "scrollableAxes": []
    },
    "tolerance": 0,
    "overflow": { "top": 0, "right": 24, "bottom": 0, "left": 0 },
    "directions": ["right"],
    "maxOverflow": 24
  },
  "threshold": 0,
  "unit": "CSS px",
  "reason": "右侧溢出 24 CSS px；超过容器 #layout-overflow-container 的边界（容差 0 CSS px）",
  "ruleId": "layout-overflow"
}
```

### 1.3 错误与状态

`runRules(context, config)` 现在返回 `{ findings, ruleErrors }`，与 A 的 `src/scheduler/run.mjs` 已支持的隔离返回值一致。

| 情况 | 行为 | 结果 |
| --- | --- | --- |
| 注册时插件无效或 `id` 重复 | `createRuleRunner` 直接抛错 | `createScanner` 失败，属于启动/配置级错误（入口退出码 2） |
| 规则 `run` 抛错（同步或异步） | 捕获，写入 `ruleErrors`，继续执行下一条规则 | 场景 `status: 'partial'`，其他规则成功的 `findings` 保留 |
| 规则返回非数组，或数组中有非对象条目 | 抛出 `TypeError`，按上一条记为规则错误 | 同上；该规则不写入任何 finding |
| 所有被调用规则正常返回 | 正常返回 `findings` | 场景 `status: 'ok'`；`findings` 为空才表示启用的规则未检出问题 |

规则错误条目结构：

```json
{ "ruleId": "broken-rule", "error": "boom" }
```

场景状态、`ruleErrors` 与退出码由 A 的调度器和入口维护；C 的报告直接读取 `run.status`、`run.ruleErrors` 和 `run.findings`。D 统计时把 `failed`（采集或规则整体异常）和 `partial`（部分规则失败）单列，不要把 `partial` 当成“无问题”。

### 1.4 给 C 的最小插件示例

示例文件：[`docs/examples/plugins/example-rule.mjs`](./examples/plugins/example-rule.mjs)。它只演示接口（命中“可见且禁用”的控件），**不是正式检测规则**，请勿作为缺陷依据。

```js
import { createScanner, touchRule } from './scanner.mjs';
import { exampleDisabledRule } from './docs/examples/plugins/example-rule.mjs';

const scan = createScanner([touchRule, exampleDisabledRule]);
const { runs } = await scan({
  scenarios: [{ id: 'demo', disabled: true }],
  capture: async scene => ({
    elements: [{
      selector: '#demo-disabled', visible: true, disabled: scene.disabled,
      bounds: { x: 16, y: 16, width: 120, height: 44 }
    }]
  })
});
// runs[0].status === 'ok'
// runs[0].findings[0].ruleId === 'example-disabled-control'
```

输出含 `selector`、`bounds`、`measured`、`reason`，并由执行器补 `ruleId`。新增规则只需导出 `{ id, run }` 对象，再加进传给 `createScanner([...])` 的数组；最终默认插件列表由 A 维护。规则抛错、返回非法结果、`enabled:false` 的行为见 1.3 与 `tests/plugins/runner.test.mjs`。

## 2 布局规则所需字段清单（B → A）

原采集基线（`168fa82d`）的 `src/driver/dom.mjs` 已按 B 首轮提出的需求补齐 `hitBounds`、`pointerEvents`、`ancestors`、`scrollContainer`、`clippedBy` 等字段。下表字段均可从 `captures/<id>.json` 读取：坐标统一为 CSS px，原点为视口左上角；`container` 是直接父元素，`ancestors` 从直接父元素向外逐层列出 `selector`、`bounds`、`overflowX/Y`。

| 规则 | 字段 | 用途 | 现状（原采集基线） |
| --- | --- | --- | --- |
| 溢出 | `element.selector`、`visible`、`bounds` | 定位、跳过不可见、计算四条边 | 已提供 |
| 溢出 | `element.container.selector`、`container.bounds` | 越界边界与判定理由 | 已提供（直接父元素） |
| 溢出 | `container.overflowX/overflowY`、`clientWidth/Height`、`scrollWidth/Height` | 判断哪一轴按设计可滚动 | 已提供 |
| 通用 | `context.viewport`、`scroll`、`devicePixelRatio`、`visualViewport`、`image`、`screenshot` | 坐标系、截图对齐、环境记录 | 已提供 |
| 遮挡 | `element.interactive`、`visible`、`disabled`、`pointerEvents` | 只检查可见、未禁用、可交互且接收指针的目标 | 已提供 |
| 遮挡 | `element.bounds`、`visibleBounds` | 目标定位与有效采样区，包括五个核心点和四个边缘点 | 已提供 |
| 遮挡 | `element.hitTests[{ x, y, hitSelector, hitBounds, withinTarget }]` | 有效区实际命中；`hitBounds` 为命中对象包围盒；`withinTarget` 用 `node.contains(hit)` 判断，自身后代为真 | 已提供（中心 + 四象限中心共 5 点） |
| 遮挡诊断 | `element.ancestors`、`scrollContainer`、`clippedBy` | 判断裁切与嵌套滚动来源；本轮规则未直接依赖 | 已提供 |
| 溢出 | `element.scrollAccess`、`ancestors`、`scrollContainer` | 记录嵌套滚动方向、可达端点与裁剪祖先 | 已提供 |

首轮列出的三个待补字段（`hitBounds`、`pointerEvents`、祖先/滚动容器信息）已由 A 在 PR #4 补齐；第 4 节的遮挡规则已使用 `hitTests.hitBounds` 和 `pointerEvents`。

## 3 `layout-overflow` 规则 v1

### 3.1 标识、参数与单位

| 项 | 值 |
| --- | --- |
| 规则 ID | `layout-overflow` |
| 入口 | `src/rules/overflow.mjs` 导出 `overflowRule`；`scanner.mjs` 导出并默认注册 |
| 参数 | `tolerance`：容差，默认 `0`，必须为大于等于 0 的有限数；`enabled:false` 由执行器处理 |
| 单位 | CSS px（所有 bounds、容差与可见量） |
| 检测边界 | `element.container.bounds`，即直接父元素的 border box；与元素在同一视口坐标系，不额外加滚动量 |
| 输出 | 每个元素至多一条 finding；`measured.overflow` 给出四条边的值，`directions` 列出超容差方向 |

### 3.2 判定步骤

1. 跳过 `visible === false`、`bounds` 宽或高不为正、没有 `container.bounds` 的元素；容器元素自身没有 `container` 时不会误报。
2. 对每个候选元素按四条边计算原始越界量（正值表示越界）：

   ```text
   top    = container.y - element.y
   right  = (element.x + element.width) - (container.x + container.width)
   bottom = (element.y + element.height) - (container.y + container.height)
   left   = container.x - element.x
   ```

3. 分轴检查 `scrollAccess`。只对具有实际滚动范围且可到达的端点免报。中间的 hidden 或 clip 会阻断向外查找。没有该字段的历史快照按直接容器的滚动范围处理。
4. 只在 `overflow[side] > tolerance`（内部加 `1e-6` 防浮点噪声）时把该方向计入 `directions`；都未超过则不出 finding。
5. 有方向超限时对照 `element.bounds` 生成一条 finding；数值显示四舍五入到 0.01，`reason` 用中文说明每侧数值、容器与容差。

约定：`overflow: hidden / clip` 仍会报溢出（内容被裁切/盖住本身就是问题）；`auto / scroll` 但没有实际可滚动溢出（`scrollWidth <= clientWidth`）时不豁免。边界取 border box 而不是 `clientWidth`；`clientWidth` 等只用于判断“这一轴是不是可滚动”。

### 3.3 输出字段（`measured`）

| 字段 | 含义 |
| --- | --- |
| `unit` | `'CSS px'` |
| `boundary` | 固定为 `container`，使用直接父容器计算原始距离，再按祖先滚动可达性排除相应方向 |
| `container.selector`、`container.bounds` | 判定用的容器与边界矩形 |
| `container.overflowX/overflowY`、`scrollableAxes` | 容器滚动策略、实际可滚动的轴（`['x']`、`['y']` 或 `[]`） |
| `tolerance` | 本次生效的容差（与顶层 `threshold` 相同） |
| `overflow` | `{ top, right, bottom, left }`，已把滚动可达的方向置 0、负值截为 0、四舍五入到 0.01 |
| `directions` | 超过容差的方向数组，如 `['right']` |
| `maxOverflow` | `directions` 中最大的越界量 |

### 3.4 正反例与复现

样例页面与配置随分支提交：`fixtures/layout-overflow-defect.html`、`fixtures/layout-overflow-scroll.html`、`config/layout.json`。固定环境为 Node.js 20+ 与已安装 Microsoft Edge（与 A 的 README 一致）。

```powershell
npm ci
npm test
npm run test:rules
npm run scan -- config/layout.json
```

`npm run test:rules` 包含 B 的 `tests/plugins/runner.test.mjs`、`tests/rules/overflow.test.mjs`、`tests/rules/overflow.browser.test.mjs` 以及 C 的触控、文字、报告测试：纯模拟上下文验证 24 CSS px 的几何样例、容差与滚动豁免；真实浏览器采集验证同一入口下的三种场景。溢出规则首轮本地实际结果（Windows、Node.js v24.22.3、Edge、2026-12-19）：

| 场景 ID | 页面与视口 | 待测元素 | 预期 | 实际 |
| --- | --- | --- | --- | --- |
| `overflow-defect` | `fixtures/layout-overflow-defect.html`，320×480 | `#overflow-card` | `ok`，1 条 `layout-overflow`：容器 `#layout-overflow-container` 宽 320（右边缘 320），卡片宽 344（右边缘 344）→ 右侧溢出 24 CSS px | `ok`，1 条；`directions:['right']`、`maxOverflow:24` |
| `overflow-fit` | 同一页面 `?fit`，320×480 | `#overflow-card` | `ok`，0 条：卡片宽度改 320，右边缘对齐 | `ok`，0 条 |
| `overflow-scroll` | `fixtures/layout-overflow-scroll.html`，320×480，容器 `scrollLeft=120` | `#overflow-list` 及 `.tile` | `ok`，0 条：列表宽 548、容器 `overflow-x:auto` 且 `scrollWidth 548 > clientWidth 320`，越界属于允许滚动 | `ok`，0 条；采集显示列表右边缘 428 > 容器右边缘 320，`x` 轴被豁免，滚动后负 x 未报警 |

以上结果是在 `feature/layout`（包含 A 的 `feature/driver`）上跑出的；换版本重跑时请记录 commit 与配置。D 复核时可直接用 `artifacts/layout/report.json`、`captures/` 与 `screenshots/` 对照期望表。

本轮的批次结果、采集 JSON 和三张截图已存档在 [`docs/examples/layout/`](./examples/layout/)（入口为 `index.html` 和 `report.json`，图片使用相对路径，可整目录复制）。

### 3.5 已知局限

- **嵌套滚动**　沿每个轴寻找首个非 visible 的祖先。仅当存在真实滚动、越过相应可视边界且端点可到达时，才免除该方向的告警。
- **滚动意图**　是否应当设置滚动由设计决定。工具记录可达性，业务上不应滚动的内容还需人工复核。
- **不单独做文档/视口级溢出**：页面没有容器、或直接父容器比视口宽时，不会按视口边界另算；翻页滚动导致的视口外坐标也不在 v1 的判定范围。
- **只判盒子几何**：不检查 `outline`、阴影、伪元素、Canvas 内容；`bounds` 来自 `getBoundingClientRect`，已包含 transform 后的视觉盒子；不看 z-index/绘制顺序（属于遮挡规则）。
- **不覆盖 RTL/负向滚动等特例**；默认容差 0 时若页面有亚像素舍入，可在配置里给 `tolerance` 设一个小值（如 0.5），并在规则说明记录依据。
- 只检查 `scenario.selectors` 采到的元素，`waitFor`/选择器写错会表现为零条，应先看采集 JSON 与 `status`。

### 3.6 下一步

- `unexpected-overlap` 已实现，见第 4 节。
- 用 D 的误报/漏报样例固定页面、尺寸和配置后修复判定，并把结论补进本稿与测试。

## 4 `unexpected-overlap` 规则

### 4.1 标识、输入与参数

| 项 | 值 |
| --- | --- |
| 规则 ID | `unexpected-overlap` |
| 入口 | `src/rules/overlap.mjs` 导出 `overlapRule`；`scanner.mjs` 导出并默认注册；`scan.mjs` 正式入口插件列表已接入 |
| 目标 | `interactive === true`、`visible !== false`、`disabled !== true`、`pointerEvents !== 'none'`、`bounds`/`visibleBounds` 为正尺寸、且有 `hitTests` 采样点的元素 |
| 判定输入 | `element.visibleBounds`、`element.hitTests[{ x, y, hitSelector, hitBounds, withinTarget }]`、`element.pointerEvents` |
| 参数 | `allowedOccluders`：字符串数组，默认 `[]`；`hitSelector` 精确匹配，或以 `pattern + ' '` / `pattern + ' > '` 开头的后代前缀匹配（如 `#modal-layer` 可豁免其内部所有后代）。`minBlockedRatio`：默认 `0`，取值 0–1；非预期遮挡采样点占全部采样点的比例达到该值才报 |
| 输出 | 每个目标至多一条 `level: 'error'` 的 finding；`ruleId` 由执行器补 |
| 单位 | 坐标、交集与面积用 CSS px（面积是 CSS px² 的数值）；`blockedRatio`、`intersectionRatio` 为 0–1 的比值 |

### 4.2 判定步骤

1. 只检查可交互、可见、未禁用且 `pointerEvents !== 'none'` 的目标。禁用控件、非交互内容和 `pointer-events:none` 的目标不报：后者本来就不接收指针，命中落空不能归因于遮挡。`visibleBounds` 缺失（旧采集或 mock）时退回 `bounds`；为 `null` 或非正面积则跳过。
2. 遍历 `hitTests`：`withinTarget === true` 表示实际命中目标自身或其后代（包括按钮内的图标、文字子节点），不算遮挡。`withinTarget !== true` 且有 `hitSelector` 的点先记为被拦截。
3. 命中获准遮挡层或其子层时按允许处理。由 `hitSelector`、结构路径和 `hitAncestors` 中的祖先 ID 共同核对。若核心五点均无异常，追加 `edgeHitTests` 中四个距边 8% 的点。
4. 受阻点数为零或 `blockedPoints / sampledPoints < minBlockedRatio` 时跳过。发现核心遮挡按五点计算，补测时按九点计算。几何交集另记为 `intersectionRatio`。
5. 按 `hitSelector` 汇总实际命中的遮挡元素：`selector`、`bounds`（取 `hitBounds`）、`hitPoints`、`intersection`（`visibleBounds ∩ hitBounds` 的正面积矩形）、`intersectionArea`、`intersectionRatio`（交集面积 / 可见区面积）。这只是候选遮挡范围的矩形近似；**触发条件是 `hitTests` 的真实命中，而不是矩形相交**。
6. 输出 `affectedPoints`（每个非预期遮挡点的 `{ x, y, hitSelector }`）、`sampledPoints`、`blockedPoints`、`blockedRatio`、`threshold`、`occluders` 与 `reason`；顶层 `bounds` 保留目标完整矩形，`visibleBounds` 保留有效采样区。

补充：若缺 `hitBounds`（旧采集或 mock），仍以真实命中判定并记录点数，但该遮挡元素的 `bounds`、`intersection`、`intersectionArea`、`intersectionRatio` 为 `null`。若某点 `withinTarget !== true` 但 `hitSelector` 为空，无法归属遮挡者，不计入。

### 4.3 输出字段与真实示例

| 字段 | 含义 |
| --- | --- |
| `selector`、`bounds`、`visibleBounds` | 被遮挡目标、完整矩形、参与采样的可见区 |
| `level`、`unit`、`threshold` | `'error'`、`'CSS px'`、`minBlockedRatio` 当前值 |
| `measured.sampledPoints`、`blockedPoints`、`blockedRatio` | 采样点总数、非预期遮挡点数、两者之比 |
| `measured.threshold`、`allowedPoints` | 生效的占比阈值；被 `allowedOccluders` 忽略的点数（仅当大于 0 时出现） |
| `measured.occluders[]` | 每个遮挡元素：`selector`、`bounds`（`hitBounds`）、`hitPoints`、`intersection`、`intersectionArea`、`intersectionRatio` |
| `measured.affectedPoints[]` | 影响点明细：`x`、`y`、`hitSelector` |
| `reason` | 中文判定理由，含命中比例、点数与遮挡元素 |

`node scan.mjs config/demo.json artifacts/review-demo` 的 `desktop-pairs` 实际 finding（`ruleId` 由执行器补，`affectedPoints` 的 5 个点均为 `#cover`）：

```json
{
  "selector": "#overlap-defect",
  "bounds": { "x": 983, "y": 359, "width": 142, "height": 48 },
  "visibleBounds": { "x": 983, "y": 359, "width": 142, "height": 48 },
  "measured": {
    "unit": "CSS px",
    "sampledPoints": 5,
    "blockedPoints": 5,
    "blockedRatio": 1,
    "threshold": 0,
    "occluders": [{
      "selector": "#cover",
      "bounds": { "x": 983, "y": 359, "width": 142, "height": 48 },
      "hitPoints": 5,
      "intersection": { "x": 983, "y": 359, "width": 142, "height": 48 },
      "intersectionArea": 6816,
      "intersectionRatio": 1
    }],
    "affectedPoints": [
      { "x": 1054, "y": 383, "hitSelector": "#cover" },
      { "x": 1018.5, "y": 371, "hitSelector": "#cover" },
      { "x": 1089.5, "y": 371, "hitSelector": "#cover" },
      { "x": 1018.5, "y": 395, "hitSelector": "#cover" },
      { "x": 1089.5, "y": 395, "hitSelector": "#cover" }
    ]
  },
  "threshold": 0,
  "unit": "CSS px",
  "level": "error",
  "reason": "可见区 5 个采样点中 5 个被 #cover 拦截（100%），交互目标被非预期遮挡",
  "ruleId": "unexpected-overlap"
}
```

### 4.4 正反例与验证

样例与测试：公共演示页 `demo/index.html`（`config/demo.json`）、设计允许的模态弹层 `fixtures/overlap-modal.html`（`config/overlap.json`）、`tests/rules/overlap.test.mjs`（模拟上下文与真实采集 JSON）、`tests/rules/overlap.browser.test.mjs`（真实浏览器）。

```powershell
npm test
npm run test:rules
npm run scan -- config/demo.json
npm run scan -- config/overlap.json
npm run acceptance
```

| 样例 | 输入/配置 | 预期与实际 |
| --- | --- | --- |
| 正常按钮 `#overlap-normal` | 演示页正常组；5 点均 `withinTarget: true`（命中自身） | 0 条遮挡，符合 |
| 异常按钮 `#overlap-defect` | 演示页异常组，`#cover` 覆盖全按钮 | 1 条 `unexpected-overlap`；5/5 点命中 `#cover`，`blockedRatio: 1`，遮挡矩形与可见区相同（面积 6816，比值 1） |
| 命中按钮自身子元素 | 单测：`withinTarget: true`，`hitSelector` 为 `#button > span#icon`，另有矩形相交元素 | 0 条，符合（矩形相交只做候选，最终看真实命中） |
| 设计允许的模态弹层 | `config/overlap.json`：`allowedOccluders: ["#modal-layer"]`；背景 `#background-action`、`#background-action-2` 被弹层或其子元素命中 | 遮挡点为 0 条；弹层内 `#modal-cancel`、`#modal-confirm` 也正常 |
| 同一模态页面不给允许名单 | 浏览器测试传入 `{ enabled: true }` | 报 2 条（`#background-action`、`#background-action-2`），每点 5/5 被 `#modal-layer` 或其子元素拦截；弹层自身按钮不报 |
| 部分遮挡与阈值 | 单测：5 点中 1 点被 `#cover` 命中 | `blockedPoints: 1`、`blockedRatio: 0.2`；`minBlockedRatio: 0.2` 报，`0.21` 不报 |
| 非目标 | 非交互、禁用、不可见、`pointerEvents: 'none'`、无采样点、`visibleBounds: null` | 全部跳过，0 条 |

PR #5 阶段的本地记录使用 Windows、Node.js v24.22.3、Edge 159.0.4402.55，记录日期为 2026-12-21。当前验收见[A 的联调记录](A-联调验收.md)。

- `node --test --test-concurrency=2`：**PR #5 阶段 53 项全部通过**（原 41 项 + 遮挡 10 项单元/采集测试 + 2 项浏览器测试）。
- `node scan.mjs config/demo.json artifacts/review-demo`：`desktop-pairs`、`mobile-pairs`、`defect-only` 各 4 条（四条规则各 1 条，含 `unexpected-overlap:#overlap-defect`），`normal-only` 0 条，退出码 0。
- `node scan.mjs config/overlap.json artifacts/review-overlap`：`overlap-modal-allowed` ok，0 条问题，退出码 0。
- `node scripts/acceptance.mjs artifacts/acceptance-check`：`passed: true`，四规则全部登记；`full` 12 条（每规则 3 条），`touch-off` 3 条（不再有触控），`load-failure` 4 条并保留后续场景，`rule-error` 3 条且仅触控失败、其余规则结果保留；后两批退出码 1 符合预期。

### 4.5 已知局限与忽略条件

- **有限采样**　先判断五个核心点，再按需要补测四边，能识别边界测试中右侧 16% 遮挡。比采样间距更窄的局部拦截仍可能漏检。形状外的点不算遮挡。
- **只记录最上层命中**：`document.elementFromPoint` 每点返回最上层元素；更下层的遮挡层不可见，不会分别列出。`pointer-events: none` 的装饰层不拦截指针，不算遮挡（纯视觉重叠不在本规则范围）。
- **只检查交互目标**：只检查 `interactive` 的可见、未禁用元素；非交互文字/图片的遮挡不在本规则内。目标被视口或裁切祖先裁掉的部分不采样（`visibleBounds` 之外不参与），完全不可见的目标无 `hitTests`，跳过。
- **设计允许的遮挡必须显式声明**：采集字段不包含 `role="dialog"`、`aria-modal` 等语义，规则无法自动判断弹层是否合乎设计；需在配置的 `allowedOccluders` 填 `capture` 中的 `hitSelector` 精确值或祖先 id 前缀（DOM 结构变化后选择器路径也可能变化）。模态样例见 `fixtures/overlap-modal.html`。
- **默认只要有一个非预期遮挡点就报**（`minBlockedRatio: 0`）；如果 D 的标签认为局部遮挡可接受，可在配置里提高阈值并在规则说明记录依据。
- 只反映采集快照时的命中；截图后的异步出现/消失、伪元素、iframe 与 Shadow DOM 内部、Canvas 绘制内容等仍受 A 的驱动采集范围限制。`hitTests` 对滚动/裁切后的 `visibleBounds` 采样，不另加滚动量。

## 5 归档材料和复测

以下材料与当前检测实现配套。

- **技术路线预实验**：[`docs/B-技术路线对照.md`](./B-技术路线对照.md)、`fixtures/route-compare.html`、`config/route.json`、`scripts/route-compare.mjs`，原始数据与截图归档在 [`docs/examples/route/`](./examples/route/summary.json)。
- **设计文档供稿**：[`docs/B-设计文档-2.4-2.6.md`](./B-设计文档-2.4-2.6.md)（2.2 的 B 部分、2.4 模块/实体、2.5 异常分支片段、2.6 调用/提供接口、单规则异常样例、代码锚点）；Mermaid 图源在 `docs/mermaid/b-2.4-plugin-entities.mmd`、`docs/mermaid/b-2.6-single-rule-error.mmd`。
- [四规则答辩稿](./P04答辩PPT.pptx)与[预览版](./P04答辩PPT.pdf)包含工程验收、性能对照和实验边界。

D 的初测在布局规则中发现一处嵌套滚动误报和一处边缘遮挡漏报。修复后按方向判断能否滚动到达，并在核心五点无意外拦截时检查四边。两项复测均符合预期，默认阈值保持不变。

检测实现 `7abf61b` 与演示复验版 `edd7a01` 共通过 69 项自动化测试与 7 批验收。综合演示页仍复现 24 CSS px 越界和 5/5 受阻。另见[四处边界的初测与回归](D-独立评估与源码追踪.md)。
