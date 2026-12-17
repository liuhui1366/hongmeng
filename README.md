# P04 Web 多屏适配智能检测工具

本仓库包含课程项目的扫描器原型及五人协作计划。新成员先打开[项目任务需求与上手指南](./P04项目任务需求与上手指南.md)，运行模拟按钮练习，再按角色认领第 1 天任务。

| 你想了解什么 | 从哪里开始 |
| --- | --- |
| 项目解决什么问题、为什么使用 DOM 度量 | [项目简介](./P04项目简介.md) |
| 要做哪些功能、怎样在本地跑通一条问题 | [任务需求与上手指南](./P04项目任务需求与上手指南.md) |
| 今天交给谁、哪天联调 | [一周分工表](./P04项目分工方案.md) |
| 采用什么接口、怎样评估、如何提交 | [详细分工计划书](./P04详细分工计划书.md) |

## 原型的运行方式与接口

运行 `node smoke.mjs` 验证核心流程。总体结构为场景配置 → 驱动采集 → 插件检测 → 报告生成。

驱动接入 createScanner 返回函数的 capture(scenario)，返回 elements 和可选 screenshot。元素提供 selector、interactive、visible、可选 disabled 以及 bounds（CSS 像素的视口坐标和尺寸）。报告接入 report({ runs })，每条运行记录包含 scenario、status，以及 findings 或 error。

规则通过 createScanner([touchRule, otherRule]) 注册。插件提供唯一 id 和 run(context, options)，返回问题数组。配置按规则 ID 索引，支持 enabled 和规则参数。触控规则默认采用 44 CSS px 作为可调工程初值，按宽、高任一不足判定，后续需结合样例评估阈值。当前检查输入矩形，实际命中区域由驱动采集质量决定。
