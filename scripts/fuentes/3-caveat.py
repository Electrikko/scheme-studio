# Letra a mano para el trazo «mano»: Caveat 2.000 (OFL, Google Fonts) fijada en 400–700 desde la variable.
# python 3-caveat.py <Caveat-VariableFont_wght.ttf> assets/fonts
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
src, out = sys.argv[1], sys.argv[2]
ESTILO = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}
for w, st in ESTILO.items():
    f = instancer.instantiateVariableFont(TTFont(src), {"wght": w})
    n = f["name"]
    for rec in [r for r in n.names if r.nameID in (1, 2, 4, 6, 16, 17)]:
        n.removeNames(nameID=rec.nameID)
    ribbi = w in (400, 700)
    n.setName("Caveat" if ribbi else f"Caveat {st}", 1, 3, 1, 0x409)
    n.setName(st if ribbi else "Regular", 2, 3, 1, 0x409)
    n.setName(f"Caveat {st}" if st != "Regular" else "Caveat", 4, 3, 1, 0x409)
    n.setName(f"Caveat-{st}", 6, 3, 1, 0x409)
    if not ribbi:
        n.setName("Caveat", 16, 3, 1, 0x409)
        n.setName(st, 17, 3, 1, 0x409)
    f["OS/2"].usWeightClass = w
    f["OS/2"].fsSelection = (f["OS/2"].fsSelection & ~0b1100001) | (0b100000 if w == 700 else 0b1000000)
    f["head"].macStyle = 1 if w == 700 else 0
    f.save(f"{out}/Caveat-{w}.ttf")
    t = TTFont(f"{out}/Caveat-{w}.ttf")
    print(w, t["name"].getDebugName(1), "/", t["name"].getDebugName(2), "/", t["name"].getDebugName(4), t["OS/2"].usWeightClass)
