"""Generate the game's pixel art. Run with Python 3 and Pillow from any directory."""
from math import cos, pi, sin
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "public" / "assets"
OUTPUT = ASSETS / "sprites"
INK = "#191c2c"
STEEL = "#41485e"
WHITE = "#fff4d2"
CLEAR = (0, 0, 0, 0)

COLORS = {
    "bolt": ("#ffd26d", "#8d572d", "#fff3ba"),
    "slag": ("#9fe0c6", "#32695c", "#e7faaa"),
    "hammer": ("#ff9975", "#853841", "#ffe4a3"),
    "magnet": ("#e7a1ff", "#733f99", "#f7deff"),
    "mine": ("#f6a052", "#8a4738", "#ffe665"),
    "toaster": ("#ffac66", "#9d5037", "#fff1bd"),
    "air": ("#fff1a3", "#5a7291", "#ffffff"),
    "cluster": ("#f96ca8", "#96356d", "#ffc9ed"),
    "frost": ("#7de9ff", "#4062a9", "#effcff"),
    "scarab": ("#a8e84e", "#477348", "#e5ff9b"),
    "prism": ("#d781ff", "#7046a4", "#fcf0ff"),
    "stamp": ("#f26551", "#77324d", "#ffcb6b"),
}

# A shape is listed clockwise so its dark outline also reads at menu scale.
WEAPON_BODY = {
    "bolt": [(1, 5), (7, 5), (9, 3), (24, 3), (26, 6), (30, 6), (30, 10), (13, 10), (10, 14), (6, 14), (7, 9), (1, 9)],
    "slag": [(2, 8), (6, 4), (11, 3), (22, 3), (23, 1), (29, 1), (29, 5), (26, 5), (29, 8), (27, 12), (21, 14), (8, 14), (3, 11)],
    "hammer": [(1, 7), (17, 7), (17, 2), (28, 1), (30, 4), (30, 12), (28, 14), (17, 13), (17, 10), (1, 10)],
    "magnet": [(2, 6), (10, 6), (14, 2), (29, 2), (29, 6), (19, 6), (17, 8), (20, 10), (29, 10), (29, 14), (14, 14), (10, 10), (2, 10)],
    "mine": [(2, 10), (6, 6), (13, 6), (14, 2), (17, 2), (18, 6), (25, 6), (30, 10), (28, 13), (4, 13)],
    "toaster": [(2, 5), (6, 5), (6, 1), (11, 1), (13, 5), (20, 5), (20, 2), (25, 2), (26, 5), (29, 5), (30, 12), (27, 14), (4, 14), (2, 11)],
    "air": [(1, 3), (6, 3), (12, 6), (20, 6), (24, 4), (29, 4), (30, 7), (27, 10), (20, 10), (13, 13), (8, 13), (10, 9), (3, 9)],
    "cluster": [(2, 7), (7, 7), (10, 3), (21, 2), (26, 4), (30, 7), (28, 11), (23, 14), (11, 13), (7, 10), (2, 10)],
    "frost": [(1, 7), (8, 7), (13, 2), (22, 1), (30, 7), (27, 11), (21, 14), (13, 13), (8, 10), (1, 10)],
    "scarab": [(2, 6), (6, 8), (10, 4), (21, 3), (24, 5), (29, 4), (30, 7), (26, 10), (28, 13), (23, 14), (19, 11), (12, 11), (8, 14), (5, 13), (7, 10), (2, 9)],
    "prism": [(1, 7), (6, 7), (8, 3), (17, 3), (22, 1), (26, 4), (26, 6), (30, 8), (26, 10), (26, 12), (22, 14), (17, 11), (7, 11), (4, 14), (2, 14)],
    "stamp": [(3, 5), (7, 5), (9, 1), (22, 1), (27, 5), (29, 5), (29, 12), (24, 12), (22, 14), (9, 14), (7, 12), (3, 12)],
}


def sheet(size):
    image = Image.new("RGBA", size, CLEAR)
    return image, ImageDraw.Draw(image)


def save(image, name, scale=2):
    if scale != 1:
        image = image.resize((image.width * scale, image.height * scale), Image.Resampling.NEAREST)
    image.save(OUTPUT / f"{name}.png", optimize=True)


def robot(name, body, shadow, trim, visor):
    image, draw = sheet((24, 32))
    draw.polygon([(3, 4), (7, 1), (18, 1), (22, 5), (22, 13), (18, 16), (21, 19), (20, 24),
                  (18, 24), (18, 27), (22, 28), (22, 30), (13, 30), (12, 25), (10, 25),
                  (9, 30), (1, 30), (1, 28), (5, 26), (5, 23), (2, 20), (2, 16), (6, 14), (3, 11)], fill=INK)
    draw.polygon([(5, 5), (8, 3), (18, 3), (20, 5), (20, 11), (17, 14), (8, 14), (5, 11)], fill=body)
    draw.line([(6, 6), (6, 5), (17, 4)], fill=trim, width=2)
    draw.rounded_rectangle((8, 6, 20, 11), radius=1, fill=INK)
    draw.rectangle((11, 7, 13, 9), fill=visor)
    draw.rectangle((16, 7, 18, 9), fill=visor)
    draw.polygon([(7, 16), (17, 16), (18, 22), (15, 24), (8, 24), (6, 21)], fill=shadow)
    draw.rectangle((8, 16, 15, 20), fill=body)
    draw.line((8, 17, 14, 17), fill=trim)
    draw.rectangle((10, 19, 12, 21), fill=INK)
    draw.point((11, 20), fill=visor)
    draw.rectangle((3, 17, 5, 21), fill=body)
    draw.rectangle((18, 18, 20, 21), fill=trim)
    draw.polygon([(6, 24), (9, 25), (8, 28), (3, 28), (6, 26)], fill=body)
    draw.polygon([(14, 25), (17, 25), (17, 27), (20, 28), (14, 28)], fill=shadow)
    draw.line((3, 29, 8, 29), fill=STEEL)
    draw.line((14, 29, 20, 29), fill=STEEL)
    save(image, name)


def weapon(name):
    bright, shade, glint = COLORS[name]
    image, draw = sheet((32, 16))
    outline = WEAPON_BODY[name]
    draw.polygon(outline, fill=bright, outline=INK, width=2)
    if name == "magnet":
        draw.line((21, 4, 27, 4), fill=glint, width=2)
        draw.line((21, 12, 27, 12), fill=shade, width=2)
    else:
        draw.line((12, 7, 21, 7), fill=shade, width=3)
    patterns = {
        "bolt": [(9, 5, 21, 5), (24, 8, 27, 8)],
        "slag": [(8, 8, 11, 5), (16, 11, 20, 9)],
        "hammer": [(21, 4, 27, 4), (24, 4, 24, 10)],
        "magnet": [(13, 8, 17, 8)],
        "mine": [(14, 5, 17, 5), (9, 9, 22, 9)],
        "toaster": [(7, 8, 23, 8), (23, 11, 26, 11)],
        "air": [(6, 7, 21, 8), (23, 6, 27, 6)],
        "cluster": [(12, 5, 15, 6), (17, 8, 22, 6), (20, 11, 24, 10)],
        "frost": [(14, 5, 20, 3), (15, 9, 22, 6), (22, 10, 26, 8)],
        "scarab": [(10, 6, 20, 5), (24, 7, 26, 7)],
        "prism": [(11, 5, 17, 5), (20, 9, 24, 6), (22, 10, 25, 8)],
        "stamp": [(12, 4, 19, 4), (16, 4, 16, 10), (12, 10, 19, 10)],
    }
    for line in patterns[name]:
        draw.line(line, fill=glint, width=2)
    # Finish each silhouette at export resolution with hardware and material details.
    image = image.resize((64, 32), Image.Resampling.NEAREST)
    draw = ImageDraw.Draw(image)
    if name == "bolt":
        draw.rectangle((32, 9, 48, 14), fill=STEEL, outline=INK)
        for x in (34, 39, 44):
            draw.line((x, 10, x - 1, 13), fill=glint)
        draw.rectangle((51, 11, 59, 18), outline=INK, width=2)
    elif name == "slag":
        for x in (19, 28, 37):
            draw.line((x, 10, x - 4, 22), fill=shade, width=2)
        draw.ellipse((45, 0, 55, 9), outline=glint, width=2)
    elif name == "hammer":
        draw.rectangle((41, 5, 54, 23), outline=shade, width=2)
        draw.polygon([(49, 7), (44, 15), (48, 15), (46, 22), (54, 12), (50, 12)], fill=glint)
    elif name == "magnet":
        for x in (42, 47, 52):
            draw.line((x, 5, x + 2, 10), fill=shade, width=2)
            draw.line((x, 21, x + 2, 26), fill=shade, width=2)
    elif name == "mine":
        for x in (11, 23, 35, 47):
            draw.polygon([(x, 20), (x + 5, 16), (x + 8, 16), (x + 3, 21)], fill=INK)
        draw.rectangle((29, 5, 33, 9), fill=glint)
    elif name == "toaster":
        draw.rounded_rectangle((12, 14, 43, 24), 2, fill=shade, outline=INK)
        for x in (17, 24, 31):
            draw.line((x, 21, x + 4, 17), fill=glint, width=2)
        draw.ellipse((47, 15, 54, 22), fill=STEEL, outline=INK)
    elif name == "air":
        draw.polygon([(21, 12), (34, 2), (43, 2), (33, 14)], fill=shade, outline=INK)
        draw.polygon([(35, 12), (43, 8), (49, 10), (44, 14)], fill="#78bece", outline=INK)
    elif name == "cluster":
        for x, y in ((22, 12), (34, 9), (34, 19), (45, 14)):
            draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=shade, outline=INK)
            draw.rectangle((x - 1, y - 2, x + 1, y), fill=glint)
    elif name == "frost":
        for tip in ((23, 9), (40, 4), (54, 14), (41, 25), (25, 22)):
            draw.line((35, 15, *tip), fill=glint, width=2)
    elif name == "scarab":
        draw.line((20, 17, 40, 10), fill=INK, width=2)
        for x in (17, 27, 38):
            draw.line((x, 21, x - 4, 26, x - 7, 26), fill=glint, width=2)
    elif name == "prism":
        for x in (14, 21, 28):
            draw.line((x, 11, x + 2, 18), fill=shade, width=3)
        draw.polygon([(39, 13), (47, 6), (57, 16), (47, 20)], fill=bright, outline=INK)
        draw.line((42, 13, 47, 9, 51, 13), fill=glint, width=2)
    else:
        draw.rectangle((20, 5, 44, 24), fill=shade, outline=INK)
        draw.line((24, 18, 30, 10, 38, 17, 31, 17, 31, 21), fill=glint, width=2)
    save(image, f"weapon_{name}", scale=1)


def projectile(name):
    bright, shade, glint = COLORS[name]
    image, draw = sheet((16, 16))
    if name == "bolt":
        draw.polygon([(1, 5), (5, 6), (10, 4), (14, 8), (10, 11), (5, 9), (1, 10), (3, 8)], fill=bright, outline=INK)
        draw.line((5, 8, 12, 8), fill=glint, width=2)
    elif name == "air":
        draw.polygon([(1, 2), (6, 5), (11, 5), (14, 8), (11, 11), (6, 11), (1, 14), (3, 8)],
                     fill=shade, outline=INK)
        draw.line((4, 8, 12, 8), fill=bright, width=3)
        draw.point((11, 7), fill=glint)
    elif name == "prism":
        draw.polygon([(8, 1), (10, 5), (14, 8), (10, 10), (8, 14), (5, 10), (1, 8), (5, 5)],
                     fill=bright, outline=shade)
        draw.polygon([(8, 4), (11, 8), (8, 11), (4, 8)], fill=glint)
    elif name in {"frost", "cluster", "stamp"}:
        outline = [(8, 1), (12, 4), (14, 8), (11, 14), (5, 14), (1, 8), (4, 4)]
        if name == "stamp":
            outline = [(5, 1), (11, 1), (13, 4), (13, 13), (11, 14), (4, 14), (2, 13), (2, 4)]
        draw.polygon(outline, fill=shade, outline=INK)
        draw.polygon([(8, 3), (12, 7), (9, 12), (5, 11), (3, 7)], fill=bright)
        draw.line((6, 5, 10, 7, 7, 10), fill=glint, width=2)
    elif name == "scarab":
        draw.ellipse((2, 3, 14, 12), fill=shade, outline=INK)
        draw.polygon([(4, 5), (10, 4), (13, 7), (10, 10), (4, 9)], fill=bright)
        draw.line((4, 7, 10, 6), fill=glint)
        draw.point((12, 8), fill=glint)
    elif name == "hammer":
        draw.polygon([(1, 5), (6, 5), (6, 2), (12, 2), (14, 4), (14, 12),
                      (12, 14), (6, 14), (6, 10), (1, 10)], fill=shade, outline=INK)
        draw.rectangle((8, 4, 12, 11), fill=bright)
        draw.line((11, 4, 11, 10), fill=glint)
    elif name == "mine":
        draw.polygon([(1, 9), (5, 5), (7, 5), (7, 2), (9, 2), (9, 5), (11, 5),
                      (14, 9), (12, 13), (3, 13)], fill=shade, outline=INK)
        draw.line((4, 9, 11, 9), fill=bright, width=2)
        draw.point((8, 3), fill=glint)
    elif name == "toaster":
        draw.polygon([(4, 14), (3, 8), (1, 6), (2, 3), (6, 1), (10, 1), (13, 3),
                      (14, 6), (12, 8), (11, 14)], fill=shade, outline=INK)
        draw.polygon([(5, 12), (5, 7), (3, 5), (6, 3), (10, 3), (12, 5), (10, 7), (10, 12)], fill=bright)
        draw.line((6, 6, 9, 6), fill=glint)
    elif name == "magnet":
        draw.polygon([(13, 3), (5, 3), (2, 6), (2, 10), (5, 13), (13, 13), (13, 9),
                      (7, 9), (6, 8), (7, 7), (13, 7)], fill=bright, outline=INK)
        draw.line((11, 5, 13, 5), fill=glint)
        draw.line((11, 11, 13, 11), fill=glint)
    else:
        draw.ellipse((2, 3, 13, 14), fill=shade, outline=INK)
        draw.ellipse((4, 5, 11, 12), fill=bright)
        draw.line((5, 9, 10, 9), fill=shade)
        draw.rectangle((7, 1, 10, 4), fill=glint, outline=INK)
    save(image, f"projectile_{name}")


def burst(name, index):
    bright, shade, glint = COLORS[name]
    image, draw = sheet((32, 32))
    spokes = {"bolt": 4, "slag": 7, "hammer": 5, "magnet": 8, "mine": 4, "air": 6,
              "toaster": 5, "cluster": 10, "frost": 6, "scarab": 6, "prism": 4, "stamp": 8}[name]
    radius = (8, 12, 14, 14)[index]
    points = []
    for step in range(spokes * 2):
        angle = step * pi / spokes - pi / 2
        distance = radius if step % 2 == 0 else radius * 0.53
        points.append((round(15.5 + cos(angle) * distance), round(15.5 + sin(angle) * distance)))
    draw.polygon(points, fill=shade, outline=bright)
    if index < 3:
        inner = max(3, radius // 2)
        draw.polygon([(16, 16 - inner), (16 + inner, 16), (16, 16 + inner), (16 - inner, 16)],
                     fill=bright, outline=glint)
    if index >= 2:
        draw.rectangle((12, 12, 19, 19), fill=CLEAR)
    return image


def equipment():
    for name, body, symbol in [("crate_ammo", "#d18b42", "ammo"), ("crate_repair", "#509f85", "repair"),
                               ("crate_case", "#ac6875", "case")]:
        image, draw = sheet((16, 16))
        draw.polygon([(1, 6), (4, 2), (12, 2), (14, 5), (14, 14), (1, 14)], fill=body, outline=INK)
        draw.line((2, 6, 13, 6), fill=INK)
        draw.line((3, 8, 3, 12), fill=WHITE)
        draw.line((12, 8, 12, 12), fill=WHITE)
        if symbol == "repair":
            draw.rectangle((7, 8, 8, 12), fill=WHITE)
            draw.rectangle((6, 9, 9, 11), fill=WHITE)
        elif symbol == "ammo":
            for x in (6, 9):
                draw.line((x, 8, x, 12), fill=WHITE, width=2)
        else:
            draw.rectangle((6, 8, 9, 11), fill=WHITE, outline=INK)
        save(image, name)

    image, draw = sheet((32, 32))
    draw.polygon([(1, 14), (4, 9), (9, 5), (15, 3), (23, 5), (28, 9), (30, 14),
                  (24, 12), (19, 15), (13, 13), (8, 15)], fill="#e2bb79", outline=INK)
    draw.line((7, 12, 11, 8, 15, 4), fill=WHITE, width=2)
    draw.line((19, 5, 23, 12), fill="#a16b56", width=2)
    draw.line((3, 14, 12, 29), fill=WHITE)
    draw.line((29, 14, 19, 29), fill=WHITE)
    save(image, "parachute")

    for name, light in [("mine_idle", "#ffb76b"), ("mine_armed", "#ff605d")]:
        image, draw = sheet((16, 8))
        draw.polygon([(1, 5), (4, 3), (7, 3), (7, 1), (9, 1), (9, 3), (12, 3), (14, 5), (14, 7),
                      (1, 7)], fill="#a46d52", outline=INK)
        draw.line((4, 5, 12, 5), fill="#e0a879")
        draw.line((7, 2, 9, 2), fill=light)
        save(image, name)

    image, draw = sheet((16, 16))
    draw.polygon([(1, 4), (14, 4), (8, 13)], fill="#ffffff", outline=INK)
    save(image, "turn_marker")
    image, draw = sheet((16, 16))
    draw.ellipse((2, 2, 13, 13), outline=WHITE)
    draw.line((0, 8, 4, 8), fill=WHITE)
    draw.line((11, 8, 15, 8), fill=WHITE)
    draw.line((8, 0, 8, 4), fill=WHITE)
    draw.line((8, 11, 8, 15), fill=WHITE)
    save(image, "target_marker")

    image, draw = sheet((16, 16))
    for x, y in [(1, 1), (9, 3), (5, 8), (13, 12), (1, 13)]:
        draw.line((x, y, x + 1, y), fill=(255, 246, 214, 27))
        draw.point((x, y + 1), fill=(24, 21, 32, 43))
    save(image, "terrain_grain")


def background():
    for original, name in [("yard.webp", "background_yard"), ("shipyard.webp", "background_shipyard")]:
        with Image.open(ASSETS / original) as source:
            sampled = source.convert("RGB").resize((280, 160), Image.Resampling.BOX)
            save(sampled.quantize(colors=64).convert("RGB"), name, 4)

    for name, sky, haze, far, near in [
        ("background_islands", (60, 137, 171), (205, 235, 206), "#6babaf", "#77a7a5"),
        ("background_citadel", (38, 58, 71), (164, 176, 154), "#526e75", "#627d7c"),
    ]:
        image = Image.new("RGB", (280, 160))
        draw = ImageDraw.Draw(image)
        for y in range(160):
            band = y // 4 * 4
            color = tuple(int(a + (b - a) * band / 159) for a, b in zip(sky, haze))
            draw.line((0, y, 279, y), fill=color)
        draw.ellipse((196, 16, 238, 58), fill="#f1da99")
        for x, y, width in [(12, 32, 51), (99, 55, 39), (225, 28, 49), (160, 76, 52)]:
            draw.polygon([(x, y + 4), (x + 7, y + 3), (x + 11, y), (x + 23, y),
                          (x + 29, y + 2), (x + width - 6, y + 2), (x + width, y + 5),
                          (x + 4, y + 5)], fill="#c1d5ca" if "citadel" in name else "#b8e3e3")
        draw.polygon([(0, 120), (30, 99), (65, 123), (104, 100), (135, 120), (153, 94), (194, 123),
                      (217, 103), (245, 120), (272, 98), (279, 108), (279, 159), (0, 159)], fill=far)
        draw.polygon([(0, 141), (21, 128), (38, 137), (72, 122), (106, 142), (143, 125),
                      (171, 138), (197, 122), (230, 142), (250, 128), (279, 138), (279, 159), (0, 159)], fill=near)
        save(image, name, 4)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    robot("robot_copper", "#e18b42", "#9d5436", "#ffcf83", "#92edf2")
    robot("robot_steel", "#5ea8b9", "#355c7c", "#a2e3e9", "#fff1a3")
    equipment()
    background()
    for name in COLORS:
        weapon(name)
        projectile(name)
        animation, _ = sheet((128, 32))
        for index in range(4):
            animation.paste(burst(name, index), (index * 32, 0))
        save(animation, f"blast_{name}")


if __name__ == "__main__":
    main()
