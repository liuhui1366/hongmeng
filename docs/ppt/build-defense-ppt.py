# -*- coding: utf-8 -*-
"""Build the P04 defense deck draft (B compiled, D independent-evaluation data pending).

Run with the bundled python:
    python docs/ppt/build-defense-ppt.py
Requires python-pptx and Pillow. The generated deck is docs/P04答辩PPT-草稿.pptx.
"""
from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn
from pptx.oxml import parse_xml
from lxml import etree

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "docs" / "images" / "b"
OUT = ROOT / "docs" / "P04答辩PPT-草稿.pptx"

FONT = "Microsoft YaHei"
MONO = "Consolas"

INK = RGBColor(0x13, 0x2C, 0x32)
MUTED = RGBColor(0x54, 0x6D, 0x74)
TEAL = RGBColor(0x0B, 0x72, 0x66)
TEAL_DARK = RGBColor(0x08, 0x31, 0x3A)
TEAL_MID = RGBColor(0x18, 0x5C, 0x63)
MINT = RGBColor(0xDF, 0xF0, 0xEB)
MINT_LIGHT = RGBColor(0xEB, 0xF5, 0xF2)
BG = RGBColor(0xF7, 0xFA, 0xF9)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
ORANGE = RGBColor(0xC4, 0x5B, 0x2D)
ORANGE_LIGHT = RGBColor(0xFB, 0xE8, 0xDD)
LINE = RGBColor(0xD8, 0xE6, 0xE2)
PALE = RGBColor(0xEE, 0xF4, 0xF3)
NAVY = RGBColor(0x1B, 0x4B, 0x62)

TOTAL = 16
prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def hex_color(value):
    return RGBColor.from_string(value)


def add_run(p, text, size=16, color=INK, bold=False, font=FONT):
    run = p.add_run()
    run.text = text
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = parse_xml('<%s xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" typeface="%s"/>' % (tag, font))
            rPr.append(el)
        el.set("typeface", font)
    return run


def new_slide(bg=BG):
    slide = prs.slides.add_slide(BLANK)
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = bg
    return slide


def add_textbox(slide, x, y, w, h, paras, anchor=MSO_ANCHOR.TOP, margins=(0.02, 0.02, 0.02, 0.02)):
    """paras: list of dicts {runs:[(text,size,color,bold)], align, space_after, line_spacing}."""
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = Inches(margins[0])
    tf.margin_right = Inches(margins[1])
    tf.margin_top = Inches(margins[2])
    tf.margin_bottom = Inches(margins[3])
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = para.get("align", PP_ALIGN.LEFT)
        if para.get("space_after") is not None:
            p.space_after = Pt(para["space_after"])
        if para.get("space_before") is not None:
            p.space_before = Pt(para["space_before"])
        if para.get("line_spacing") is not None:
            p.line_spacing = para["line_spacing"]
        for run in para["runs"]:
            text, size, color, bold = run[0], run[1], run[2], run[3] if len(run) > 3 else False
            font = run[4] if len(run) > 4 else FONT
            add_run(p, text, size, color, bold, font)
    return box


def P(text, size=16, color=INK, bold=False, **kwargs):
    font = kwargs.pop("font", FONT)
    d = {"runs": [(text, size, color, bold, font)], "space_after": kwargs.pop("space_after", 3)}
    d.update(kwargs)
    return d


def add_rect(slide, x, y, w, h, fill, line=None, rounded=False, radius=0.08, width=0.8):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if rounded else MSO_SHAPE.RECTANGLE
    shape = slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h))
    if rounded:
        try:
            shape.adjustments[0] = radius
        except Exception:
            pass
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    if line is None:
        shape.line.fill.background()
    else:
        shape.line.color.rgb = line
        shape.line.width = Pt(width)
    shape.shadow.inherit = False
    return shape


def add_pill(slide, x, y, w, h, text, fill=MINT, color=TEAL, size=11.5, bold=True, line=None, radius=0.5):
    add_rect(slide, x, y, w, h, fill, line, rounded=True, radius=radius)
    add_textbox(slide, x + 0.04, y + 0.01, w - 0.08, h - 0.02,
                [P(text, size, color, bold, align=PP_ALIGN.CENTER, space_after=0)],
                anchor=MSO_ANCHOR.MIDDLE)


def add_header(slide, index, kicker, title, subtitle=None):
    # accent bar + title block
    add_rect(slide, 0.66, 0.62, 0.09, 0.68, TEAL)
    add_textbox(slide, 0.9, 0.34, 11.7, 0.28, [P(kicker, 10.5, TEAL, True, space_after=0)])
    add_textbox(slide, 0.9, 0.57, 11.8, 0.55, [P(title, 27, INK, True, space_after=0)])
    if subtitle:
        add_textbox(slide, 0.92, 1.16, 11.8, 0.32, [P(subtitle, 13, MUTED, space_after=0)])


def add_footer(slide, index, source=None):
    if source:
        add_textbox(slide, 0.67, 7.07, 11.0, 0.24, [P(source, 8.5, MUTED, space_after=0)])
    else:
        add_textbox(slide, 0.67, 7.09, 8.5, 0.24, [P("P04 · Web 多屏适配智能检测工具 · 答辩 PPT 草稿（D 数据待补）", 8.5, MUTED, space_after=0)])
    add_textbox(slide, 11.8, 7.09, 0.86, 0.24, [P("%02d / %d" % (index, TOTAL), 8.5, MUTED, False, align=PP_ALIGN.RIGHT, space_after=0)])


def add_notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def add_picture_fit(slide, path, x, y, max_w, max_h, border=True):
    """Place picture inside the box preserving aspect ratio; returns actual (x,y,w,h)."""
    from PIL import Image
    with Image.open(path) as im:
        iw, ih = im.size
    ratio = min(max_w / iw, max_h / ih)
    w, h = iw * ratio, ih * ratio
    left = x + (max_w - w) / 2
    top = y + (max_h - h) / 2
    pic = slide.shapes.add_picture(str(path), Inches(left), Inches(top), Inches(w), Inches(h))
    if border:
        frame = add_rect(slide, left, top, w, h, BG, LINE, rounded=False, width=0.8)
        frame.fill.background()
    return (left, top, w, h)


def add_table(slide, x, y, w, col_widths, headers, rows, row_heights=None,
              header_size=11, body_size=10, header_fill=TEAL_DARK, header_color=WHITE,
              fills=(WHITE, MINT_LIGHT), first_col_color=INK, aligns=None, bold_first_col=True):
    nrows = len(rows) + 1
    ncols = len(headers)
    total_h = sum(row_heights) if row_heights else 0.42 + 0.52 * len(rows)
    shape = slide.shapes.add_table(nrows, ncols, Inches(x), Inches(y), Inches(w), Inches(total_h))
    table = shape.table
    for i, cw in enumerate(col_widths):
        table.columns[i].width = Inches(cw)
    if row_heights:
        for i, rh in enumerate(row_heights):
            table.rows[i].height = Inches(rh)
    table.first_row = True
    table.horz_banding = False
    for r in range(nrows):
        values = headers if r == 0 else rows[r - 1]
        for c in range(ncols):
            cell = table.cell(r, c)
            cell.margin_left = Inches(0.09)
            cell.margin_right = Inches(0.06)
            cell.margin_top = Inches(0.045)
            cell.margin_bottom = Inches(0.035)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            cell.fill.fore_color.rgb = header_fill if r == 0 else fills[(r - 1) % len(fills)]
            tf = cell.text_frame
            tf.word_wrap = True
            tf.clear()
            p = tf.paragraphs[0]
            if aligns:
                p.alignment = aligns[c]
            add_run(p, str(values[c]), header_size if r == 0 else body_size,
                    header_color if r == 0 else INK,
                    True if r == 0 or (c == 0 and bold_first_col) else False)
    return shape


# ---------------------------------------------------------------------------
# 01 cover
# ---------------------------------------------------------------------------
s = new_slide(TEAL_DARK)
add_rect(s, 9.9, -1.0, 5.4, 5.4, RGBColor(0x0F, 0x3E, 0x44), rounded=True, radius=1.0)
add_rect(s, 11.9, 4.8, 3.6, 4.8, RGBColor(0x0D, 0x39, 0x40), rounded=True, radius=1.0)
add_rect(s, 0.64, 0.80, 0.10, 0.94, RGBColor(0x6B, 0xD8, 0xBC))
add_textbox(s, 0.9, 0.62, 10.0, 0.34, [P("P04 · 课程项目答辩 · 2026.12", 12, RGBColor(0x9C, 0xCF, 0xC6), True)])
add_textbox(s, 0.9, 1.5, 11.0, 1.95, [P("Web 多屏适配\n智能检测工具", 44, WHITE, True, space_after=0, line_spacing=1.12)])
add_textbox(s, 0.9, 3.65, 10.5, 0.86,
            [P("一次配置，批量检出四类适配问题；", 20, RGBColor(0xC9, 0xEA, 0xE2), space_after=4),
             P("每条问题都能追到元素、测量、理由与截图。", 20, RGBColor(0xC9, 0xEA, 0xE2), space_after=0)])
roles = [("A", "驱动与集成"), ("B", "插件与布局规则"), ("C", "触控 · 文字 · 报告"), ("D", "独立评估（待补）")]
for i, (initial, label) in enumerate(roles):
    x = 0.9 + i * 2.55
    add_rect(s, x, 5.15, 2.36, 0.82, RGBColor(0x11, 0x44, 0x4B), RGBColor(0x2B, 0x6D, 0x70), rounded=True, radius=0.18)
    add_textbox(s, x + 0.15, 5.23, 0.5, 0.55, [P(initial, 22, RGBColor(0x79, 0xDE, 0xC9), True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
    add_textbox(s, x + 0.66, 5.23, 1.62, 0.54, [P(label, 12, WHITE, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_textbox(s, 0.9, 6.75, 11.6, 0.28, [P("答辩 PPT 草稿 · 由 B 汇编现有 A/C 材料；D 的独立评估数据尚未交付，相关页需补齐后定稿。", 10, RGBColor(0x86, 0xB3, 0xB1), space_after=0)])
add_notes(s, "封面：P04 Web 多屏适配智能检测工具，答辩 PPT 草稿。成员 A 驱动与集成、B 插件与布局规则、C 触控/文字/报告、D 独立评估（仓库暂无交付）。")

# ---------------------------------------------------------------------------
# 02 agenda
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 2, "OVERVIEW", "汇报路线")
items = [
    ("01", "问题与目标", "多视口下的四类适配问题，为什么需要自动检测"),
    ("02", "总体方案", "配置 → 采集 → 规则插件 → 报告的整体结构"),
    ("03", "规则与证据", "布局溢出、非预期遮挡，以及四条规则各自的判定依据"),
    ("04", "验证与选型", "演示、验收、53 项测试、DOM 度量 vs 像素基线"),
    ("05", "现状与计划", "团队贡献、已知局限、还需要补的评估"),
]
for i, (num, head, desc) in enumerate(items):
    y = 1.55 + i * 0.91
    add_textbox(s, 0.7, y, 0.62, 0.55, [P(num, 22, TEAL, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
    add_textbox(s, 1.36, y - 0.02, 6.5, 0.38, [P(head, 17, INK, True, space_after=0)])
    add_textbox(s, 1.36, y + 0.33, 6.8, 0.3, [P(desc, 12.5, MUTED, space_after=0)])
    add_rect(s, 1.36, y + 0.71, 6.6, 0.008, LINE)
add_rect(s, 8.55, 1.55, 4.1, 4.55, TEAL_DARK, rounded=True, radius=0.06)
add_textbox(s, 8.9, 1.95, 3.45, 0.3, [P("核心主张", 12, RGBColor(0x8E, 0xD8, 0xC8), True)])
add_textbox(s, 8.9, 2.42, 3.45, 3.3,
            [P("我们要交付的不是一张“看起来有问题”的截图。", 19, WHITE, True, space_after=15, line_spacing=1.2),
             P("而是可以复查的答案：", 15, RGBColor(0xC9, 0xEA, 0xE2), space_after=8),
             P("哪个场景  ·  哪个元素", 16, WHITE, True, space_after=5),
             P("什么问题  ·  依据与数值", 16, WHITE, True, space_after=5),
             P("去哪张截图、哪份 JSON 复核", 16, WHITE, True, space_after=0)])
add_footer(s, 2)
add_notes(s, "汇报主线：问题 → 方案 → 规则 → 验证 → 现状。强调证据可复查，不仅是截图。")

# ---------------------------------------------------------------------------
# 03 why
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 3, "WHY", "同一页面，换一个视口就可能出问题",
           "响应式断点会改变布局：卡片越界、弹层盖住按钮、触控区变小、正文被裁切都可能同时出现。")
cards = [
    ("布局溢出", "容器 320 / 卡片 344", "右侧溢出 24 CSS px", "layout-overflow", TEAL),
    ("非预期遮挡", "点击票券却点到覆盖层", "5/5 采样点被 #cover 拦截", "unexpected-overlap", ORANGE),
    ("触控目标过小", "32 × 32 的星标按钮", "低于 44 × 44 CSS px 基准", "small-touch-target", NAVY),
    ("文字被截断", "第二行入场信息被裁掉", "可见高度差 14 px", "unexpected-text-truncation", RGBColor(0x6B, 0x4F, 0x9A)),
]
for i, (head, line1, line2, rid, col) in enumerate(cards):
    x = 0.66 + (i % 2) * 6.08
    y = 1.72 + (i // 2) * 2.25
    add_rect(s, x, y, 5.82, 1.95, WHITE, LINE, rounded=True, radius=0.08)
    add_rect(s, x, y + 0.2, 0.09, 0.62, col)
    add_textbox(s, x + 0.3, y + 0.19, 3.4, 0.45, [P(head, 19, INK, True, space_after=0)])
    add_textbox(s, x + 0.3, y + 0.72, 5.1, 0.32, [P(line1, 13, MUTED, space_after=0)])
    add_textbox(s, x + 0.3, y + 1.13, 5.2, 0.34, [P(line2, 17, col, True, space_after=0)])
    add_textbox(s, x + 3.8, y + 0.22, 1.85, 0.25, [P(rid, 8.5, MUTED, align=PP_ALIGN.RIGHT, space_after=0)])
add_textbox(s, 0.68, 6.3, 12.0, 0.36, [P("人工逐屏检查：慢、易漏、难回归。 →  需要一个能在多个视口上自动运行、可定位、可复查的检测工具。", 14.5, TEAL, True, space_after=0)])
add_footer(s, 3, "示例：公共演示页 demo/index.html · 截图与测量见 artifacts/review-demo")
add_notes(s, "四类问题都来自公共演示页。说明人工检查的痛点，引出自动检测。")

# ---------------------------------------------------------------------------
# 04 demo
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 4, "ONE PAGE, FOUR PAIRS", "公共演示页：正常与异常并排对照",
           "同一个页面里放四组样例，切换模式就能只显示正常或只显示异常。")
add_picture_fit(s, ASSETS / "demo-desktop.png", 0.68, 1.62, 7.0, 5.2)
add_textbox(s, 8.05, 1.7, 4.6, 0.45, [P("一次扫描怎么跑", 18, INK, True, space_after=0)])
steps = [
    ("1", "配置场景", "config/demo.json：桌面、窄屏、仅正常、仅异常"),
    ("2", "四条规则同时检查", "每条规则独立启停，输入同一份采集上下文"),
    ("3", "查看结果", "异常组 4 条问题；正常组 0 条；HTML 报告可筛选"),
]
for i, (n, h, desc) in enumerate(steps):
    y = 2.25 + i * 1.27
    add_pill(s, 8.05, y + 0.05, 0.42, 0.42, n, fill=TEAL, color=WHITE, size=15, radius=0.5)
    add_textbox(s, 8.6, y, 4.0, 0.3, [P(h, 14.5, INK, True, space_after=0)])
    add_textbox(s, 8.6, y + 0.33, 4.0, 0.62, [P(desc, 11.5, MUTED, space_after=0)])
add_rect(s, 8.05, 6.15, 4.55, 0.68, MINT_LIGHT, LINE, rounded=True, radius=0.15)
add_textbox(s, 8.2, 6.22, 4.25, 0.54, [P("npm run scan -- config/demo.json", 12.5, TEAL, True, space_after=0),
                                         P("→ artifacts/demo/index.html", 10.5, MUTED, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_footer(s, 4, "截图：artifacts/review-demo/screenshots/desktop-pairs.png（四条规则版本，2026-12-21）")
add_notes(s, "左边截图为演示页桌面视口 1280×960。四条规则在异常组各检出一条，正常组为零。相对A/C的基础版本新增了 overlap 的 actual finding。")

# ---------------------------------------------------------------------------
# 05 architecture
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 5, "ARCHITECTURE", "一条命令，四个阶段，四类证据")
stages = [
    ("01  配置", "config/*.json", "defaults / scenarios\nviewport · waitFor · selectors\nconfig[ruleId] 参数", "A · loadConfig"),
    ("02  采集", "createCapture", "Playwright + Edge\n等待稳定 → readPage\ncontext · screenshot", "A · driver"),
    ("03  规则", "runRules", "createRuleRunner\n[touch, overflow, overlap, text]\n单规则隔离", "B 执行器 / B·C 规则"),
    ("04  报告", "writeReport", "report.json · index.html\ncaptures · screenshots\n状态 / 筛选 / 标注", "A 入口 · C 报告"),
]
for i, (tag, name, desc, owner) in enumerate(stages):
    x = 0.68 + i * 3.13
    add_rect(s, x, 1.55, 2.82, 2.75, WHITE, LINE, rounded=True, radius=0.07)
    add_textbox(s, x + 0.18, 1.7, 2.45, 0.28, [P(tag, 10.5, TEAL, True, space_after=0)])
    add_textbox(s, x + 0.18, 2.02, 2.45, 0.42, [P(name, 18, INK, True, font=MONO if name.isascii() else FONT, space_after=0)])
    add_textbox(s, x + 0.18, 2.52, 2.5, 1.25, [P(line, 10.5, MUTED, space_after=1) for line in desc.split("\n")])
    add_textbox(s, x + 0.18, 3.8, 2.5, 0.26, [P(owner, 9.5, TEAL, True, space_after=0)])
    if i < 3:
        arr = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(x + 2.84), Inches(2.72), Inches(0.26), Inches(0.3))
        arr.fill.solid(); arr.fill.fore_color.rgb = TEAL; arr.line.fill.background(); arr.shadow.inherit = False
add_textbox(s, 0.7, 4.58, 3.0, 0.3, [P("团队分工", 16, INK, True, space_after=0)])
owners = [
    ("A · 驱动与集成", "浏览器驱动 · 稳定等待 · 超时清理 · 并发调度 · 验收与基准 · 鸿蒙设备验证（待）", TEAL),
    ("B · 插件与布局", "插件执行器 · 错误隔离 · layout-overflow · unexpected-overlap · 测试与路线预实验", ORANGE),
    ("C · 触控 · 文字 · 报告", "小触控目标 · 文字截断 · 离线 HTML/JSON 报告 · UI 文档 · 项目视频", NAVY),
    ("D · 独立评估", "独立标签 · 复现与误差统计 · 回归 · 源码证据 · 设计文档汇编（仓库暂无独立交付）", MUTED),
]
for i, (head, desc, col) in enumerate(owners):
    x = 0.68 + i * 3.13
    add_rect(s, x, 4.98, 2.82, 1.62, PALE if i != 3 else RGBColor(0xF7, 0xF0, 0xEA), None, rounded=True, radius=0.06)
    add_rect(s, x, 4.98, 0.07, 1.62, col)
    add_textbox(s, x + 0.18, 5.08, 2.5, 0.3, [P(head, 11.5, col, True, space_after=0)])
    add_textbox(s, x + 0.18, 5.4, 2.53, 1.13, [P(desc, 10.2, INK, space_after=0, line_spacing=1.12)])
add_footer(s, 5, "实现锚点：src/driver/dom.mjs · src/plugins/runner.mjs · src/rules/*.mjs · src/scheduler/run.mjs · src/report/report.mjs")
add_notes(s, "按 A 的驱动/调度、B 的插件执行器与布局规则、C 的触控文字与报告、D 的独立评估说明架构。共同上下文与四级产物。")

# ---------------------------------------------------------------------------
# 06 plugin contract
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 6, "B · PLUGIN CONTRACT", "规则可插拔，失败可定位",
           "插件做一个约定的对象；执行器统一处理注册、启停、参数和错误隔离。")
add_rect(s, 0.68, 1.64, 6.2, 3.05, TEAL_DARK, rounded=True, radius=0.06)
code_lines = [
    ("const rule = {", 15, RGBColor(0xC9, 0xEA, 0xE2)),
    ("  id: 'layout-overflow',", 15, WHITE),
    ("  run(context, options) {", 15, WHITE),
    ("    // 只返回问题数组 Finding[]", 13, RGBColor(0x8F, 0xBF, 0xB9)),
    ("    return findings;", 15, WHITE),
    ("  }", 15, RGBColor(0xC9, 0xEA, 0xE2)),
    ("};", 15, RGBColor(0xC9, 0xEA, 0xE2)),
]
add_textbox(s, 0.95, 1.84, 5.7, 2.7, [P(t, 15, c, font=MONO, space_after=2) for t, _, c in code_lines])
add_textbox(s, 0.95, 4.13, 5.7, 0.27, [P("插件 = 唯一 id + run(context, options) → Finding[]（同步或 Promise）", 10.5, RGBColor(0xA9, 0xD7, 0xCF), space_after=0)])
add_textbox(s, 7.25, 1.68, 5.35, 0.35, [P("执行器做的四件事", 17, INK, True, space_after=0)])
points = [
    ("注册校验", "非对象 / 空 id / 缺 run / 重复 id → 在 createScanner 时就拒绝"),
    ("启停与参数", "config[id].enabled === false 跳过；其余选项原样传给 rule.run"),
    ("统一输出", "每条 finding 自动补 ruleId；规则只关心自己的 selector / bounds / measured / reason"),
    ("错误隔离", "单规则抛错、返回非数组或非法条目 → ruleErrors: [{ruleId, error}]，继续执行其余规则"),
]
for i, (h, d) in enumerate(points):
    y = 2.10 + i * 0.84
    add_pill(s, 7.25, y + 0.06, 0.4, 0.4, str(i + 1), fill=TEAL, color=WHITE, size=13, radius=0.5)
    add_textbox(s, 7.78, y - 0.01, 4.85, 0.27, [P(h, 13.5, INK, True, space_after=0)])
    add_textbox(s, 7.78, y + 0.27, 4.85, 0.4, [P(d, 10.8, MUTED, space_after=0)])
add_rect(s, 0.68, 5.46, 12.0, 1.16, MINT_LIGHT, LINE, rounded=True, radius=0.10)
add_textbox(s, 0.92, 5.55, 7.1, 0.9,
            [P("plugins[]  →  createRuleRunner  →  runRules(context, config)  →  { findings, ruleErrors }", 13.2, TEAL, True, font=MONO, space_after=5),
             P("result: status = ruleErrors.length ? 'partial' : 'ok'   ·   其他规则成功的 findings 保留", 11.2, INK, space_after=0)])
add_textbox(s, 8.35, 5.54, 4.05, 0.95,
            [P("给 C 的最小示例：", 11.5, TEAL, True, space_after=3),
             P("docs/examples/plugins/example-rule.mjs", 10.5, INK, space_after=3),
             P("把 id 和 run 换成自己的规则即可注册。", 10.5, MUTED, space_after=0)])
add_footer(s, 6, "实现：src/plugins/runner.mjs · 测试：tests/plugins/runner.test.mjs")
add_notes(s, "B 的首轮贡献。强调启用禁用、ruleId 自动补齐和单规则异常隔离。失败样例见 tests/plugins/runner.test.mjs 的 a failing rule is recorded 等。")

# ---------------------------------------------------------------------------
# 07 layout-overflow
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 7, "B · LAYOUT OVERFLOW", "layout-overflow：往哪边溢出、溢出多少",
           "元素与直接父容器的四边比较，结构化定位到元素、容器、方向与像素量。")
add_rect(s, 0.68, 1.62, 8.15, 1.05, TEAL_DARK, rounded=True, radius=0.10)
add_textbox(s, 0.95, 1.75, 7.65, 0.8, [P("right = (element.x + element.width) − (container.x + container.width)", 14.2, WHITE, True, font=MONO, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
blocks = [
    ("检测边界", "element.container.bounds（直接父容器 border box）；与元素同一视口坐标系、单位 CSS px。"),
    ("判定与容差", "top / right / bottom / left 同法计算，正值越界；> tolerance 才报，默认 0 CSS px。"),
    ("设计允许的滚动", "容器某轴 overflowX/Y ∈ auto / scroll / overlay 且 scrollWidth > clientWidth（或纵向 scrollHeight > clientHeight）→ 该轴整轴豁免。hidden / clip 仍报。"),
    ("输出", "selector、bounds、measured{container, tolerance, overflow, directions, maxOverflow}、threshold、reason；每条 finding 由执行器补 ruleId。"),
]
for i, (h, d) in enumerate(blocks):
    y = 2.92 + i * 0.86
    add_textbox(s, 0.7, y, 2.15, 0.3, [P(h, 13, TEAL, True, space_after=0)])
    add_textbox(s, 2.55, y - 0.01, 6.25, 0.82, [P(d, 11.5, INK, space_after=0, line_spacing=1.12)])
    add_rect(s, 0.7, y + 0.74, 8.1, 0.007, LINE)
add_picture_fit(s, ROOT / "docs" / "examples" / "layout" / "screenshots" / "overflow-defect.png", 9.35, 1.64, 3.1, 4.35)
add_textbox(s, 9.15, 6.03, 3.45, 0.26, [P("fixtures/layout-overflow-defect.html · 320×480", 9, MUTED, align=PP_ALIGN.CENTER, space_after=0)])
add_textbox(s, 0.7, 6.57, 12.0, 0.3, [P("实测：容器右缘 320 / 卡片右缘 344 →  right = 24 CSS px；?fit 对齐后 0 条；横向滚动容器 0 条。", 12.5, TEAL, True, space_after=0)])
add_footer(s, 7, "B · src/rules/overflow.mjs · config/layout.json · tests/rules/overflow.test.mjs · overflow.browser.test.mjs")
add_notes(s, "溢出规则四步：过滤 -> 四边差 -> 滚动轴豁免 -> 只报 >tolerance 的方向。demo 实际返回 selector #route-card、direction right、overflow.right=24，与像素实验的 24px 带宽一致。v1 只比较直接父容器。")

# ---------------------------------------------------------------------------
# 08 unexpected-overlap
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 8, "B · UNEXPECTED OVERLAP", "unexpected-overlap：实际命中，才叫遮挡",
           "矩形相交只筛候选；用 hitTests 的真实命中对象定性，并保存采样点与遮挡元素。")
add_rect(s, 0.68, 1.62, 12.0, 0.52, ORANGE_LIGHT, None, rounded=True, radius=0.14)
add_textbox(s, 0.9, 1.69, 11.5, 0.4, [P("核心：withinTarget === true（命中自身或自身后代，含按钮里的图标/文字）不算遮挡", 12.5, ORANGE, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
steps = [
    ("目标过滤", "interactive && visible && !disabled && pointerEvents !== 'none'"),
    ("5 点采样", "visibleBounds 的中心 + 四象限中心：hitTests[{x, y, hitSelector, hitBounds, withinTarget}]"),
    ("例外与聚合", "allowedOccluders 按 hitSelector / 祖先 id 前缀豁免设计允许的弹层；其余按 hitSelector 聚合"),
    ("输出证据", "blockedPoints / blockedRatio、occluders{selector,bounds,hitPoints,intersection}、affectedPoints、reason"),
    ("阈值", "minBlockedRatio 默认 0：任一非预期遮挡采样点即报；非法参数 → ruleErrors"),
]
for i, (h, d) in enumerate(steps):
    y = 2.27 + i * 0.85
    add_pill(s, 0.68, y + 0.04, 0.4, 0.4, str(i + 1), fill=ORANGE, color=WHITE, size=13, radius=0.5)
    add_textbox(s, 1.2, y - 0.01, 1.55, 0.33, [P(h, 12.8, INK, True, space_after=0)])
    add_textbox(s, 2.65, y - 0.01, 5.45, 0.7, [P(d, 10.8, INK, space_after=0, line_spacing=1.1)])
add_picture_fit(s, ASSETS / "overlap-pair.png", 8.32, 2.35, 4.25, 2.05)
add_textbox(s, 8.3, 4.45, 4.35, 0.3, [P("demo/index.html：正常 vs 异常（元素遮挡一组）", 9.5, MUTED, align=PP_ALIGN.CENTER, space_after=0)])
for i, (big, small, col) in enumerate([
    ("5 / 5", "采样点被 #cover 拦截", ORANGE),
    ("blockedRatio = 1", "blockedPoints = 5", INK),
    ("allowedOccluders", "声明 #modal-layer → 0 条", TEAL),
]):
    y = 4.93 + i * 0.55
    add_textbox(s, 8.35, y, 4.25, 0.48, [P(big, 12.5, col, True, space_after=0), P(small, 9.5, MUTED, space_after=0)])
add_rect(s, 0.68, 6.72, 12.0, 0.0001, BG)
add_textbox(s, 0.7, 6.63, 12.0, 0.32, [P("实测：demo 的 #overlap-defect 5/5 被 #cover 拦截（6816 px² = visibleBounds）；#overlap-normal 0 条；允许弹层 0 条。", 11.2, TEAL, True, space_after=0)])
add_footer(s, 8, "B · src/rules/overlap.mjs · fixtures/overlap-modal.html · config/overlap.json · docs/B-插件与布局规则.md 第 4 节")
add_notes(s, "关键点：不是矩形相交就报。withinTarget 用 node.contains判断，自身后代命中为真。命中非目标元素且不在 allowedOccluders 中才算。A 在 PR #4 补的 hitTests.hitBounds 让我们能给出遮挡元素范围。5 点采样是已知局限。")

# ---------------------------------------------------------------------------
# 09 four rules table
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 9, "FOUR RULES, ONE EVIDENCE SHAPE", "四条规则：同一套输入契约与证据格式",
           "每条规则只做自己的判定；规则通过 {id, run} 接入，启停、参数、错误隔离由执行器统一处理。")
headers = ["规则 ID（负责人）", "看什么数据", "判定与例外", "正例 / 反例"]
rows = [
    ["small-touch-target\nC", "interactive、visible、!disabled 的 bounds", "宽或高 < minSize（默认 44 CSS px）→ error", "32×32 报；48×48 不报"],
    ["layout-overflow\nB", "bounds vs 直接父容器 bounds；容器 overflow* / scroll*", "四边差 > tolerance（默认 0）；实际可滚动轴整轴豁免", "右溢 24 报；边缘对齐 320 不报"],
    ["unexpected-overlap\nB", "hitTests 5 点 + pointerEvents + visibleBounds", "非目标命中占比 ≥ minBlockedRatio（默认 0）；allowedOccluders 例外；withinTarget 不报", "5/5 #cover 报；命中自身子元素/允许弹层不报"],
    ["unexpected-text-truncation\nC", "textMetrics 的 client / scroll 尺寸 + overflow / ellipsis / line-clamp", "溢出 > tolerance（默认 1）且 hidden/clip；ellipsis / line-clamp 输出 info", "第二行被裁报；设计省略为信息"],
]
add_table(s, 0.68, 1.72, 12.0, [2.25, 2.75, 4.25, 2.75], headers, rows,
          row_heights=[0.42, 0.83, 0.83, 0.83, 0.83], header_size=11, body_size=10.2)
add_rect(s, 0.68, 6.08, 12.0, 0.65, MINT_LIGHT, LINE, rounded=True, radius=0.12)
add_textbox(s, 0.9, 6.15, 11.6, 0.5, [P("统一 Finding：selector / bounds / measured / reason + ruleId（执行器补）；unit 为 CSS px；level:'error' | 'info'。  全部规则支持 enabled:false 独立停用。", 11.2, TEAL, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_footer(s, 9, "数据来源：README.md 配置表、docs/B-插件与布局规则.md、docs/C-设计与交接.md、当前 main 168fa82d + PR #5")
add_notes(s, "四条规则总表，说明相同 finding 结构和各自的阈值/例外。文字规则为 C 的 v0；touch/overflow/overlap 均包含 error 级 finding；文字允许省略输出 info 不计问题数。")

# ---------------------------------------------------------------------------
# 10 report
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 10, "C · REPORT", "正式报告：从问题列表追到截图与原始数据",
           "离线 HTML + JSON；按场景、规则、失败状态筛选；截图红框与 CSS px 坐标对齐。")
add_picture_fit(s, ASSETS / "report-demo.png", 0.68, 1.6, 7.25, 5.25)
add_textbox(s, 8.15, 1.7, 4.5, 0.35, [P("离线报告里有什么", 17, INK, True, space_after=0)])
items = [
    ("汇总", "场景 4 / 完整执行 4 / 问题 12；是四规则 demo 的实跑结果"),
    ("定位", "按场景、规则、只看失败筛选；截图叠加红框（finding.bounds）"),
    ("问题卡片", "selector + ruleId + reason + measured；文字允许省略折叠为 info"),
    ("状态", "ok / partial / failed 三态；ruleErrors 单独展示，不把失败当无问题"),
    ("导出", "report.json · index.html · captures/<id>.json · screenshots/<id>.png"),
]
for i, (h, d) in enumerate(items):
    y = 2.18 + i * 0.84
    add_textbox(s, 8.15, y, 1.1, 0.3, [P(h, 12.5, TEAL, True, space_after=0)])
    add_textbox(s, 9.2, y - 0.01, 3.5, 0.76, [P(d, 10.8, INK, space_after=0)])
add_footer(s, 10, "实现：src/report/report.mjs（C）· 截图：artifacts/review-demo（四条规则版本）")
add_notes(s, "C 的正式报告。截图来自我们跑完四条规则后的 artifacts/review-demo/index.html。报告当前对 overlap findings 显示通用 measured JSON，C 可后续加中文标签/专门格式；不影响检测。")

# ---------------------------------------------------------------------------
# 11 acceptance
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 11, "ACCEPTANCE & STABILITY", "四种运行情形都跑通，失败也有可读来源",
           "A 的验收脚本走真实命令行入口；所有统计来自 2026-12-21 的四规则版本实测。")
headers = ["批次", "条件", "实际结果（四规则版本）"]
rows = [
    ["full", "全启用，4 个场景（desktop / mobile / normal-only / defect-only）", "4 ok；12 条问题（每规则 3 条）；正常组 0 条；退出码 0"],
    ["touch-off", "只停用 small-touch-target", "2 ok；检出 overflow + overlap + text 各 1 条；退出码 0"],
    ["load-failure", "首场景加载缺失页面，之后跑 defect-only", "missing failed@load；后续仍完成并报 4 条；退出码 1（符合预期）"],
    ["rule-error", "small-touch-target.minSize = 0", "partial；ruleErrors 仅触控；其余 3 条保留；退出码 1（符合预期）"],
]
add_table(s, 0.68, 1.72, 12.0, [1.45, 4.15, 6.4], headers, rows, row_heights=[0.4, 0.72, 0.72, 0.72, 0.72], body_size=10.5)
stat_cards = [
    ("53", "项自动化测试全部通过\n（41 + B 的 12 项）", TEAL),
    ("12", "条问题 / full 批次\n四规则各 3 条", NAVY),
    ("passed", "acceptance: true\n四规则全部登记", TEAL),
    ("−17.6%", "A 的并发基准（三规则版）\n双并发中位 2518 vs 3056 ms", ORANGE),
]
for i, (big, small, col) in enumerate(stat_cards):
    x = 0.68 + i * 3.03
    add_rect(s, x, 5.03, 2.84, 1.4, WHITE, LINE, rounded=True, radius=0.09)
    add_textbox(s, x + 0.16, 5.14, 2.5, 0.52, [P(big, 25 if big != "passed" else 21, col, True, space_after=0)])
    add_textbox(s, x + 0.16, 5.72, 2.55, 0.62, [P(line, 9.8, MUTED, space_after=0) for line in small.split("\n")])
add_footer(s, 11, "记录：docs/A-联调验收.md（A）· scripts/acceptance.mjs · docs/B-插件与布局规则.md 4.4；并发基准来自 A 的三规则版本")
add_notes(s, "验收四批：全启用、停用触控、加载失败、规则异常。强调失败可解释，partial 保留成功结果。53 项测试 = 原 41 + 遮挡 12。A 的并发是旧三规则版本的数据，本页注明，不用来宣称四规则版本的新提速。")

# ---------------------------------------------------------------------------
# 12 route method
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 12, "ROUTE COMPARISON · METHOD", "技术路线对照：DOM 度量 vs 最小像素基线",
           "成员 B 自建样例上的预实验：回答“两种方法各自看得到什么、代价是什么”。")
cols = [
    ("实验矩阵", TEAL, [
        "2 个视口：420×320、720×320",
        "每视口独立 normal 基准：normal → normal-r2（重复）、+24 overflow、overlap、dynamic 编号",
        "同一驱动截图；配置 config/route.json；只启用 B 两条布局规则",
    ]),
    ("DOM 度量路线", TEAL, [
        "runRules([overflowRule, overlapRule]) 跑在采集 context 上",
        "定位：selector / bounds / directions / occluders / affectedPoints",
        "耗时：同一 context 重复 500 次的平均规则执行时间",
        "规则阶段 0.004–0.013 ms",
    ]),
    ("最小像素基线路线", ORANGE, [
        "同视口 normal 截图为基准；逐像素 max(|ΔR|,|ΔG|,|ΔB|) > T",
        "主阈值 T=24，另扫 T=4..48；8 邻域连通域，面积 ≥4 px",
        "定位：差异区域并集包围盒（像素）",
        "耗时：含 PNG 解码 + 差分，3 次取中位 3.9–9.2 ms",
    ]),
]
for i, (head, col, lines) in enumerate(cols):
    x = 0.68 + i * 4.03
    add_rect(s, x, 1.68, 3.82, 3.5, WHITE, LINE, rounded=True, radius=0.07)
    add_rect(s, x, 1.68, 3.82, 0.08, col)
    add_textbox(s, x + 0.22, 1.86, 3.4, 0.38, [P(head, 16.5, col, True, space_after=0)])
    for j, line in enumerate(lines):
        add_textbox(s, x + 0.22, 2.38 + j * 0.66, 3.42, 0.62, [P("• " + line, 10.8, INK, space_after=0, line_spacing=1.12)])
add_rect(s, 0.68, 5.43, 12.0, 0.95, MINT_LIGHT, LINE, rounded=True, radius=0.12)
add_textbox(s, 0.92, 5.54, 11.6, 0.75, [P("同口径：两种方法都从已有采集结果开始计时；共同的浏览器加载/等待/截图约 0.44–0.80 s/次，不计入上面的判定耗时。", 11.5, TEAL, True, space_after=2),
                                           P("这是 B 的内部预实验，基准图由同一驱动自采；D 的独立标注与误报/漏报率尚未获得。 复现：npm run route-compare", 10.3, MUTED, space_after=0)])
add_footer(s, 12, "输入/参数/截图/原始数据：docs/B-技术路线对照.md · docs/examples/route/summary.json · fixtures/route-compare.html")
add_notes(s, "路线实验设计：一个 fixture，两种缺陷+动态内容，两视口；DOM 只算规则，像素含解码；同口径只比较判定阶段，采集另列。")

# ---------------------------------------------------------------------------
# 13 route result
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 13, "ROUTE COMPARISON · RESULTS", "结果：DOM 精确到元素，像素只到差异区域",
           "同样能发现 overflow 与 overlap，但定位粒度和对动态内容的稳定性不同。")
headers = ["样例（两视口）", "DOM 结果", "DOM 规则耗时", "像素 T=24", "像素耗时", "解读"]
rows = [
    ["normal 重复采集", "0 条", "0.004 ms", "0 px", "3.9–8.1 ms", "同视口可重复，无噪声"],
    ["overflow", "layout-overflow\n#route-card，右侧 24", "0.006–0.009 ms", "2400 px\n24×100 包围盒", "6.8–7.4 ms", "像素框宽度 = DOM 的 24；像素框落在元素 bounds 内"],
    ["overlap", "unexpected-overlap\n#route-button，5/5 点", "0.005–0.013 ms", "8556 px\n180×48 包围盒", "6.7–9.2 ms", "并集包围盒与 DOM bounds 完全重合"],
    ["dynamic", "0 条", "0.004–0.005 ms", "51–68 px", "4.9–7.5 ms", "只改文本 → 像素差异是假阳性"],
]
add_table(s, 0.68, 1.72, 12.0, [1.6, 2.65, 1.35, 1.55, 1.25, 3.6], headers, rows,
          row_heights=[0.4, 0.62, 0.82, 0.82, 0.62], body_size=10, header_size=10.5)
add_rect(s, 0.68, 5.45, 5.9, 1.1, TEAL_DARK, rounded=True, radius=0.12)
add_textbox(s, 0.92, 5.56, 5.45, 0.9, [P("选型：DOM 度量作为主检测路线", 16, WHITE, True, space_after=2),
                                          P("元素级定位 · 可解释依据 · 不受动态文本影响 · 规则阶段微秒级", 10.8, RGBColor(0xC9, 0xEA, 0xE2), space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_rect(s, 6.72, 5.45, 5.96, 1.1, ORANGE_LIGHT, None, rounded=True, radius=0.12)
add_textbox(s, 6.95, 5.56, 5.6, 0.9, [P("像素基线：辅助/复核；混合方案未实现、待评估", 13.8, ORANGE, True, space_after=2),
                                          P("能看见绘制差异，但需每视口基准；动态内容产生 51–68 px 误差异。不是 D 独立标签结论。", 10.2, INK, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_footer(s, 13, "完整数值与阈值扫描：docs/B-技术路线对照.md · docs/examples/route/summary.json · 截图 docs/examples/route/screenshots/")
add_notes(s, "结果解读三点：1) 正常重复截图完全一致，基线方法在受控环境可行；2) 缺陷都能发现；DOM 给出元素和原因，像素只给差异区域；3) 动态编号让像素有 51–68px 误差异，DOM 0。不能报告正式准确率，等 D。")

# ---------------------------------------------------------------------------
# 14 progress
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 14, "STATUS", "到哪了：四条规则已落地，D 的独立评估待补",
           "仓库状态截至 2026-12-21：A 的驱动调度、B 的插件执行器与溢出、C 的触控/文字/报告已在 main；B 的遮挡规则 PR #5 待评审。")
people = [
    ("A", "驱动与集成", TEAL, [
        "浏览器驱动 / 稳定等待 / 超时清理 / 清理资源",
        "并发调度（1–4）、配置、验收脚本与基准",
        "docs/A-设计与交接.md、A-联调验收.md",
        "状态：已并入 main",
    ]),
    ("B", "插件与布局规则", ORANGE, [
        "插件执行器 + 错误隔离；layout-overflow",
        "unexpected-overlap；demo / modal 正反例",
        "53 项测试中的 12 项、B 文档 / 2.4–2.6 供稿",
        "路线预实验、答辩 PPT 草稿",
        "状态：PR #5 已提交，待评审",
    ]),
    ("C", "触控 · 文字 · 报告", NAVY, [
        "small-touch-target 加固、text-truncation v0",
        "离线 HTML / JSON 报告与截图标注",
        "设计文档 2.4–2.7、UI 截图、演示视频",
        "状态：已并入 main",
    ]),
    ("D", "独立评估与文档", MUTED, [
        "人工标签、独立复测、误报/漏报统计",
        "五轮一致性、回归、源码证据、设计文档汇编",
        "仓库暂无独立交付",
        "状态：待补（当前最大缺口）",
    ]),
]
for i, (initial, role, col, lines) in enumerate(people):
    x = 0.68 + i * 3.03
    add_rect(s, x, 1.72, 2.84, 4.45, WHITE, LINE, rounded=True, radius=0.07)
    add_rect(s, x, 1.72, 2.84, 0.09, col)
    add_textbox(s, x + 0.18, 1.93, 0.55, 0.55, [P(initial, 26, col, True, space_after=0)])
    add_textbox(s, x + 0.75, 1.98, 2.0, 0.45, [P(role, 14, INK, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
    for j, line in enumerate(lines):
        is_status = line.startswith("状态")
        add_textbox(s, x + 0.18, 2.68 + j * 0.7, 2.5, 0.64, [P(line, 10.3 if not is_status else 10.2, col if is_status else INK, is_status, space_after=0, line_spacing=1.1)])
add_textbox(s, 0.68, 6.35, 12.0, 0.44, [P("当前版本：main 168fa82d（A/B/C 的驱动、插件与溢出、报告）+ feature/overlap 1f5e79c（B 第四条规则）  ·  PR #5 待评审", 10.5, MUTED, space_after=0)])
add_footer(s, 14, "分工来源：P04详细分工计划书、README 开发目录；状态从 GitHub branches/PRs 与本地验收读取")
add_notes(s, "如实呈现团队进度：A/B/C 已有代码，B 的 PR #5 待评审；D 没有仓库交付，不能虚构成效。B 在 PR #5 已补齐最后一条核心规则并写了路线实验与设计供稿。")

# ---------------------------------------------------------------------------
# 15 limits & next
# ---------------------------------------------------------------------------
s = new_slide()
add_header(s, 15, "LIMITS & NEXT", "讲清楚：还做不到什么，下一步做什么")
add_rect(s, 0.68, 1.65, 5.9, 4.95, WHITE, LINE, rounded=True, radius=0.06)
add_textbox(s, 0.92, 1.8, 5.4, 0.36, [P("已知局限", 17, ORANGE, True, space_after=0)])
limits = [
    "遮挡只采样 5 点（中心 + 四象限中心）：小覆盖层、边缘遮挡可能漏报；blockedRatio 不是实际面积。",
    "只记录最上层命中；pointer-events:none 的装饰层不算遮挡；仅检查可交互、可见、未禁用目标。",
    "设计允许的遮挡需在 allowedOccluders 显式声明（hitSelector 精确值或祖先前缀）；不能自动识别 aria-modal。",
    "溢出 v1 只比较直接父容器；hidden/clip 仍报，可滚动轴整轴豁免较粗；祖先链字段已备但未用于 v1。",
    "DOM 看不到 Canvas 内部、伪元素、iframe/Shadow DOM；只检查 scenario.selectors 采到的元素。",
    "环境：Windows + Edge 的视口模拟；鸿蒙窗口实测、字体/DPR/动画多样性仍有限。",
]
for i, line in enumerate(limits):
    add_textbox(s, 0.95, 2.24 + i * 0.67, 5.4, 0.65, [P("• " + line, 10.4, INK, space_after=0, line_spacing=1.1)])
add_rect(s, 6.75, 1.65, 5.93, 4.95, WHITE, LINE, rounded=True, radius=0.06)
add_textbox(s, 7.0, 1.8, 5.4, 0.36, [P("下一步（按优先级）", 17, TEAL, True, space_after=0)])
nexts = [
    ("D 给独立标签与复测", "得到误报/漏报后校准 minBlockedRatio / allowedOccluders / tolerance，并复跑正常反例。"),
    ("A 合并 PR #5 并统一文档", "更新 A 的“三条规则”描述与 acceptance 旧归档；最终版本冻结、再次跑全量验证。"),
    ("C 补报告展示与演示素材", "给 unexpected-overlap 加中文规则标签、更友好的实测行；更新报告截图/视频。"),
    ("继续做更广的对照实验", "补 DPR 2、字体、动画、Canvas 样例；评估像素/混合路线是否值得引入。"),
]
for i, (h, d) in enumerate(nexts):
    y = 2.26 + i * 1.06
    add_pill(s, 7.0, y + 0.04, 0.36, 0.36, str(i + 1), fill=TEAL, color=WHITE, size=12, radius=0.5)
    add_textbox(s, 7.5, y - 0.01, 4.95, 0.3, [P(h, 12.5, INK, True, space_after=0)])
    add_textbox(s, 7.5, y + 0.3, 4.95, 0.6, [P(d, 10.3, MUTED, space_after=0, line_spacing=1.1)])
add_rect(s, 0.68, 6.68, 12.0, 0.27, MINT_LIGHT, None, rounded=True, radius=0.2)
add_textbox(s, 0.9, 6.7, 11.6, 0.25, [P("B 不依赖他人的部分已交付：插件执行器、两条布局规则、正反例与测试、2.4–2.6 设计供稿、路线预实验、答辩 PPT 草稿。", 10.7, TEAL, True, space_after=0)], anchor=MSO_ANCHOR.MIDDLE)
add_footer(s, 15, "限制来源：docs/B-插件与布局规则.md 3.5/4.5、docs/B-技术路线对照.md 第 6 节、docs/C-设计与交接.md、docs/A-联调验收.md")
add_notes(s, "先讲局限再讲下一步，避免过度宣称。下一步1依赖D；2依赖A；3依赖C；4是后续研究。最后一句总结 B 已完成的不依赖他人部分。")

# ---------------------------------------------------------------------------
# 16 closing
# ---------------------------------------------------------------------------
s = new_slide(TEAL_DARK)
add_rect(s, 9.7, -1.2, 5.8, 5.8, RGBColor(0x0F, 0x3E, 0x44), rounded=True, radius=1.0)
add_textbox(s, 0.9, 1.1, 9.5, 0.4, [P("REPRODUCE", 13, RGBColor(0x79, 0xDE, 0xC9), True, space_after=0)])
add_textbox(s, 0.9, 1.55, 10.5, 0.95, [P("一条命令，复现全部结果。", 39, WHITE, True, space_after=0)])
code = [
    "npm ci",
    "npm run test:all          # smoke + 53 项自动化测试",
    "npm run acceptance        # 四批端到端验收",
    "npm run scan -- config/demo.json",
    "npm run route-compare     # DOM vs 像素预实验",
]
add_rect(s, 0.9, 2.82, 7.0, 2.35, RGBColor(0x0B, 0x30, 0x37), RGBColor(0x2B, 0x6D, 0x70), rounded=True, radius=0.06)
add_textbox(s, 1.15, 2.98, 6.6, 2.1, [P(line, 14.5 if i != 0 else 15, WHITE if i == 0 else RGBColor(0xC9, 0xEA, 0xE2), font=MONO, space_after=3) for i, line in enumerate(code)])
add_textbox(s, 8.4, 2.9, 4.2, 2.4, [P("谢谢 · Q&A", 38, WHITE, True, space_after=10),
                                       P("完整设计文档中的 B 供稿：\ndocs/B-设计文档-2.4-2.6.md\n规则说明：docs/B-插件与布局规则.md\n路线实验：docs/B-技术路线对照.md", 12, RGBColor(0xC9, 0xEA, 0xE2), space_after=0, line_spacing=1.4)])
add_textbox(s, 0.9, 6.5, 11.6, 0.45, [P("草稿 v0.1 · B 汇编于 2026-12-21 · D 的独立评估数据待补后，补指标页并定稿", 11, RGBColor(0x86, 0xB3, 0xB1), space_after=0)])
add_notes(s, "结束页与复现入口。强调这是一份草稿，D 数据补齐后需定稿。")

prs.save(str(OUT))
print("saved", OUT, OUT.stat().st_size)
