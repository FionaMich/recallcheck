#!/usr/bin/env python3
"""Render a terminal transcript as a GNOME Terminal window on Ubuntu (Yaru dark): terminal-shot.py <title> <in.txt> <out.jpg>.

Colours and font are Ubuntu's own: the Yaru dark theme draws the terminal screen #300A24 with white
text and the header bar #222222; the prompt is Ubuntu's default bash prompt (bold green user@host,
bold blue path) in the GNOME palette; the font is Ubuntu Sans Mono. Lines starting "$ " are commands.
The window caption is the prompt's user@host: path, as GNOME Terminal shows it; <title> names the shot for the caller.
"""
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

title, src, out = sys.argv[1:4]
S = 2  # drawn at 2x, as on a HiDPI screen, so text stays sharp when GitHub scales it
UBUNTU = "/usr/share/fonts/truetype/ubuntu/"


def font(name: str, size: float, weight: str | None = None) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(UBUNTU + name, int(size * S))
    if weight:
        f.set_variation_by_name(weight)
    return f


mono, mono_b = font("UbuntuSansMono[wght].ttf", 14.5, "Regular"), font("UbuntuSansMono[wght].ttf", 14.5, "Bold")
ui_b = font("UbuntuSans[wdth,wght].ttf", 14, "Bold")

USER, PATH = "fiona@ubuntu", "~/recallcheck"
BG, FG, HEAD, BTN = (0x30, 0x0A, 0x24), (255, 255, 255), (0x22, 0x22, 0x22), (0x3A, 0x3A, 0x3A)
GREEN, BLUE, RED = (0x26, 0xA2, 0x69), (0x2A, 0x7B, 0xDE), (0xF6, 0x61, 0x51)

lines = open(src).read().rstrip("\n").split("\n") + ["$ "]
cw, lh = mono.getlength("M"), int(19 * S)
cols = max(80, min(150, max(len(l) + (len(USER) + len(PATH) + 2 if l.startswith("$ ") else 0) for l in lines) + 2))
pad, head = int(10 * S), int(46 * S)
w, h = int(cols * cw + 2 * pad), head + 2 * pad + lh * len(lines)
margin, radius = int(28 * S), int(12 * S)

canvas = Image.new("RGB", (w + 2 * margin, h + 2 * margin), (255, 255, 255))
shadow = Image.new("L", canvas.size, 0)
ImageDraw.Draw(shadow).rounded_rectangle([margin, margin + 6 * S, margin + w, margin + h + 6 * S], radius, fill=110)
canvas.paste((0, 0, 0), mask=shadow.filter(ImageFilter.GaussianBlur(14 * S)))

win = Image.new("RGB", (w, h), BG)
d = ImageDraw.Draw(win)
d.rectangle([0, 0, w, head], fill=HEAD)
d.line([0, head - 1, w, head - 1], fill=(0x18, 0x18, 0x18), width=S)
caption = f"{USER}: {PATH}"
d.text(((w - ui_b.getlength(caption)) / 2, head / 2), caption, font=ui_b, fill=(0xF7, 0xF7, 0xF7), anchor="lm")

# Header bar icons: new tab on the left; search, menu, then minimise, maximise, close on the right.
ic, mid = (0xF7, 0xF7, 0xF7), head / 2
d.line([22 * S, mid, 34 * S, mid], fill=ic, width=2 * S)
d.line([28 * S, mid - 6 * S, 28 * S, mid + 6 * S], fill=ic, width=2 * S)
x = w - 16 * S - 13 * S
for glyph in ("close", "max", "min"):
    d.ellipse([x - 12 * S, mid - 12 * S, x + 12 * S, mid + 12 * S], fill=BTN)
    if glyph == "close":
        d.line([x - 4 * S, mid - 4 * S, x + 4 * S, mid + 4 * S], fill=ic, width=2 * S)
        d.line([x - 4 * S, mid + 4 * S, x + 4 * S, mid - 4 * S], fill=ic, width=2 * S)
    elif glyph == "max":
        d.rectangle([x - 4 * S, mid - 4 * S, x + 4 * S, mid + 4 * S], outline=ic, width=int(1.5 * S))
    else:
        d.line([x - 4 * S, mid + 3 * S, x + 4 * S, mid + 3 * S], fill=ic, width=2 * S)
    x -= 34 * S
x -= 6 * S
for dy in (-5, 0, 5):  # menu
    d.line([x - 7 * S, mid + dy * S, x + 7 * S, mid + dy * S], fill=ic, width=2 * S)
x -= 38 * S
d.ellipse([x - 6 * S, mid - 7 * S, x + 4 * S, mid + 3 * S], outline=ic, width=2 * S)  # search
d.line([x + 3 * S, mid + 2 * S, x + 8 * S, mid + 7 * S], fill=ic, width=2 * S)

y = head + pad
for i, line in enumerate(lines):
    tx = pad
    if line.startswith("$ "):
        for text, colour, f in ((USER, GREEN, mono_b), (":", FG, mono), (PATH, BLUE, mono_b), ("$ ", FG, mono)):
            d.text((tx, y), text, font=f, fill=colour)
            tx += f.getlength(text)
        line = line[2:]
        if i == len(lines) - 1:  # the waiting prompt, with the block cursor
            d.rectangle([tx, y + 2 * S, tx + cw, y + lh - 2 * S], fill=FG)
    lower = line.lower()
    colour = GREEN if ("passed" in lower or " ok" in lower or "✓" in line) else RED if ("failed: " in lower and not line.strip().endswith(": 0")) or "| failed" in lower else FG
    d.text((tx, y), line, font=mono, fill=colour)
    y += lh

mask = Image.new("L", (w, h), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1 + radius], radius, fill=255)
canvas.paste(win, (margin, margin), mask)
canvas.save(out, "JPEG", quality=88)
print(out)
