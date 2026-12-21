# P04 答辩 PPT 草稿

- 成品：`docs/P04答辩PPT-草稿.pptx`（16 页，16:9，含演讲者备注）；同目录 `PDF` 为预览。
- 状态：**草稿 v0.1（2026-12-21）**。由成员 B 汇编仓库内已有的 A/C 材料、B 的规则与实验；**D 的独立评估数据尚未交付**，对应指标页留待补齐后定稿。
- 生成脚本：`docs/ppt/build-defense-ppt.py`（使用 python-pptx 与 Pillow，读取 `docs/images/b/` 与 `docs/examples/layout/` 等素材）。
- 重新生成：

  ```powershell
  python docs/ppt/build-defense-ppt.py
  ```

- 图片素材：`docs/images/b/demo-desktop.png`（四条规则 demo 截图）、`overlap-pair.png`（遮挡正常/异常对照裁剪）、`report-demo.png`（四规则报告页面截图）、`route-420-three-states.png`（路线对照样例三状态）；溢出规则示意用 `docs/examples/layout/screenshots/overflow-defect.png`。
- 需要 D 补的内容：独立标签/复测结果、误报漏报与一致性指标、回归结论（页面 11/14/15 中已标“待补”的位置），以及组长确认的成员贡献与最终版本号。
- 需要 A/C 更新后同步：A 的 `docs/A-设计与交接.md`、`docs/A-联调验收.md` 与 `docs/examples/acceptance/` 旧归档目前仍是三规则版本；C 的 `writeReport` 可给 `unexpected-overlap` 增加中文标签/专用实测行（当前显示通用 measured JSON）。这些不影响规则检测与已完成的验收。
- 当前证据版本：`main 168fa82d` + `feature/overlap 1f5e79c`（B 的第四条规则提交）。D 定稿时请将版本号更新为最终合并提交。
