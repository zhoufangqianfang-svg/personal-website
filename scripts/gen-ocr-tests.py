from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os

OUT = os.path.join(os.getcwd(), "shots", "ocr-tests")
os.makedirs(OUT, exist_ok=True)

FONT_PATH = r"C:\Windows\Fonts\georgia.ttf"


def wrap(draw, text, font, max_width):
    words = text.split()
    lines, current = [], ""
    for word in words:
        trial = (current + " " + word).strip()
        if draw.textlength(trial, font=font) <= max_width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def render(paragraphs, path, background, color, rotate=0.0, blur=0.0, scale=1.0,
           width=1240, height=1560, font_size=31, margin=84):
    img = Image.new("RGB", (width, height), background)
    draw = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT_PATH, font_size)
    y = margin
    for paragraph in paragraphs:
        for line in wrap(draw, paragraph, font, width - margin * 2):
            draw.text((margin, y), line, font=font, fill=color)
            y += int(font_size * 1.55)
        y += int(font_size * 0.75)

    if blur:
        img = img.filter(ImageFilter.GaussianBlur(blur))
    if rotate:
        img = img.rotate(rotate, resample=Image.BICUBIC, expand=False, fillcolor=background)
    if scale != 1.0:
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)

    img.save(path, quality=88)
    return path


PARAGRAPHS_A = [
    "Learning a language is like opening a window on a world you have never seen.",
    "At first the letters look strange, and the sounds refuse to stay in your memory.",
    "Then one morning a sentence makes sense, and the window quietly opens. You begin to notice small things: a phrase in a song, a sign on the street, a joke you finally understand.",
]

PARAGRAPHS_B = [
    "A good picture book can turn a quiet evening into an adventure.",
    "Children point at the drawings and ask questions that adults have forgotten how to ask.",
    "That is why we read the same story again and again, and still find something new in it.",
]

render(PARAGRAPHS_A, os.path.join(OUT, "clear.png"), "#ffffff", "#111111")
render(PARAGRAPHS_A, os.path.join(OUT, "photo.jpg"), "#f2ecdd", "#2b2b2b",
       rotate=1.2, blur=0.6, scale=0.92)
render(PARAGRAPHS_B, os.path.join(OUT, "blurry.png"), "#fbfbfb", "#1d1d1d", blur=2.6)

for name in ("clear.png", "photo.jpg", "blurry.png"):
    path = os.path.join(OUT, name)
    print(name, os.path.getsize(path))
