# 成员 C · P04 项目视频录制流程

> 负责人：成员 C（姚泽宇）｜对应计划书第 6 天“录制并导出项目视频”
> 目标：录制一段 4—5 分钟、可直接给组长/B 剪辑使用的项目视频，覆盖：团队分工 → 输入场景 → 自动检测 → 缺陷定位 → 实验结果。

## 0. 录制前检查（最重要）

1. **确认录制基线**：PR #3（C 的规则与正式报告）目前可能还未合并到 `main`。**不要直接在旧 `main` 上录**，旧 main 没有文字规则和 `writeReport`。两种选择：
   - 等刘辉合并 PR #3 后，切到 main 并更新：`git fetch sshgithub && git switch main && git merge --ff-only sshgithub/main`；
   - 若马上要录，直接用本地已含 C 代码的 `feature/report`（提交 `7d36c63`）。
2. **确认遮挡规则状态**：`src/rules/overlap.mjs` 当前仍是占位。B 若尚未补齐遮挡规则，视频中只演示已实现的触控、布局溢出、文字截断三条规则，**不要声称“四类缺陷全部自动检出”**。若 B 已合并遮挡规则，更新代码并按实际规则数更新结果。
3. **向队友收素材**：向 D 要独立评估结果（误报/漏报、耗时、一致性）；向 B 要 PPT/规则素材；向 A 要运行环境说明。D 未交付前不要编造评估数字，改口播“独立评估由 D 后续完成”。
4. **清场**：关闭聊天/浏览器隐私页/系统通知；清空终端；浏览器缩放 110%–125%；终端字体 16–18pt。录制文件建议保存为 `P04_C_项目视频_v1.mp4`。
5. **录屏工具**：本机未安装 OBS，可用 PowerPoint（插入 → 屏幕录制）或 Windows 11 截图工具（Win+Shift+S → 摄像机图标，录全屏+麦克风）。分辨率 1920×1080 或 1600×900，先试录 10 秒回放确认声音和画面。

## 1. 启动与预演（录制前 2 分钟）

在 PowerShell 执行：

```powershell
cd "C:\Users\26967\Desktop\dsh\开源鸿蒙\大作业\hongmeng"
chcp 65001
npm ci
npm test
npm run test:rules
npm run test:driver
npm run scan -- config/demo.json artifacts/demo
npm run scan -- config/text.json artifacts/text
npm run scan -- config/recovery.json artifacts/recovery
```

预期结果：

| 命令 | 预期 |
| --- | --- |
| `npm test` | `Smoke checks passed` |
| `npm run test:rules` | 26 项通过（B 的 runner/溢出 + C 的规则/报告） |
| `npm run test:driver` | 8 项通过 |
| `demo.json` | `desktop-pairs ok 3 条问题`、`mobile-pairs ok 3 条问题`、`normal-only ok 0 条问题`、`defect-only ok 3 条问题` |
| `text.json` | `text-360 ok 2 条问题（2 条设计允许信息）` |
| `recovery.json` | `missing-target failed ... wait ... #missing`，其余场景 ok；**退出码 1 是设计预期，不是错误** |

打开页面（PowerShell）：

```powershell
Start-Process .\demo\index.html
Start-Process .\artifacts\demo\index.html
Start-Process .\artifacts\text\index.html
Start-Process .\artifacts\recovery\index.html
```

> 如果 `demo.json` 的条数因 B 后续加入遮挡规则而增加，以实际输出为准，并在视频中按实际数字讲。

## 2. 录制操作

### 2.1 开始录制

- **PowerPoint**：新建演示 → 插入 → 屏幕录制 → 选择录制区域（全屏或浏览器窗口）→ 开始录制；录完停止并把片段保留在 PPT，最后“文件 → 导出 → 创建视频”导出 MP4。
- **Windows 11 截图工具**：Win+Shift+S → 切换到“录制视频”图标 → 选定全屏区域 → 开始 → 完成后保存 MP4。
- 先录 10 秒试片，回放确认有声音、鼠标可见、文字清晰。

### 2.2 分镜脚本（约 5 分钟）

| 时间 | 画面 | 操作 | 口播要点 |
| --- | --- | --- | --- |
| 0:00–0:30 | 标题页/PPT | 展示项目名称与团队分工 | “P04 Web 多屏适配智能检测工具。组长统筹与提交，A 负责浏览器驱动与批量调度，B 负责插件机制与布局规则，C 负责触控/文字截断与报告，D 负责独立测试评估与文档。当前基线是 OpenHarmony 大作业仓库的 … 版本。” |
| 0:30–1:00 | 浏览器 demo 页面 | `Start-Process .\demo\index.html`；点击“全部对照/仅正常/仅异常” | “我们用同一个 demo 页面模拟多屏场景：横向溢出、元素遮挡、触控目标过小、文字截断各有正常/异常对照。” |
| 1:00–1:40 | 终端 | `Clear-Host`；执行 `npm run scan -- config/demo.json` | “一条命令加载页面，按配置的视口批量采集；扫描器注册触控、布局溢出、文字截断规则，规则异常被隔离并记录为 ruleErrors。” |
| 1:40–2:40 | 报告 `artifacts\demo\index.html` | 顶部汇总 → 场景下拉选 `defect-only` → 展示 3 个红框 → 看问题列表 → 点开采集 JSON/原始截图 | “报告按场景展示：实测视口、截图红框、规则 ID、实测值/阈值/原因。异常场景命中 `small-touch-target`、`layout-overflow`、`unexpected-text-truncation`；正常场景零问题；所有结果来自同一配置和版本。” |
| 2:40–3:20 | 报告 `artifacts\text\index.html`（或终端重跑 `text.json`） | 展示 2 条 error + 2 条 info，展开“设计允许的省略” | “这是 C 的文字截断规则：`#truncate` 纵向 22 CSS px、`#cut` 横向 175 CSS px 被判为非预期裁切；`#ellipsis` 和 `#clamp` 是设计允许的省略，作为 info 折叠，不计入问题；可滚动容器 `#scroll` 不报警。” |
| 3:20–4:00 | 终端 + `artifacts\recovery\index.html` | 执行 `npm run scan -- config/recovery.json`；打开报告并选 `missing-target`；若 D 有结果，切到 D 的指标页 | “采集超时场景显示运行失败及失败阶段 wait；后续场景继续执行，整批退出码为 1。规则失败时场景为 partial，成功规则结果保留并在报告中显示规则错误。D 的独立评估结论（如已提供）是…。” |
| 4:00–4:40 | 终端/测试输出或文档 | 运行 `npm run test:rules`、`npm run test:driver`（或展示 D 的评估表） | “自动化验证：26 项规则/报告测试、8 项驱动测试、2 项 demo 测试通过；报告输出包含 `schemaVersion`、summary、timings 和 captures，D 可直接用 report.json 做匹配。” |
| 4:40–5:00 | 报告页面/结尾页 | 展示最终报告截图 | “当前版本已实现触控、布局溢出、文字截断三类规则与 HTML/JSON 报告；遮挡规则和鸿蒙窗口实测见后续/待验证说明。谢谢。” |

### 2.3 分段录制建议

- 易出错的是终端粘贴长命令，建议每段重新录制，后期剪掉等待和切换窗口空白时间。
- 终端里执行 `Clear-Host`，只保留当前命令和结果；不要把 `npm ci` 的大段输出录进去，只展示 `npm test`/`test:rules`/`scan` 的结果。
- 如果 B 已加入遮挡规则，把分镜中出现的“3 条问题”替换为实际条数，并在讲解中补一句遮挡规则。
- 如果视频由组长统一剪辑，可以把第 0–2:40 段和第 3:20–4:00 段分别导出给组长，并附上 `docs/images/c/` 中的 7 张报告截图给 B 做 PPT。

## 3. 导出与检查

1. 导出 MP4，建议 H.264、1920×1080（或 1600×900）、30fps、含麦克风音轨。
2. **完整播放一遍**，检查：字幕/语音清晰、命令输出没有被裁、报告图片能加载、没有私人信息/通知弹窗、没有把退出码 1 说成程序崩溃。
3. 文件名建议 `P04_C_项目视频_v1.mp4`；把最终视频交给组长，并告知所用提交版本（如 `7d36c63`）。
4. 把界面截图发给 B：`docs/images/c/2-7-report-overview.png`、`2-7-report-demo.png`、`2-7-report-normal.png`、`2-7-report-failed.png`、`2-7-report-partial.png`、`2-7-report-info.png`。
5. 若 A/B 最后改了代码或结果，重新运行对应 `scan` 命令并重新录制受影响片段；保持视频中的数字与最终 `report.json` 一致。

## 4. 常见问题

- `npm run scan` 提示 `未注册规则`：检查 `config/*.json` 里的规则 ID 是否在 `scan.mjs` 的插件列表中。
- `missing-target` 导致退出码 1：属设计预期（有一个场景失败）；不要在视频里当成异常。
- 浏览器没有自动打开：手动运行 `Start-Process .\artifacts\<name>\index.html`。
- 报告图片加载失败：确认 `screenshots/` 与 `index.html` 在同一导出目录，使用相对路径；不要单独移动 `index.html`。
