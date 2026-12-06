# Stack Sans Text variable (woff2, latin + latin-ext de fontsource) → TTF estáticos por peso, unidos.
import sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.merge import Merger
src, out = sys.argv[1], sys.argv[2]
tmp = os.path.dirname(out.rstrip("/")) or "."
for w in (300, 400, 500, 600, 700):
    partes = []
    for sub in ("latin", "latin-ext"):
        f = TTFont(f"{src}/stack-sans-text-{sub}-wght-normal.woff2")
        i = instancer.instantiateVariableFont(f, {"wght": w}, updateFontNames=False)
        i.flavor = None
        p = f"/tmp/claude-1000/s/320848346495/scratchpad/ss-{sub}-{w}.ttf"
        i.save(p); partes.append(p)
    m = Merger().merge(partes)
    n = m["name"]
    nombres = {300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}
    for rec in n.names:
        if rec.nameID in (1, 16): rec.string = "Stack Sans Text"
        if rec.nameID in (2, 17): rec.string = nombres[w]
        if rec.nameID == 4: rec.string = f"Stack Sans Text {nombres[w]}"
        if rec.nameID == 6: rec.string = f"StackSansText-{nombres[w]}"
    m["OS/2"].usWeightClass = w
    m.save(f"{out}/StackSansText-{w}.ttf")
    cm = m.getBestCmap()
    print(w, len(cm), all(ord(c) in cm for c in "áéíóúñÑ¿¡×Ø²³ΩµΔφ±·–—→"), [c for c in "×Ø²³ΩµΔφ±·–—→≤≥√" if ord(c) not in cm])
