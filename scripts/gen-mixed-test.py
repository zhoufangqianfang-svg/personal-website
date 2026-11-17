from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.join(os.getcwd(), "shots", "ocr-tests")
os.makedirs(OUT, exist_ok=True)

EN = r"C:\Windows\Fonts\georgia.ttf"
ZH = r"C:\Windows\Fonts\msyh.ttc"

W, H = 1240, 1600
img = Image.new("RGB", (W, H), "#fffdf8")
draw = ImageDraw.Draw(img)

en = ImageFont.truetype(EN, 30)
ipa = ImageFont.truetype("C:\\Windows\\Fonts\\segoeui.ttf", 24)
zh = ImageFont.truetype(ZH, 24)
head = ImageFont.truetype(EN, 20)

y = 80
draw.text((80, y), "Unit 3  Vocabulary", font=head, fill="#8a8478")
y += 60
draw.text((80, y), "Read the passage, then learn the words below.", font=en, fill="#1a1a1a")
y += 70

sentences = [
    "A good picture book can turn a quiet evening into an adventure.",
    "Children point at the drawings and ask questions that adults have",
    "forgotten how to ask.",
    "That is why we read the same story again and again.",
]
for line in sentences:
    draw.text((80, y), line, font=en, fill="#111111")
    y += 48

y += 40
draw.text((80, y), "New words", font=head, fill="#8a8478")
y += 50

words = [
    ("adventure", "/ədˈventʃə/", "n. 冒险；冒险经历"),
    ("picture", "/ˈpɪktʃə/", "n. 图画；照片"),
    ("forgotten", "/fəˈɡɒtn/", "v. 忘记（forget 的过去分词）"),
]
for word, phonetic, meaning in words:
    draw.text((80, y), word, font=en, fill="#111111")
    draw.text((300, y + 4), phonetic, font=ipa, fill="#555555")
    draw.text((620, y + 4), meaning, font=zh, fill="#555555")
    y += 56

draw.text((600, H - 70), "42", font=head, fill="#999999")

path = os.path.join(OUT, "mixed.png")
img.save(path)
print(path, os.path.getsize(path))
