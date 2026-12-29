"""Draws the app icon for Windows, Mac, Android and the manual. Needs Pillow; run again only if the design changes."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android/app/src/main/res"
BLUE, WHITE = (35, 112, 207, 255), (255, 255, 255, 255)
SIZE = 1024


def bezier(p0, p1, p2, p3, steps=60):
    for i in range(steps + 1):
        t = i / steps
        yield tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t**2 * c + t**3 * d
                    for a, b, c, d in zip(p0, p1, p2, p3))


def pick(scale):
    """A white guitar pick with an eighth note, on a transparent square."""
    image = Image.new("RGBA", (SIZE, SIZE))
    draw = ImageDraw.Draw(image)

    def at(x, y):
        return SIZE / 2 + x * scale * SIZE, SIZE / 2 + y * scale * SIZE

    right = [*bezier((0, -0.40), (0.24, -0.40), (0.42, -0.36), (0.42, -0.20)),
             *bezier((0.42, -0.20), (0.42, 0.05), (0.14, 0.44), (0, 0.44))]
    draw.polygon([at(x, y) for x, y in right] + [at(-x, y) for x, y in reversed(right)], fill=WHITE)
    draw.ellipse([*at(-0.15, 0.06), *at(0.03, 0.20)], fill=BLUE)
    draw.rectangle([*at(-0.01, -0.26), *at(0.03, 0.13)], fill=BLUE)
    flag = [*bezier((0.03, -0.26), (0.05, -0.14), (0.20, -0.12), (0.15, 0.04)),
            *bezier((0.15, 0.04), (0.15, -0.06), (0.08, -0.09), (0.03, -0.10))]
    draw.polygon([at(x, y) for x, y in flag], fill=BLUE)
    return image


def tile(radius, scale):
    image = Image.new("RGBA", (SIZE, SIZE))
    ImageDraw.Draw(image).rounded_rectangle([0, 0, SIZE - 1, SIZE - 1], radius * SIZE, fill=BLUE)
    image.alpha_composite(pick(scale))
    return image


def save(image, path, size):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(path, optimize=True)


square, circle = tile(0.2, 0.9), tile(0.5, 0.75)
save(square, ROOT / "resources/icon.png", 512)
save(square, ROOT / "docs/images/icon.png", 128)
# Mac icons have empty space around them, or they look larger than the others in the Dock.
mac = Image.new("RGBA", (SIZE, SIZE))
mac.alpha_composite(square.resize((824, 824), Image.LANCZOS), (100, 100))
save(mac, ROOT / "resources/icon-mac.png", SIZE)
for density, factor in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
    folder = RES / f"mipmap-{density}"
    save(square, folder / "ic_launcher.png", int(48 * factor))
    save(circle, folder / "ic_launcher_round.png", int(48 * factor))
    # Android cuts this to its own shape, so the outer third stays empty.
    save(pick(0.55), folder / "ic_launcher_foreground.png", int(108 * factor))
