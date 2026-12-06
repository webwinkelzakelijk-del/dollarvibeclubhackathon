# contact sheet for a filmstrip directory: python e2e/contact-sheet.py DIR PREFIX COLS
import sys, glob, os
from PIL import Image, ImageDraw
d, prefix, cols = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 7
fs = sorted(glob.glob(os.path.join(d, prefix + "-*.jpg")))
if not fs:
    sys.exit("no frames")
im0 = Image.open(fs[0])
tw = 300 if im0.width > im0.height else 130
th = round(tw * im0.height / im0.width)
rows = (len(fs) + cols - 1) // cols
sheet = Image.new("RGB", (cols * tw, rows * (th + 16)), (40, 40, 40))
dr = ImageDraw.Draw(sheet)
for i, f in enumerate(fs):
    x, y = (i % cols) * tw, (i // cols) * (th + 16)
    sheet.paste(Image.open(f).convert("RGB").resize((tw - 2, th)), (x, y + 16))
    dr.text((x + 4, y + 2), os.path.basename(f).split("-")[-1].replace(".jpg", ""), fill=(242, 192, 107))
sheet.save(os.path.join(d, f"sheet-{prefix}.png"))
print(os.path.join(d, f"sheet-{prefix}.png"))
