#!/usr/bin/env python3
"""Render the README illustrations for dsh-usage-bar.

The images are deterministic diagrams that follow the real DeepSeek Harness
chrome: the same dark surfaces, header layout, tab row and sidebar tree as the
screenshots in the issue. They are not screenshots; the header row is repeated
four times to show the colour bands in one image.

Usage (use the bundled Python that ships with DSH, because the system Python
usually does not have Pillow installed):

    python scripts/render-readme-assets.py
    python scripts/render-readme-assets.py --out-dir docs/assets
    python scripts/render-readme-assets.py --check

Only Pillow is used; there is no npm or ImageMagick dependency.
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Palette — sampled from the real DSH window, not the GitHub dark theme.
# ---------------------------------------------------------------------------

BG = "#1e1e1e"
PANEL = "#1b1b1b"
TRACK = "#2a2a2a"
BORDER = "#333333"
TEXT = "#e8e8e8"
MUTED = "#9a9a9a"
SUBTLE = "#777777"
GREEN = "#3fb950"
WHITE = "#ffffff"
WARN = "#e6a700"
DANGER = "#e5534b"

LANG = "zh"


def tr(zh: str, en: str) -> str:
    return en if LANG == "en" else zh
TABBLUE = "#4c8dff"
WARN_BG = "#2b2418"

CN_FONT_CANDIDATES = [
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/msyhbd.ttc",
    "C:/Windows/Fonts/simhei.ttf",
    "/System/Library/Fonts/PingFang.ttc",
    "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
]
LATIN_FONT_CANDIDATES = [
    "C:/Windows/Fonts/segoeui.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/System/Library/Fonts/SFNS.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]


def pick_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Load the first existing font, otherwise fall back to Pillow's default."""
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def fonts(size_cn: int, size_latin: int | None = None):
    latin = size_latin or size_cn
    return pick_font(CN_FONT_CANDIDATES, size_cn), pick_font(LATIN_FONT_CANDIDATES, latin)


# ---------------------------------------------------------------------------
# Small drawing helpers
# ---------------------------------------------------------------------------


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def rounded_mask(width: int, height: int, radius: int) -> Image.Image:
    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, width - 1, height - 1), radius=radius, fill=255)
    return mask


def hatch(width: int, height: int, color: str, alpha: int, spacing: int = 7) -> Image.Image:
    """A 45-degree stripe layer, same idea as repeating-linear-gradient in CSS."""
    layer = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    r, g, b = hex_rgb(color)
    stripe = (r, g, b, alpha)
    for offset in range(-height, width + height, spacing):
        draw.line((offset, 0, offset + height, height), fill=stripe, width=3)
    return layer


def zone_layer(width: int, height: int, start: float, end: float, color: str, alpha: int = 150):
    """Return (layer, left) for a hatched band covering [start, end] of width."""
    left = int(round(width * start))
    right = int(round(width * end))
    if right <= left:
        return None, left
    layer = hatch(right - left, height, color, alpha)
    mask = rounded_mask(right - left, height, height // 2)
    layer.putalpha(ImageChops.multiply(layer.getchannel("A"), mask))
    return layer, left


def dashed_rect(draw: ImageDraw.ImageDraw, box, color: str, dash: int = 4, gap: int = 3):
    x0, y0, x1, y1 = box
    for x in range(x0, x1, dash + gap):
        draw.line((x, y0, min(x + dash, x1), y0), fill=color, width=1)
        draw.line((x, y1, min(x + dash, x1), y1), fill=color, width=1)
    for y in range(y0, y1, dash + gap):
        draw.line((x0, y, x0, min(y + dash, y1)), fill=color, width=1)
        draw.line((x1, y, x1, min(y + dash, y1)), fill=color, width=1)


def color_for(ratio: float) -> str:
    if ratio >= 0.80:
        return DANGER
    if ratio >= 0.60:
        return WARN
    if ratio >= 0.40:
        return WHITE
    return GREEN


# ---------------------------------------------------------------------------
# Shared chrome pieces
# ---------------------------------------------------------------------------


def draw_header_row(image: Image.Image, draw: ImageDraw.ImageDraw, y: int, ratio: float,
                    value: str, width: int = 1200):
    """One real header row: title, mode, cost button, meter and overflow."""
    draw.rectangle((0, y, width, y + 48), fill=BG)
    draw.line((0, y + 48, width, y + 48), fill=BORDER, width=1)

    title_cn, title_latin = fonts(15)
    meta_cn, meta_latin = fonts(13)

    draw.text((40, y + 15), "usage-bar #1", font=title_latin, fill=TEXT)
    draw.ellipse((200, y + 19, 212, y + 31), outline=MUTED, width=1)
    draw.text((220, y + 15), tr("创造模式", "Create mode"), font=meta_cn, fill=MUTED)

    draw.rounded_rectangle((320, y + 9, 404, y + 37), radius=5, outline=BORDER, width=1)
    draw.text((336, y + 15), tr("费用明细", "Cost details"), font=meta_cn, fill=MUTED)
    draw.text((430, y + 15), tr("累计计费输入 Tokens", "Cumulative billed input tokens"), font=meta_cn, fill=MUTED)

    track_x, track_w, track_h = 640, 250, 12
    track_y = y + 18
    draw.rounded_rectangle((track_x, track_y, track_x + track_w, track_y + track_h),
                           radius=track_h // 2, fill=TRACK)
    for start, end, color in ((0.0, 0.40, GREEN), (0.60, 0.80, WARN), (0.80, 1.0, DANGER)):
        layer, left = zone_layer(track_w, track_h, start, end, color, 140)
        if layer is not None:
            image.alpha_composite(layer, (track_x + left, track_y))
    fill_w = max(2, int(round(track_w * ratio)))
    draw.rounded_rectangle((track_x, track_y, track_x + fill_w, track_y + track_h),
                           radius=track_h // 2, fill=color_for(ratio))
    draw.text((track_x + track_w + 20, y + 15), value, font=meta_latin, fill=TEXT)
    draw.text((width - 58, y + 13), "…", font=meta_cn, fill=SUBTLE)


def draw_tab_row(image: Image.Image, draw: ImageDraw.ImageDraw, y: int, width: int = 1200):
    draw.rectangle((0, y, width, y + 30), fill=BG)
    draw.line((0, y + 30, width, y + 30), fill=BORDER, width=1)
    cn, _ = fonts(13)
    x = 40
    for index, label in enumerate(["对话", "轨迹", "上下文", "上下文", "编队", "…"] if LANG == "zh" else ["Dialogue", "Traces", "Context", "Context", "Teams", "…"]):
        draw.text((x, y + 7), label, font=cn, fill=TABBLUE if index == 0 else MUTED)
        if index == 0:
            draw.rectangle((x, y + 27, x + 24, y + 30), fill=TABBLUE)
        x += 70 if index < 2 else 60


def draw_warn_chip(image: Image.Image, draw: ImageDraw.ImageDraw, y: int, progress: float,
                   clicked: bool, width: int = 1100):
    """The yellow banner, either at rest (button) or while backfilling (bar + cancel)."""
    cn, _ = fonts(13)
    small_cn, _ = fonts(12)
    x0, x1 = 200, 900
    draw.rounded_rectangle((x0, y, x1, y + 44), radius=7, fill=WARN_BG, outline=WARN, width=1)

    cx, cy = 224, y + 22
    draw.polygon([(cx, cy - 9), (cx + 10, cy + 8), (cx - 10, cy + 8)], fill=WARN)
    draw.rectangle((cx - 1, cy - 3, cx + 1, cy + 3), fill=WARN_BG)
    draw.rectangle((cx - 1, cy + 5, cx + 1, cy + 6), fill=WARN_BG)
    draw.text((x0 + 36, y + 14), tr("dsh-usage-bar：当前统计只包含插件启用后新增的 tokens", "dsh-usage-bar: stats cover only newly added tokens"),
              font=cn, fill=TEXT)

    if not clicked:
        draw.rounded_rectangle((x1 - 140, y + 8, x1 - 12, y + 36), radius=5, outline=WARN, width=1)
        draw.text((x1 - 126, y + 14), tr("统计历史Tokens", "Count past tokens"), font=small_cn, fill=WARN)
        return

    bar_x, bar_y, bar_w, bar_h = x1 - 270, y + 17, 140, 10
    draw.rounded_rectangle((bar_x, bar_y, bar_x + bar_w, bar_y + bar_h),
                           radius=bar_h // 2, fill=TRACK)
    draw.rounded_rectangle((bar_x, bar_y, bar_x + int(bar_w * progress), bar_y + bar_h),
                           radius=bar_h // 2, fill=WARN)
    draw.text((bar_x + bar_w + 8, y + 13), f"{int(progress * 100)}%", font=small_cn, fill=WARN)
    draw.rounded_rectangle((x1 - 96, y + 8, x1 - 12, y + 36), radius=5, outline=WARN, width=1)
    draw.text((x1 - 78, y + 14), tr("取消", "Cancel"), font=small_cn, fill=WARN)


# ---------------------------------------------------------------------------
# Illustrations
# ---------------------------------------------------------------------------


def render_hero(out: Path):
    """Four real header rows at 25 / 50 / 70 / 92 percent."""
    width, height = 1200, 330
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    small_cn, _ = fonts(12)

    rows = [
        (0.25, "125M / 500M · 25.0%"),
        (0.50, "250M / 500M · 50.0%"),
        (0.70, "350M / 500M · 70.0%"),
        (0.92, "460M / 500M · 92.0%"),
    ]
    for index, (ratio, value) in enumerate(rows):
        draw_header_row(image, draw, 40 + index * 62, ratio, value, width)

    draw.text((40, height - 28),
              tr("绿 <40%  ·  白 40–60%  ·  黄 ≥ warn（默认 60%）  ·  红 ≥ danger（默认 80%）  ·  示意图 · 按实际界面绘制", "Green <40%  ·  White 40–60%  ·  Yellow ≥ warn (default 60%)  ·  Red ≥ danger (default 80%)  ·  Illustration · drawn from the real UI"),
              font=small_cn, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


def render_sidebar(out: Path):
    """Only the two session states, stacked: normal above, disabled below."""
    width, height = 900, 220
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_cn, _ = fonts(14)
    row_cn, _ = fonts(15)
    small_cn, _ = fonts(12)

    draw.text((40, 18), tr("工作区", "Workspaces"), font=title_cn, fill=TEXT)
    for x in (780, 812, 844):
        draw.rectangle((x, 18, x + 14, 32), outline=MUTED, width=1)
    draw.line((0, 48, width, 48), fill=BORDER, width=1)

    def stop_button(cx: int, cy: int, color: str = MUTED):
        radius = 7
        draw.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), outline=color, width=1)
        draw.line((cx - radius + 2, cy + radius - 2, cx + radius - 2, cy - radius + 2),
                  fill=color, width=1)

    def dots(cx: int, cy: int, color: str = MUTED):
        for dx in (-5, 0, 5):
            draw.ellipse((cx + dx - 1, cy - 1, cx + dx + 1, cy + 1), fill=color)

    def archive(cx: int, cy: int, color: str = MUTED):
        draw.rectangle((cx - 6, cy - 6, cx + 6, cy + 3), outline=color, width=1)
        draw.line((cx - 6, cy - 2, cx + 6, cy - 2), fill=color, width=1)
        draw.line((cx - 3, cy + 3, cx + 3, cy + 3), fill=color, width=1)

    def star(cx: int, cy: int, color: str = MUTED):
        points = []
        for index in range(10):
            angle = -math.pi / 2 + index * math.pi / 5
            radius = 8 if index % 2 == 0 else 3.4
            points.append((cx + math.cos(angle) * radius, cy + math.sin(angle) * radius))
        draw.polygon(points, outline=color)

    def row(y: int, disabled: bool):
        if not disabled:
            draw.rounded_rectangle((64, y - 5, width - 40, y + 27), radius=6, fill=PANEL)
        title_color = MUTED if disabled else TEXT
        button_x = width - 210
        stop_button(button_x, y + 10, WARN if disabled else MUTED)
        draw.text((88, y), "usage-bar", font=row_cn, fill=title_color)
        body_right = 88 + draw.textlength("usage-bar", font=row_cn)
        if disabled:
            draw.line((88, y + 11, body_right, y + 11), fill=MUTED, width=2)
        draw.text((body_right + 6, y), "#1", font=row_cn, fill=title_color)

        dots(button_x + 48, y + 10)
        archive(button_x + 96, y + 10)
        star(button_x + 144, y + 10)

    row(76, disabled=False)
    row(144, disabled=True)

    draw.text((40, height - 26),
              tr("∅ 按钮切换停用；停用只影响显示，不删除会话。  ·  示意图 · 按实际界面绘制", "∅ toggles disabled; it only affects the display, the session is not deleted.  ·  Illustration · drawn from the real UI"),
              font=small_cn, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


def render_backfill(out: Path):
    """Real header + tab row, with the banner at rest and while scanning."""
    width, height = 1100, 340
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    small_cn, _ = fonts(12)

    draw_header_row(image, draw, 0, 0.248, "124M / 500M · 24.8%", width)
    draw_tab_row(image, draw, 48, width)
    draw_warn_chip(image, draw, 118, 0.42, False, width)
    draw_warn_chip(image, draw, 186, 0.42, True, width)

    draw.text((40, 262),
              tr("完成后显示「完成」约 1 秒，警告条自动消失，顶栏显示该会话的真实累计总量。", "After it finishes, [Done] stays for about 1 second, then the banner disappears and the header shows the real session total."),
              font=small_cn, fill=MUTED)
    draw.text((40, 292),
              tr("回填只扫描当前会话，不回溯其它会话；超过 200MB 的日志会提示不支持。  ·  示意图 · 按实际界面绘制", "Backfill scans only the current session; logs over 200 MB are not supported.  ·  Illustration · drawn from the real UI"),
              font=small_cn, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


def render_handoff(out: Path):
    """The `/` command menu, with the two handoff commands highlighted."""
    width, height = 1008, 532
    image = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(image)
    label_cn, _ = fonts(13)
    small_cn, small_latin = fonts(11, 11)
    title_cn, _ = fonts(12)

    draw.text((24, 12), tr("指令", "Commands"), font=title_cn, fill=MUTED)
    rows = [
        ("权限" if LANG == "zh" else "Permission", "切换权限预设（沙箱模式与审批策略）" if LANG == "zh" else "Switch permission preset (sandbox and approvals)", False),
        ("模型" if LANG == "zh" else "Model", "选择本会话使用的模型" if LANG == "zh" else "Choose the model for this session", False),
        ("下载日志" if LANG == "zh" else "Download log", "将当前会话内容导出为 ZIP" if LANG == "zh" else "Export this session as a ZIP", False),
        ("acp", "Show bili context-compression status", False),
        ("acp-cache", "Prompt-cache reconciliation", False),
        ("audio-doctor", "自检引擎、Python、临时目录与模型状态" if LANG == "zh" else "Check engine, Python, temp dir and models", False),
        ("audio-install", "安装/修复独立 Engine（约 600 MB）" if LANG == "zh" else "Install or repair the standalone Engine (~600 MB)", False),
        ("audio-status", "查看 dsh-soundcheck 引擎状态" if LANG == "zh" else "Show dsh-soundcheck engine status", False),
        ("handoff", "交接并新开对话；生成交接文件并在新对话读取" if LANG == "zh" else "Hand off and open a new chat; read the file there", True),
        ("handoff-file", "只生成交接文件（不改动对话）" if LANG == "zh" else "Only write the handoff file (leave the chat alone)", True),
        ("mnemon", "查看、召回或管理 Mnemon 外置记忆" if LANG == "zh" else "View, recall or manage Mnemon external memory", False),
    ]

    y = 40
    row_h = 38
    for key, desc, highlight in rows:
        if highlight:
            draw.rectangle((16, y, width - 16, y + row_h), fill=WARN_BG)
            draw.rectangle((16, y, 19, y + row_h), fill=WARN)
        draw.text((36, y + 10), key, font=label_cn, fill=WARN if highlight else TEXT)

        text = desc
        max_width = width - 250
        while draw.textlength(text, font=small_cn) > max_width and len(text) > 6:
            text = text[:-2]
        if text != desc:
            text = text.rstrip("，。；,") + "…"
        text_width = draw.textlength(text, font=small_cn)
        draw.text((width - 24 - text_width, y + 12), text, font=small_cn, fill=MUTED)
        y += row_h

    draw.rounded_rectangle((16, 470, width - 16, 520), radius=10, fill=PANEL,
                           outline=BORDER, width=1)
    draw.text((32, 480), tr("发消息或创建任务，/ 调用命令，@ 文件或对话", "Message or create a task, / for commands, @ for files or chats"),
              font=small_cn, fill=SUBTLE)
    draw.text((32, 501), "+", font=label_cn, fill=MUTED)
    draw.text((56, 501), tr("@ 工作区内修改", "@ workspace changes"), font=small_cn, fill=MUTED)
    draw.text((188, 501), "/", font=small_cn, fill=MUTED)
    draw.text((width - 232, 501), "DeepSeek-V4.1-Flash", font=small_latin, fill=TEXT)
    draw.rounded_rectangle((width - 72, 494, width - 34, 517), radius=11, fill="#2f4f8f")
    draw.text((width - 58, 498), "↑", font=small_cn, fill=WHITE)

    image.save(out, "PNG")


def render_how_it_works(out: Path):
    """A three-panel data-flow diagram; an illustration, not a screenshot."""
    width, height = 1100, 300
    image = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_cn, _ = fonts(13)
    body_cn, _ = fonts(12)
    small_cn, _ = fonts(11)
    label_cn, _ = fonts(14)

    draw.text((40, 18), tr("工作原理：浏览器 → 宿主 → 数据源", "How it works: browser → host → data sources"), font=title_cn, fill=MUTED)

    boxes = [
        (40, tr("浏览器", "Browser"), "src/client.js",
         [tr("每 4 秒轮询", "polls every 4 s"), "/context-meter/stats"]),
        (390, tr("宿主", "Host"), "src/index.js",
         [tr("webServer 路由", "webServer route"), tr("合并三路数据", "merges three sources")]),
        (740, tr("数据源", "Data sources"), "",
         [tr("cost-meter 账本", "cost-meter ledger"), "billion-context stats", tr("自采 usage.json", "self-collected usage.json")]),
    ]
    top, bottom = 70, 210
    for x, title, path, lines in boxes:
        draw.rounded_rectangle((x, top, x + 280, bottom), radius=10, fill=PANEL,
                               outline=BORDER, width=1)
        draw.text((x + 16, top + 14), title, font=label_cn, fill=TEXT)
        if path:
            draw.text((x + 16, top + 40), path, font=small_cn, fill=MUTED)
        yy = top + 76 if path else top + 54
        for line in lines:
            draw.text((x + 16, yy), line, font=body_cn, fill=SUBTLE)
            yy += 26

    def arrow(x1: int, x2: int, y: int):
        draw.line((x1, y, x2 - 8, y), fill=MUTED, width=1)
        draw.polygon([(x2 - 8, y - 5), (x2, y), (x2 - 8, y + 5)], fill=MUTED)

    arrow(320, 390, 140)
    arrow(670, 740, 140)

    draw.text((40, height - 30), tr("示意图 · 效果图，请以实际为准", "Illustration · the actual UI may differ"),
              font=small_cn, fill=SUBTLE)
    image.save(out, "PNG")



def render_review(out: Path):
    """A small, compact review sheet: language, current README, publish status."""
    en = LANG == "en"
    rows = [
        (tr("语言", "Language"), "English + 简体中文" if not en else "English + 简体中文"),
        (tr("README", "README"), tr("已按 REA 结构重写", "Rewritten in the REA layout")),
        (tr("版本历史", "Version history"), tr("只有 R-v0.1.0 与 B-v0.2.0", "Only R-v0.1.0 and B-v0.2.0")),
        (tr("版本日志", "Version log"), tr("本地保留，不入库", "Kept locally, not in the repo")),
        (tr("Tag", "Tag"), "B-v0.2.0"),
        (tr("发布", "Release"), tr("GitHub Pre-release 已发布", "GitHub Pre-release published")),
        (tr("图片", "Images"), tr("中文与英文各一套", "Chinese and English sets")),
        (tr("版本号", "Version"), "0.2.0（未变）" if not en else "0.2.0 (unchanged)"),
    ]
    width = 760 if en else 500
    row_h = 34
    top = 56
    height = top + len(rows) * row_h + 24
    image = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_font, _ = fonts(15)
    key_font, _ = fonts(13)
    value_font, _ = fonts(13)
    small_font, _ = fonts(11)

    draw.text((24, 18), tr("B-v0.2.0 检查摘要", "B-v0.2.0 review summary"), font=title_font, fill=TEXT)
    draw.line((0, 46, width, 46), fill=BORDER, width=1)

    y = top
    for key, value in rows:
        draw.text((24, y), key, font=key_font, fill=MUTED)
        draw.text((170, y), value, font=value_font, fill=TEXT)
        y += row_h

    draw.text((24, height - 20), tr("示意图 · 按实际项目状态绘制", "Illustration · drawn from the actual project state"),
              font=small_font, fill=SUBTLE)
    image.save(out, "PNG")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


def check(out_dir: Path):
    suffix = ".en" if LANG == "en" else ""
    names = [f"hero{suffix}.png", f"sidebar{suffix}.png", f"backfill{suffix}.png",
             f"handoff{suffix}.png", f"how-it-works{suffix}.png"]
    missing = [name for name in names if not (out_dir / name).is_file()]
    if missing:
        print("missing:", ", ".join(missing))
        return 1
    print(f"ok: {out_dir} has " + ", ".join(names))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Render dsh-usage-bar README images")
    parser.add_argument("--out-dir", default="docs/assets", type=Path)
    parser.add_argument("--lang", choices=["zh", "en"], default="zh", help="image language")
    parser.add_argument("--check", action="store_true", help="only verify the images exist")
    args = parser.parse_args(argv)
    global LANG
    LANG = args.lang

    out_dir: Path = args.out_dir
    if args.check:
        return check(out_dir)

    out_dir.mkdir(parents=True, exist_ok=True)
    suffix = ".en" if LANG == "en" else ""
    render_hero(out_dir / f"hero{suffix}.png")
    render_sidebar(out_dir / f"sidebar{suffix}.png")
    render_backfill(out_dir / f"backfill{suffix}.png")
    render_handoff(out_dir / f"handoff{suffix}.png")
    render_how_it_works(out_dir / f"how-it-works{suffix}.png")
    if out_dir.name == "Review":
        render_review(out_dir / "review-zh.png")
        review_lang = LANG
        LANG = "en"
        render_review(out_dir / "review-en.png")
        LANG = review_lang
    print(f"rendered hero{suffix}.png, sidebar{suffix}.png, backfill{suffix}.png, handoff{suffix}.png, how-it-works{suffix}.png in {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
