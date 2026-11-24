"""Achica PNG para revisarlos rápido: python3 scripts/mirar.py <ancho> <archivos...> (escribe *-chico.jpg al lado)."""
import sys
from PIL import Image
w = int(sys.argv[1])
for f in sys.argv[2:]:
    im = Image.open(f).convert('RGB'); h = round(im.height * w / im.width)
    im.resize((w, h), Image.LANCZOS).save(f.rsplit('.', 1)[0] + '-chico.jpg', quality=88)
