# P04 插件机制与布局规则设计 · 成员 B

本稿对应详细分工计划书第五节，记录首轮交接（第 1–2 天）的插件契约、最小插件示例和 `layout-overflow` 规则 v1。采集字段与调度接口来自 A 的 `feature/driver`（PR #1，提交 `cca4ac50`）。非预期遮挡规则、差异样例修复和后续联调在下一轮补充。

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

已按 `feature/driver`（`cca4ac50`）的 `src/driver/dom.mjs` 与 `docs/examples/save/captures/*.json` 核对：坐标统一为 CSS px，原点视口左上角；`container` 是元素的直接父元素。我在本机用该分支跑过 `npm run test:driver`（8/8 通过）与 `npm run scan`，输出与 A 的交接文档一致。

| 规则 | 字段 | 用途 | 现状 |
| --- | --- | --- | --- |
| 溢出 | `element.selector`、`visible`、`bounds` | 定位、跳过不可见、计算四条边 | 已有 |
| 溢出 | `element.container.selector`、`container.bounds` | 越界边界与判定理由 | 已有（直接父元素） |
| 溢出 | `container.overflowX/overflowY`、`clientWidth/Height`、`scrollWidth/Height` | 判断哪一轴按设计可滚动 | 已有 |
| 通用 | `context.viewport`、`scroll`、`devicePixelRatio`、`visualViewport`、`image`、`screenshot` | 坐标系、截图对齐、环境记录 | 已有 |
| 遮挡 | `element.visibleBounds` | 目标有效区域与采样范围 | 已有（与视口、裁切祖先相交的近似） |
| 遮挡 | `element.hitTests[{ x, y, hitSelector, withinTarget }]` | 有效区域实际命中，`withinTarget` 用 `node.contains(hit)` 判断，自身子元素命中算真 | 已有（中心 + 四象限中心共 5 点） |
| 遮挡 | 命中对象的 `bounds` / 属性 | 报告遮挡元素覆盖范围、先做矩形交集筛候选 | **待补**：`hitSelector` 只有选择器；遮挡层未列入 `scenario.selectors` 时不在 `elements` 中。建议每个采样点补 `hitBounds` 或可按 selector 查到的命中元素记录 |
| 遮挡 | `pointerEvents` | 目标设 `pointer-events:none` 时命中会落空，但不算遮挡；需要忽略条件 | **待补**（或规则约定只检查 `interactive && !disabled`） |
| 溢出/遮挡 | 祖先链 / 最近滚动容器 | 支持指定任意外层容器、嵌套滚动容器 | **待补**：当前只有直接父元素；v1 规则只用直接父元素 |

上述三项“待补”已在 PR #1 的 B 侧接口复核里向 A 提出，不阻塞第 1–2 天交付。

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

3. **设计允许的滚动**：若容器在 x 轴可滚动（`overflowX ∈ {auto, scroll, overlay}` 且 `scrollWidth > clientWidth`），该轴的 `left/right` 都按 0 处理；y 轴同理（`overflowY` 且 `scrollHeight > clientHeight`）。只要有一轴可滚动，就整轴不报——例如横向列表滚到 `scrollLeft = 120` 时子项坐标为负，这是正常滚动结果，不是左侧越界。
4. 只在 `overflow[side] > tolerance`（内部加 `1e-6` 防浮点噪声）时把该方向计入 `directions`；都未超过则不出 finding。
5. 有方向超限时对照 `element.bounds` 生成一条 finding；数值显示四舍五入到 0.01，`reason` 用中文说明每侧数值、容器与容差。

约定：`overflow: hidden / clip` 仍会报溢出（内容被裁切/盖住本身就是问题）；`auto / scroll` 但没有实际可滚动溢出（`scrollWidth <= clientWidth`）时不豁免。边界取 border box 而不是 `clientWidth`；`clientWidth` 等只用于判断“这一轴是不是可滚动”。

### 3.3 输出字段（`measured`）

| 字段 | 含义 |
| --- | --- |
| `unit` | `'CSS px'` |
| `boundary` | 固定 `'container'`（v1 只按直接父容器判） |
| `container.selector`、`container.bounds` | 判定用的容器与边界矩形 |
| `container.overflowX/overflowY`、`scrollableAxes` | 容器滚动策略、实际可滚动的轴（`['x']`、`['y']` 或 `[]`） |
| `tolerance` | 本次生效的容差（与顶层 `threshold` 相同） |
| `overflow` | `{ top, right, bottom, left }`，已把被滚动豁免的轴置 0、负值截为 0、四舍五入到 0.01 |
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

`npm run test:rules` 运行 `tests/plugins/runner.test.mjs`、`tests/rules/overflow.test.mjs`、`tests/rules/overflow.browser.test.mjs`：纯模拟上下文验证 24 CSS px 的几何样例、容差与滚动豁免；真实浏览器采集验证同一入口下的三种场景。最近一次本地实际结果（Windows、Node.js v24.22.3、Edge、2026-12-19）：

| 场景 ID | 页面与视口 | 待测元素 | 预期 | 实际 |
| --- | --- | --- | --- | --- |
| `overflow-defect` | `fixtures/layout-overflow-defect.html`，320×480 | `#overflow-card` | `ok`，1 条 `layout-overflow`：容器 `#layout-overflow-container` 宽 320（右边缘 320），卡片宽 344（右边缘 344）→ 右侧溢出 24 CSS px | `ok`，1 条；`directions:['right']`、`maxOverflow:24` |
| `overflow-fit` | 同一页面 `?fit`，320×480 | `#overflow-card` | `ok`，0 条：卡片宽度改 320，右边缘对齐 | `ok`，0 条 |
| `overflow-scroll` | `fixtures/layout-overflow-scroll.html`，320×480，容器 `scrollLeft=120` | `#overflow-list` 及 `.tile` | `ok`，0 条：列表宽 548、容器 `overflow-x:auto` 且 `scrollWidth 548 > clientWidth 320`，越界属于允许滚动 | `ok`，0 条；采集显示列表右边缘 428 > 容器右边缘 320，`x` 轴被豁免，滚动后负 x 未报警 |

以上结果是在 `feature/layout`（包含 A 的 `feature/driver`）上跑出的；换版本重跑时请记录 commit 与配置。D 复核时可直接用 `artifacts/layout/report.json`、`captures/` 与 `screenshots/` 对照期望表。

本轮的批次结果、采集 JSON 和三张截图已存档在 [`docs/examples/layout/`](./examples/layout/)（入口为 `index.html` 和 `report.json`，图片使用相对路径，可整目录复制）。

### 3.5 已知局限

- **只比较直接父容器**：若元素外层还有更合适的指定容器或嵌套滚动容器，v1 拿不到它的边界与滚动策略（见第 2 节待补字段）；可能出现按直接父容器报出、但按外层容器本应豁免（或相反）的情况。
- **按轴豁免较粗**：容器某轴可滚动时，该轴上的所有越界都不报；如果容器意外地把不该滚的内容设成 `auto`，规则按约定视为设计允许，需要 D 在标签里说明或后续增补更细的判定。
- **不单独做文档/视口级溢出**：页面没有容器、或直接父容器比视口宽时，不会按视口边界另算；翻页滚动导致的视口外坐标也不在 v1 的判定范围。
- **只判盒子几何**：不检查 `outline`、阴影、伪元素、Canvas 内容；`bounds` 来自 `getBoundingClientRect`，已包含 transform 后的视觉盒子；不看 z-index/绘制顺序（属于遮挡规则）。
- **不覆盖 RTL/负向滚动等特例**；默认容差 0 时若页面有亚像素舍入，可在配置里给 `tolerance` 设一个小值（如 0.5），并在规则说明记录依据。
- 只检查 `scenario.selectors` 采到的元素，`waitFor`/选择器写错会表现为零条，应先看采集 JSON 与 `status`。

### 3.6 下一步

- 按第 2 节向 A 确认的三个字段，实现 `unexpected-overlap`：先按矩形交集筛候选，再用 `hitTests` 核对目标有效区域；正例为固定层盖住按钮，反例包括“命中自身子元素”和设计允许的模态弹层；写明 5 点采样盲区与忽略条件。
- 用 D 的误报/漏报样例固定页面、尺寸和配置后修复判定，并把结论补进本稿与测试。
