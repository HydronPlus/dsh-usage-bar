#!/usr/bin/env python3
"""Render the README illustrations for dsh-usage-bar.

The images are deterministic diagrams, not screenshots: they show what the
header bar, the sidebar tinting and the backfill warning look like without
requiring a running DSH. Real screenshots can be dropped into docs/assets/ as
screenshot-*.png and referenced next to these diagrams.

Usage (use the bundled Python that ships with DSH, because the system Python
usually does not have Pillow installed):

    python scripts/render-readme-assets.py
    python scripts/render-readme-assets.py --out-dir docs/assets
    python scripts/render-readme-assets.py --check

Only Pillow is used; there is no npm or ImageMagick dependency.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

# ---------------------------------------------------------------------------
# Palette — mirrored from src/client.js so the diagrams match the real UI.
# ---------------------------------------------------------------------------

BG = "#0d1117"
PANEL = "#161b22"
TRACK = "#21262d"
BORDER = "#30363d"
TEXT = "#e6edf3"
MUTED = "#8b949e"
GREEN = "#3fb950"
WHITE = "#ffffff"
WARN = "#e6a700"
DANGER = "#e5534b"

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


def rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return mask


def hatch(size: tuple[int, int], color: tuple[int, int, int, int], step: int = 8, radius: int = 5) -> Image.Image:
    """45-degree hatch inside a rounded rectangle."""
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    width, height = size
    for x in range(-height, width + height, step):
        draw.line([(x, height), (x + height, 0)], fill=color, width=2)
    layer.putalpha(ImageChops.multiply(layer.getchannel("A"), rounded_mask(size, radius)))
    return layer


def zone_layer(width: int, height: int, start: float, end: float, color: str, alpha: int = 140):
    """Crop a hatched band out of a full-width rounded track, for compositing."""
    layer = hatch((width, height), (*hex_rgb(color), alpha), radius=height // 2)
    left, right = int(round(width * start)), int(round(width * end))
    return layer.crop((left, 0, max(left + 1, right), height)), left


def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16)


def dashed_rect(draw: ImageDraw.ImageDraw, box, color, radius=8):
    draw.rounded_rectangle(box, radius=radius, outline=color, width=1)


# ---------------------------------------------------------------------------
# hero.png — the header bar in four colour states
# ---------------------------------------------------------------------------


def render_hero(out: Path, scale: int = 1) -> None:
    width, height = 1200, 380
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_font, _ = fonts(28)
    label_font, _ = fonts(20)
    value_font, _ = fonts(18, 18)
    small_font, _ = fonts(15, 15)

    draw.text((40, 22), "顶栏进度条：颜色随累计输入比例变化", font=title_font, fill=TEXT)
    draw.text((40, 60), "示意图，不是真实截图", font=small_font, fill=MUTED)

    rows = [
        ("25%  ·  绿色", 0.25, GREEN, "125M / 500M · 25.0%"),
        ("50%  ·  白色", 0.50, WHITE, "250M / 500M · 50.0%"),
        ("70%  ·  黄色", 0.70, WARN, "350M / 500M · 70.0%"),
        ("92%  ·  红色", 0.92, DANGER, "460M / 500M · 92.0%"),
    ]

    track_x, track_w, track_h = 320, 560, 22
    for index, (label, ratio, color, value) in enumerate(rows):
        y = 100 + index * 66
        draw.text((40, y - 4), label, font=label_font, fill=color if color != WHITE else TEXT)

        track_box = (track_x, y, track_x + track_w, y + track_h)
        draw.rounded_rectangle(track_box, radius=track_h // 2, fill=TRACK)

        # Warning zones, same placement as the real component: green 0–40%,
        # warn 60–80%, danger 80–100%. The solid fill covers them afterwards.
        for start, end, band_color in ((0.0, 0.40, GREEN), (0.60, 0.80, WARN), (0.80, 1.0, DANGER)):
            band, left = zone_layer(track_w, track_h, start, end, band_color, 130)
            image.alpha_composite(band, (track_x + left, y))

        # The solid fill, drawn last so it covers the hatched zones.
        fill_w = max(2, int(round(track_w * ratio)))
        draw.rounded_rectangle((track_x, y, track_x + fill_w, y + track_h), radius=track_h // 2, fill=color)

        draw.text((track_x + track_w + 24, y - 2), value, font=value_font, fill=TEXT)

    draw.text((40, height - 34), "绿 <40%  ·  白 40–60%  ·  黄 ≥ warn（默认 60%）  ·  红 ≥ danger（默认 80%）", font=small_font, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


# ---------------------------------------------------------------------------
# sidebar.png — session rows in four states
# ---------------------------------------------------------------------------


def render_sidebar(out: Path) -> None:
    width, height = 900, 420
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_font, _ = fonts(28)
    row_font, _ = fonts(20)
    small_font, _ = fonts(15, 15)
    num_font, _ = fonts(17, 17)

    draw.text((40, 22), "侧栏会话标题着色：按该会话的累计输入", font=title_font, fill=TEXT)
    draw.text((40, 60), "示意图，不是真实截图", font=small_font, fill=MUTED)

    rows = [
        ("Create #4", GREEN, "8.2%"),
        ("Create #3", WARN, "67.0%"),
        ("Create #2", DANGER, "88.4%"),
        ("Create #1（标记停用）", MUTED, "—"),
    ]

    for index, (text, color, pct) in enumerate(rows):
        y = 100 + index * 74
        draw.rounded_rectangle((40, y, 860, y + 56), radius=8, fill=PANEL, outline=BORDER)
        disabled = index == len(rows) - 1
        if disabled:
            # Dimmed body with a strikethrough; the trailing #N keeps its colour.
            draw.text((64, y + 15), "Create", font=row_font, fill=MUTED)
            body_right = 64 + draw.textlength("Create", font=row_font)
            draw.line([(64, y + 28), (body_right, y + 28)], fill=MUTED, width=2)
            draw.text((body_right + 8, y + 15), "#1", font=num_font, fill=GREEN)
            draw.text((760, y + 17), "已停用", font=small_font, fill=MUTED)
        else:
            draw.text((64, y + 15), text, font=row_font, fill=color)
            draw.text((760, y + 17), pct, font=small_font, fill=color)

    draw.text((40, height - 30), "warnColor / dangerColor 可在 tint.json 修改；停用只影响显示，不删除会话。", font=small_font, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


# ---------------------------------------------------------------------------
# backfill.png — warning chip and progress states
# ---------------------------------------------------------------------------


def render_backfill(out: Path) -> None:
    width, height = 1100, 340
    image = Image.new("RGBA", (width, height), BG)
    draw = ImageDraw.Draw(image)
    title_font, _ = fonts(28)
    label_font, _ = fonts(19)
    small_font, _ = fonts(15, 15)
    button_font, _ = fonts(17)

    draw.text((40, 22), "旧对话首次启用：警告与回填进度", font=title_font, fill=TEXT)
    draw.text((40, 60), "示意图，不是真实截图", font=small_font, fill=MUTED)

    # State 1: warning banner (matches the real floating banner).
    chip_box = (40, 100, 880, 156)
    draw.rounded_rectangle(chip_box, radius=8, fill=PANEL, outline=WARN)
    triangle = [(63, 112), (81, 140), (45, 140)]
    draw.polygon(triangle, fill=WARN)
    draw.rectangle((61, 121, 65, 130), fill="#3d2b00")
    draw.ellipse((61, 133, 65, 137), fill="#3d2b00")
    draw.text(
        (94, 116),
        "dsh-usage-bar：当前统计只包含插件启用后新增的 tokens",
        font=label_font,
        fill=TEXT,
    )
    draw.rounded_rectangle((714, 110, 862, 146), radius=6, fill="#21262d", outline=BORDER)
    draw.text((728, 116), "统计历史Tokens", font=button_font, fill=TEXT)

    # State 2: real progress + cancel.
    draw.text((40, 190), "统计中 · 进度条按后端真实扫描进度增长", font=label_font, fill=TEXT)
    bar_box = (40, 226, 660, 236)
    draw.rounded_rectangle(bar_box, radius=5, fill=TRACK)
    draw.rounded_rectangle((40, 226, 40 + int(620 * 0.42), 236), radius=5, fill=WARN)
    draw.text((676, 218), "42%", font=label_font, fill=WARN)
    draw.rounded_rectangle((720, 212, 786, 248), radius=6, fill="#21262d", outline=BORDER)
    draw.text((736, 218), "取消", font=button_font, fill=TEXT)

    draw.text((40, 266), "完成后显示「完成」约 1 秒，警告条自动消失，顶栏显示该会话的真实累计总量。", font=small_font, fill=MUTED)
    draw.text((40, 296), "回填只扫描当前会话，不回溯其它会话；超过 200MB 的日志会提示不支持。", font=small_font, fill=MUTED)
    image.convert("RGB").save(out, "PNG")


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def check() -> int:
    cn, latin = fonts(20)
    print(f"cn font: {getattr(cn, 'path', 'Pillow default')}")
    print(f"latin font: {getattr(latin, 'path', 'Pillow default')}")
    if isinstance(cn, ImageFont.ImageFont) and not isinstance(cn, ImageFont.FreeTypeFont):
        print("warning: no CJK font found; Chinese text will render as boxes", file=sys.stderr)
        return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Render the dsh-usage-bar README diagrams.")
    parser.add_argument("--out-dir", default="docs/assets", help="output directory (default: docs/assets)")
    parser.add_argument("--check", action="store_true", help="only verify fonts and the output directory")
    args = parser.parse_args()

    if args.check:
        return check()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    render_hero(out_dir / "hero.png")
    render_sidebar(out_dir / "sidebar.png")
    render_backfill(out_dir / "backfill.png")

    for name in ("hero.png", "sidebar.png", "backfill.png"):
        path = out_dir / name
        with Image.open(path) as image:
            print(f"{path}  {image.width}x{image.height}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
