"""Generate the STEEL STORM desktop icon (PNG + multi-size ICO) with Pillow."""
from PIL import Image, ImageDraw, ImageFilter
import os

HERE = os.path.dirname(os.path.abspath(__file__))
DESKTOP = os.path.join(os.path.dirname(HERE), "desktop")

S = 2048
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# ---- rounded dark tile ----
pad = int(S * 0.055)
radius = int(S * 0.21)
d.rounded_rectangle([pad, pad, S - pad, S - pad], radius=radius, fill=(9, 14, 26, 255))
d.rounded_rectangle(
    [pad + int(S * 0.012), pad + int(S * 0.012), S - pad - int(S * 0.012), S - pad - int(S * 0.012)],
    radius=radius - int(S * 0.012), outline=(52, 104, 138, 210), width=int(S * 0.009),
)

# ---- faint tech grid ----
grid = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(grid)
step = S // 9
for i in range(1, 9):
    x = pad + (S - 2 * pad) * i // 9
    y = pad + (S - 2 * pad) * i // 9
    gd.line([x, pad + step, x, S - pad - step], fill=(70, 140, 190, 46), width=int(S * 0.003))
    gd.line([pad + step, y, S - pad - step, y], fill=(70, 140, 190, 46), width=int(S * 0.003))
img.alpha_composite(grid)

# ---- cyan glow behind the tank ----
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gld = ImageDraw.Draw(glow)
gld.ellipse([S * 0.16, S * 0.20, S * 0.86, S * 0.84], fill=(40, 196, 255, 96))
glow = glow.filter(ImageFilter.GaussianBlur(int(S * 0.06)))
img.alpha_composite(glow)

ORANGE = (255, 138, 30, 255)
ORANGE_DK = (196, 96, 16, 255)
ORANGE_HI = (255, 194, 79, 255)
DARK = (16, 21, 33, 255)

# ---- tracks (side view, facing right) ----
tr = [S * 0.13, S * 0.575, S * 0.87, S * 0.80]
d.rounded_rectangle(tr, radius=int(S * 0.10), fill=DARK, outline=(58, 80, 112, 255), width=int(S * 0.008))
# road wheels
wy = (tr[1] + tr[3]) * 0.5
wr = S * 0.048
for i in range(5):
    wx = S * (0.205 + 0.15 * i)
    d.ellipse([wx - wr - S * 0.010, wy - wr - S * 0.010, wx + wr + S * 0.010, wy + wr + S * 0.010],
              fill=(30, 42, 62, 255))
    d.ellipse([wx - wr, wy - wr, wx + wr, wy + wr], fill=(44, 60, 86, 255))
    d.ellipse([wx - wr * 0.38, wy - wr * 0.38, wx + wr * 0.38, wy + wr * 0.38], fill=ORANGE_DK)

# ---- hull (layered orange) ----
hull = [S * 0.115, S * 0.435, S * 0.885, S * 0.60]
d.rounded_rectangle(hull, radius=int(S * 0.045), fill=ORANGE_DK)
d.rounded_rectangle([hull[0] + S * 0.012, hull[1], hull[2] - S * 0.012, hull[3] - S * 0.02], radius=int(S * 0.04), fill=ORANGE)
d.rounded_rectangle([hull[0] + S * 0.03, hull[1] + S * 0.008, hull[2] - S * 0.05, hull[1] + S * 0.045],
                    radius=int(S * 0.02), fill=ORANGE_HI)
# head lights
for lx in (S * 0.80, S * 0.85):
    d.ellipse([lx - S * 0.014, S * 0.475, lx + S * 0.014, S * 0.503], fill=(158, 230, 255, 255))

# ---- turret ----
tur = [S * 0.30, S * 0.285, S * 0.635, S * 0.455]
d.rounded_rectangle(tur, radius=int(S * 0.038), fill=ORANGE_DK)
d.rounded_rectangle([tur[0] + S * 0.012, tur[1] + S * 0.006, tur[2] - S * 0.012, tur[3] - S * 0.012],
                     radius=int(S * 0.03), fill=ORANGE)
d.rounded_rectangle([tur[0] + S * 0.035, tur[1] + S * 0.016, tur[2] - S * 0.05, tur[1] + S * 0.052],
                     radius=int(S * 0.018), fill=ORANGE_HI)
# vision block
d.rounded_rectangle([tur[0] + S * 0.05, tur[1] + S * 0.028, tur[0] + S * 0.10, tur[1] + S * 0.062],
                     radius=int(S * 0.008), fill=(92, 225, 255, 255))

# ---- gun barrel + muzzle brake ----
by0 = S * 0.345
d.rectangle([S * 0.57, by0, S * 0.87, by0 + S * 0.052], fill=(22, 26, 34, 255))
d.rectangle([S * 0.57, by0 + S * 0.008, S * 0.86, by0 + S * 0.02], fill=(64, 74, 92, 255))
d.rounded_rectangle([S * 0.845, by0 - S * 0.012, S * 0.885, by0 + S * 0.064], radius=int(S * 0.012), fill=ORANGE_DK)

# ---- muzzle flash ----
mx, my = S * 0.905, by0 + S * 0.026
for ang in range(0, 360, 45):
    import math
    a = math.radians(ang)
    r1 = S * 0.085 if ang % 90 == 0 else S * 0.058
    d.line([mx + math.cos(a) * S * 0.024, my + math.sin(a) * S * 0.024,
            mx + math.cos(a) * r1, my + math.sin(a) * r1], fill=(255, 226, 140, 255), width=int(S * 0.02))
d.ellipse([mx - S * 0.046, my - S * 0.046, mx + S * 0.046, my + S * 0.046], fill=(255, 250, 214, 255))
d.ellipse([mx - S * 0.025, my - S * 0.025, mx + S * 0.025, my + S * 0.025], fill=(255, 183, 72, 255))

# ---- antenna ----
d.line([S * 0.335, S * 0.29, S * 0.305, S * 0.16], fill=(120, 150, 180, 255), width=int(S * 0.012))
d.ellipse([S * 0.294, S * 0.146, S * 0.318, S * 0.17], fill=(255, 90, 60, 255))

icon = img.resize((1024, 1024), Image.LANCZOS)
icon.save(os.path.join(DESKTOP, "icon.png"))
icon.save(os.path.join(DESKTOP, "icon.ico"), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
print("icon written:", os.path.join(DESKTOP, "icon.png"), os.path.join(DESKTOP, "icon.ico"))
