# 成员 C 模块设计与交接（触控、文字截断、报告）

对应 `P04详细分工计划书.md` 第六节与第十节 2.4—2.7 的 C 部分。本稿覆盖当前代码与验证结果，作为后续并入设计文档的素材。

## 1. 模块与文件

| 文件 | 内容 |
| --- | --- |
| `src/rules/touch.mjs` | 触控目标过小规则 `small-touch-target`（加固：触发方向 `kind`、`level`） |
| `src/rules/text.mjs` | 非预期文字截断规则 `unexpected-text-truncation`（v0，基于 A 的 `textMetrics`） |
| `src/report/report.mjs` | 正式报告 `writeReport`：HTML + JSON + captures 落盘、汇总、筛选、截图标注；兼容 B 的 `layout-overflow` 测量结构 |
| `fixtures/text.html`、`config/text.json` | 文字截断正反例页面与场景配置 |
| `tests/rules/touch.test.mjs`、`tests/rules/text.test.mjs`、`tests/report/report.test.mjs` | C 的规则与报告单元测试 |
| `scan.mjs`（A/B 已合入 main 后，C 追加接入改动） | 注册 `textRule`（与 `touchRule`、`overflowRule` 并列），报告回调改为 `writeReport` |
| `package.json`、`README.md` | `test:rules` 合并 B/C 测试脚本与使用说明 |
| `docs/C-设计文档-2.4-2.7.md` / `.docx`、`docs/images/c/`、`docs/mermaid/c-*.mmd` | 设计文档 2.4—2.7 供稿、UI 截图与图源（供 D 汇编） |

## 2. 两条规则

### 2.1 触控目标过小（`small-touch-target`）

- 输入：`elements[]`（A 的 `readPage` 产出）。判定：`interactive && visible && !disabled && (bounds.width < minSize || bounds.height < minSize)`。
- 参数：`minSize` 默认 44 CSS px，必须为正有限数，否则抛错。
- 输出字段：`selector / bounds / measured{width,height} / threshold / unit:'CSS px' / kind:'width'|'height'|'both' / level:'error' / reason`。`kind` 说明触发的是宽、高还是两者。
- 边界：43×44 报、44×44 不报、44×43 报；隐藏、禁用、非交互不报；无 `bounds` 的元素跳过。
- 局限：只度量输入矩形（盒模型），命中区域（padding、伪元素、事件代理放大）看不到；`inline` 元素尺寸不可靠。

### 2.2 非预期文字截断（`unexpected-text-truncation`，v0）

只用 A 已采集的 `textMetrics`，**不读取正文内容**（A 的采集有意不序列化文本，见 `tests/driver/dom.test.mjs`）。判定分三步：

1. 可见元素且 `textMetrics` 存在；`clientWidth > 0 && clientHeight > 0`（跳过 inline/零尺寸）。
2. 溢出：`scrollWidth - clientWidth > tolerance`（横向）或 `scrollHeight - clientHeight > tolerance`（纵向），`tolerance` 默认 1 CSS px；且对应 `overflowX/Y ∈ {hidden, clip}`。`auto/scroll/visible` 不算"被裁掉看不见"。
3. 是否设计允许：`line-clamp` 数值 > 0 且纵向裁切 → 允许；`white-space: nowrap|pre` 且 `text-overflow: ellipsis` 且横向裁切 → 允许。允许项输出 `level:'info'`（报告里折叠显示、不计入问题数），可用 `includeInfo:false` 关闭；其余输出 `level:'error'`。

输出字段：`selector / bounds / measured{clientWidth,clientHeight,scrollWidth,scrollHeight} / unit:'CSS px' / direction:'horizontal'|'vertical'|'both' / level / reason / whiteSpace / textOverflow / lineClamp`，附带 `visibleBounds`；若驱动以后提供 `text` 会一并带上。

**已知局限（等 A 补字段后升级）**：
- 无法确认元素是否真的承载文字（例如只有图片/背景的 `overflow:hidden` 容器可能被误报）——需要 `hasText`（布尔）而非正文；
- 无法指出是哪一层裁剪祖先——现在只有直接父元素的 `container` 与 `visibleBounds`；
- 不检查 `display`，只能靠 `clientWidth/Height > 0` 排除 inline；
- 阈值容差与"设计允许"的判定是工程初值，最终需结合 D 的标注样例评估（正反例见 `config/text.json`）。

## 3. 正式报告 `writeReport({ runs, config, outputDir, started })`

接入：`scan.mjs` 的 `report` 回调。行为：

- 每条 run 的原始 `context` 单独写入 `captures/<scenarioId>.json`，从 `report.json` 移除；把 `viewport / scroll / devicePixelRatio / image / environment` 摊平到 run 上（与 A 的联调导出兼容）。
- `report.json`：`schemaVersion: 1`、`mode`（取自 `environment.mode`，缺省 `browser-viewport`）、`config`、`runs[]`、`summary`、`timings{reportMs,batchMs}`。
- `summary`：`scenarios / ok / partial / failed / findings / info / byRule`；`findings` 只统计 `level !== 'info'`，`byRule` 为各规则的问题数。
- `index.html`：离线单文件内联 CSS/JS，无 CDN；顶部汇总与筛选（场景、规则、只看失败/部分失败），卡片展示截图（红框按 CSS px 百分比叠加，原图可直接用 `bounds`）、问题列表（实测值/阈值/触发方向/理由）、设计允许信息折叠区、规则失败详情；状态三态 `ok / partial / failed` 区分，`failed` 不渲染问题列表而显示失败阶段与错误。
- 相对路径：`screenshots/<id>.png`、`captures/<id>.json`；导出目录可整体复制到别处打开。
- 安全：所有文本经 HTML 转义；ruleId/selector 作为 `data-*` 也转义。

## 4. 接口与数据契约

- 规则接口（B 的执行器负责调用并添加 `ruleId`）：`run(context, options) → finding[]`。两条规则都不依赖页面对象，仅读 `context.elements`/`textMetrics`。
- 报告接口：`writeReport({ runs, config, outputDir, started }) → result`。`runs[]` 由调度器产出（`scenario / status / findings / ruleErrors / stage / error / timings / screenshot / context`）。
- 与 A 的采集契约：使用 `bounds / visibleBounds / container / textMetrics / image / environment`；单位 CSS px，视口左上原点，截图 scale 1。
- 需要 A 后续补充（优先级从高到低）：`hasText` 布尔（不序列化正文）、最近裁剪祖先 `clippedBy{selector,bounds}`（现有 `visiblePart` 已遍历 overflow 祖先但未暴露）、`display`、`fontSize`、`lineHeight`。
- B 的 `runner.mjs` 已合入 main，单规则异常隔离返回 `{findings, ruleErrors}`；调度器产出 `partial`，报告已按该结构渲染。
- 报告对 B 的 `layout-overflow` finding（`measured.overflow/directions/container/maxOverflow`）做了专门渲染，不会出现 `[object Object]`；无 `level` 字段的规则 finding 按 error 统计。

## 5. 运行与测试

```powershell
npm ci
npm test
npm run test:driver
npm run test:rules
npm run scan -- config/save.json
npm run scan -- config/text.json
```

当前分支（已基于 A+B 合入后的 `main` `b957e26` 变基）实测：`smoke` 通过；`test:driver` 8 项通过；`test:rules` 25 项通过（含 B 的 runner/overflow 与 C 的 10 项）；`tests/demo.test.mjs` 2 项通过；`config/save.json` 输出窄屏 1 条/宽屏 0 条；`config/layout.json` 缺陷 1 条、正常 0 条、可滚动 0 条；`config/text.json` 输出 2 条问题 + 2 条设计允许信息；`config/demo.json` 异常组 3 条（触控/溢出/文字）、正常组 0 条；`config/recovery.json` 如设计超时后继续执行（退出码 1）。

## 6. 后续工作（第 6 天设计文档素材）

- 2.4 模块功能描述：触控/文字规则与报告模块的标识、类型、目的、功能、处理，以及调用关系图。
- 2.5 业务/实现流程：查看问题与导出报告用例的顺序图。
- 2.6 调用接口/提供接口清单（本文件第 4 节可改写为表格）。
- 2.7 UI 设计：候选版报告截图，标注筛选区、问题列表、截图定位、运行失败提示。
- 视频脚本：分工 → 输入场景 → 自动检测 → 缺陷定位 → 实验结果；报告截图交 B 用于答辩 PPT。
