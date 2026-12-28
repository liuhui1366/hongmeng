# 成员 C 模块设计与交接（触控、文字截断、报告）

对应 `P04详细分工计划书.md` 第六节与第十节 2.4—2.7 的 C 部分。本稿保留模块细节，已汇入[完整设计文档](P04项目组-赛道一-开发设计文档.pdf)。

## 1. 模块与文件

| 文件 | 内容 |
| --- | --- |
| `src/rules/touch.mjs` | 触控目标过小规则 `small-touch-target`（加固：触发方向 `kind`、`level`） |
| `src/rules/text.mjs` | 非预期文字截断规则 `unexpected-text-truncation`（使用 hasText 与 textMetrics） |
| `src/report/report.mjs` | 正式报告 `writeReport`：HTML + JSON + captures 落盘、汇总、筛选、截图标注；兼容 B 的 `layout-overflow` 测量结构 |
| `fixtures/text.html`、`config/text.json` | 文字截断正反例页面与场景配置 |
| `tests/rules/touch.test.mjs`、`tests/rules/text.test.mjs`、`tests/report/report.test.mjs` | C 的规则与报告单元测试 |
| `scanner.mjs` 和 `scan.mjs` | 默认启用触控、溢出、遮挡、文字四条规则，命令行调用 `writeReport` 生成报告 |
| `package.json`、`README.md` | `test:rules` 合并 B/C 测试脚本与使用说明 |
| `docs/C-设计文档-2.4-2.7.md` / `.docx`、`docs/images/c/`、`docs/mermaid/c-*.mmd` | 设计文档 2.4—2.7 供稿、UI 截图与图源（供 D 汇编） |

## 2. 两条规则

### 2.1 触控目标过小（`small-touch-target`）

- 对可见、可交互且未禁用的目标，检查 `touchBounds ?? bounds` 的宽高，任一边小于 `minSize` 就报告。
- 参数：`minSize` 默认 44 CSS px，必须为正有限数，否则抛错。
- 输出字段：`selector / bounds / measured{width,height} / threshold / unit:'CSS px' / kind:'width'|'height'|'both' / level:'error' / reason`。`kind` 说明触发的是宽、高还是两者。
- 边界：43×44 报、44×44 不报、44×43 报；隐藏、禁用、非交互不报；无 `bounds` 的元素跳过。
- 以 `bounds` 保留原始矩形。对可定位的绝对定位伪元素，候选框须包住目标，且扩展区域的中心及周边九点均命中才采用 `touchBounds`。复杂变换与事件代理仍需复核。

### 2.2 非预期文字截断（`unexpected-text-truncation`）

先排除 hasText 为 false 的元素，再使用 textMetrics 判断。旧版采集缺少该字段时沿用几何判断，不读取正文。

1. 可见元素且 `hasText !== false`、`textMetrics` 存在；`clientWidth > 0 && clientHeight > 0`（跳过 inline/零尺寸）。
2. 分别计算横纵方向的内容尺寸差。差值超过 `tolerance`（默认 1 CSS px）且对应方向为 `hidden` 或 `clip` 时，再核对 `textOverflowPx`。有文字片段测量时，还要求该方向的文字越界量超过容差。
3. 单行 `nowrap` 或 `pre` 配合 `ellipsis` 允许横向省略，正数 `line-clamp` 允许纵向截行。所有裁切方向都符合设计时输出 `info`，可用 `includeInfo:false` 关闭。若任一方向意外裁切，仍报告 `error`。

输出字段：`selector / bounds / measured{clientWidth,clientHeight,scrollWidth,scrollHeight,textOverflowPx?} / unit:'CSS px' / direction:'horizontal'|'vertical'|'both' / level / reason / whiteSpace / textOverflow / lineClamp`，附带 `visibleBounds`。

**判定范围**：
- 快照只保存可渲染文字是否存在和片段的越界距离，既过滤纯图形，又区分装饰带与文字本身越界。正文不会写入快照。
- 可在采集文件的 clippedBy 中查看最近裁剪祖先。本规则只判断元素自身的裁切。
- 不检查 `display`，只能靠 `clientWidth/Height > 0` 排除 inline；
- 当前回归按默认容差、44 CSS px 触控阈值和允许省略配置复测。详见 [原始标签与复测口径](D-独立评估与源码追踪.md)。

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
- 与 A 的采集契约：使用 `bounds / visibleBounds / container / hasText / textMetrics / image / environment`；单位 CSS px，视口左上原点，截图 scale 1。
- 驱动已经提供 hasText、clippedBy、display、fontSize 和 lineHeight，采集文件可用于复核。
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

当前 `npm run test:all` 完成冒烟检查和 69 项自动化测试。[综合页验收](examples/acceptance/full/report.json)在桌面、窄屏、仅正常、仅异常分别报告 4、4、0、4 条。`config/text.json` 报告两条缺陷和两条设计允许信息。

## 6. 已归档的设计和演示材料

- [设计供稿](C-设计文档-2.4-2.7.md)含 2.4 模块实体、2.5 时序、2.6 接口和 2.7 界面，附[可编辑版](C-设计文档-2.4-2.7.docx)。
- [视频和分镜](C-项目视频录制流程.md)演示场景筛选、错误定位、回归和性能结果。
- [部分失败报告](examples/acceptance/overlap-error/index.html)保留触控、溢出和文字结果。[页面缺失报告](examples/acceptance/load-failure/index.html)分别显示失败和继续执行的场景。
- [390 像素宽的报告](images/c/2-7-report-narrow.png)选中了 `defect-only` 和“非预期遮挡”。顶部保留整批 12 条问题，当前卡片展示 4 条中的 1 条，截图仅保留对应的红框。

## 7. 四规则报告与回归

用 `npm run check:offline` 打开已归档的本地 HTML。脚本在浏览器断网状态下验证按钮操作、图片解码、附件路径、卡片计数、规则错误、问题与截图红框，并检查页面是否出现横向滚动。运行结果保存在 `artifacts/offline/summary.json`，可与[归档记录](examples/offline/summary.json)对照。

运行 `npm run test:rules`。真实浏览器中，80 px 宽的纯图形容器包含宽 100 px 的子块，只有同页的超长标题触发文字截断。非预期遮挡报告按遮挡元素列出命中点数，比例按受阻点数除以实际采样点数计算。
