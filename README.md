# P04 Web 多屏适配智能检测工具

同一页在桌面上能操作，缩到分屏宽度后，按钮可能被挡、文字被裁、卡片越界，或触控区域变得过小。本工具在指定视口加载网页，自动检查这四类问题，并把元素、原因、实测值和可核对的截图放在同一份离线报告里。

## 课程材料

| 入口 | 用途 |
| --- | --- |
| [项目简介](P04项目简介.md) | 了解使用场景、四条规则和实测范围 |
| 开发设计文档 [PDF](docs/P04项目组-赛道一-开发设计文档.pdf) · [Word](docs/P04项目组-赛道一-开发设计文档.docx) | 基于课程模板的 14 页公开版，含架构、流程、接口、UI、成员分工与证据 |
| 答辩稿 [PDF](docs/P04答辩PPT.pdf) · [PowerPoint](docs/P04答辩PPT.pptx) | 16 页展示材料，可编辑讲者备注 |
| [演示视频](docs/演示视频.mp4) · [分段讲解](docs/C-项目视频录制流程.md) | 演示实际操作、失效场景、验证数据与复现方法 |
| [工程包](https://github.com/liuhui1366/hongmeng/raw/refs/heads/main/P04-%E5%B7%A5%E7%A8%8B%E5%8C%85.zip) · [交付与彩排](docs/交付与彩排.md) | 下载后进入 `hongmeng` 目录，或直接克隆仓库 |

**无需安装即可查看**　下载工程包并完整解压。打开 [demo/index.html](demo/index.html) 切换四组对照，再打开 [docs/examples/acceptance/full/index.html](docs/examples/acceptance/full/index.html) 查看结果。GitHub 文件页只展示 HTML 源码，离线查看时须保留相邻截图和采集目录。

## 五分钟复现

使用 Node.js 20 及以上版本和可用的 Chromium 系浏览器。归档环境为 Windows、Node.js 24.18.0、Edge 155.0.4283.45 和 Playwright Core 1.66.1。首次安装依赖需要 npm 网络或本机缓存。示例直接加载本地网页，无需启动服务器。

```powershell
npm ci
npm run scan -- config/demo.json artifacts/demo
```

Windows 默认使用已安装的 Edge。若使用已安装的 Chrome，可先在 PowerShell 中执行 `$env:P04_BROWSER = 'chrome'`，在 macOS 或 Linux 中执行 `export P04_BROWSER=chrome`。`playwright-core` 不附带浏览器。

1. 打开 `artifacts/demo/index.html`。桌面、窄屏、仅正常、仅异常四个场景分别为 **4、4、0、4** 条问题。
2. 选择“非预期遮挡”。三个场景命中 `#overlap-defect`。在问题卡片中核对 `#cover`、5/5 个受阻采样点和截图红框。再选 `defect-only`，可与[窄屏筛选示例](docs/images/c/2-7-report-narrow.png)对照。
3. 点击“采集 JSON”查看命中坐标，点击“批次 JSON”查看规则和状态。修改页面后用同一份配置写到新目录复测。

## 如何验证

| 命令 | 检查内容与本次结果 |
| --- | --- |
| `npm run test:all` | 冒烟检查及 69 项测试，覆盖驱动、规则、插件、报告、标注和接口一致性 |
| `npm run acceptance` | [7 批、13 次场景验收](docs/examples/acceptance/summary.json)。包含故意注入的加载失败和规则参数错误，以总结果 `passed` 为准 |
| `npm run evaluate` | [48 条固定标签](docs/D-独立评估与源码追踪.md)，五轮均检出全部 21 个正例，排除全部 27 个反例，每轮另有 4 条设计允许信息 |
| `npm run check:breakpoints` | [补充断点复核](docs/examples/breakpoints/summary.json)，在单独的[预约页](tests/breakpoints/workshop.html)检查 6 种宽高组合，24 项预期全部匹配 |
| `npm run benchmark` | [综合页五轮并发实验](docs/examples/benchmark.json)，串行中位耗时 2447 ms，双并发 1853 ms，缩短 24.3% |
| `npm run route-compare` | [DOM 与像素对照](docs/B-技术路线对照.md)，420 和 720 两个视口中，动态编号均改变 51 个像素，未触发 DOM 缺陷 |
| `npm run check:offline` | [离线交付复核](docs/examples/offline/summary.json)，在 5 种宽度下逐项核对 9 份报告，350 次筛选均匹配，另测综合页及 6 种断点下的按钮点击 |
| `npm run check:window` | 先确认离线页与源码同步，再断网核对[六组窗口记录](docs/examples/window/summary.json)及中断和错误处理 |
| `npm run verify:window -- docs/examples/window/390-all.json` | 用当前规则复算已保存的单份或多份窗口记录 |

[初次独立评估](docs/examples/evaluation/baseline-72c85ca.json)有 3 处误报、1 处漏报，F1 为 90.91%。针对伪元素热区、嵌套滚动、图文混排和边缘遮挡修复后，[原集回归](docs/examples/evaluation/summary.json)的 F1 为 100%。样例已经用于调试，不能用该数值推断新网站的准确率。两次使用相同的 [HTML、配置](tests/cases/)和[人工标签](tests/labels/ground-truth.json)。

离线[窗口验证页](docs/窗口验证.html)可复制到浏览器单独打开。窗口发生变化后重新记录。当前已完成桌面浏览器视口实验和 [OpenHarmony 焦点切换静态核对](docs/D-独立评估与源码追踪.md)。实际系统窗口、焦点和日志仍需对应版本的鸿蒙设备或模拟器验证。

## 检查自己的页面

复制 [config/demo.json](config/demo.json)，修改 `defaults` 和 `scenarios`。地址支持相对工程根目录的 HTML 路径及不含账号密码的 HTTP(S) 地址。自行启动待测应用的服务。以下为最小示例。

```json
{
  "defaults": { "url": "fixtures/save.html", "waitFor": "#save", "selectors": "#save" },
  "scenarios": [
    { "id": "narrow", "viewport": { "width": 599, "height": 480 } },
    { "id": "wide", "viewport": { "width": 601, "height": 480 } }
  ]
}
```

| 参数 | 含义 |
| --- | --- |
| `id`、`viewport`、`scroll` | 唯一场景名，视口宽高和滚动位置使用 CSS px。默认滚动到原点 |
| `waitFor`、`selectors` | 等待目标和候选元素的 CSS 选择器。未被选中或不在当前可见区的内容需增加候选或滚动场景 |
| `stableMs`、`timeoutMs` | 默认几何稳定 180 ms，场景时限 10000 ms。驱动比较截图前后快照 |
| `deviceScaleFactor`、`concurrency` | 前者默认 1，截图仍按 CSS px 保存。后者位于配置顶层，允许 1 至 4，默认 1 |
| `small-touch-target` | 默认 `minSize=44`。命中验证通过的伪元素扩展计入触控尺寸 |
| `layout-overflow` | 默认 `tolerance=0`。以直接父框计算越界，按轴和方向核对滚动可达性 |
| `unexpected-overlap` | 默认 `minBlockedRatio=0`。核心五点无异常时补测四边，可配置 `allowedOccluders`。占比的分母是采样点数 |
| `unexpected-text-truncation` | 默认 `tolerance=1`。结合文字片段判断裁剪。`includeInfo=false` 可隐藏设计允许的省略 |

规则参数放在 `config[规则 ID]` 下，`enabled=false` 可单独停用。CLI 退出码 0 表示场景执行完整，即使检出了问题也可能返回 0。退出码 1 表示存在 `partial` 或 `failed`。退出码 2 表示配置或启动等错误。复核零告警时先检查执行状态、规则开关和 `captures` 中的目标。

## 扩展与协作

`scanner.mjs` 导出 `createScanner`、`defaultRules` 和四条内置规则。无参调用与命令行启用同样的四条规则。传入数组可以指定子集或附加[自定义插件](docs/examples/plugins/example-rule.mjs)。插件需要唯一 `id` 和 `run(context, options)`，返回问题数组。单条规则异常写入 `ruleErrors`，其余规则继续运行。

- [A 的驱动与工程说明](docs/A-设计与交接.md)和[联调验收](docs/A-联调验收.md)
- [B 的插件与布局规则](docs/B-插件与布局规则.md)和[设计供稿](docs/B-设计文档-2.4-2.6.md)
- [C 的触控、文字与报告](docs/C-设计与交接.md)和[设计供稿](docs/C-设计文档-2.4-2.7.md)
- [D 的评估与源码证据](docs/D-独立评估与源码追踪.md)和[组长的综合演示](demo/README.md)

原始分工和个人执行计划保留作开发历史。最终验收、材料清单和课程提交方式以[交付与彩排](docs/交付与彩排.md)为准。

开发记录包括[上手指南](P04项目任务需求与上手指南.md)、[分工方案](P04项目分工方案.md)、[详细计划](P04详细分工计划书.md)及[个人执行计划](P04个人执行计划/)。
