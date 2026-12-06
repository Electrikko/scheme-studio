# Añade a Stack Sans Text los signos eléctricos que no trae (Ω µ Δ √ ≤ ≥ de Jost, → de Geist).
import sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
D = "assets/fonts"; T = "/tmp/claude-1000/s/320848346495/scratchpad"
def donante(f, chars, out):
    t = TTFont(f)
    o = subset.Options(); o.layout_features = []; o.notdef_outline = False; o.name_IDs = []; o.glyph_names = False
    s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in chars]); s.subset(t)
    for tb in ("GSUB", "GPOS", "GDEF", "kern"):
        if tb in t: del t[tb]
    t.save(out); return out
for w in (300, 400, 500, 600, 700):
    base = f"{D}/StackSansText-{w}.ttf"
    j = donante(f"{D}/Jost-{min(w, 600)}.ttf", "ΩµΔ√≤≥", f"{T}/j{w}.ttf")
    g = donante(f"{D}/Geist-{max(400, w)}.ttf", "→", f"{T}/g{w}.ttf")
    b = TTFont(base); b.save(f"{T}/b{w}.ttf")
    m = Merger().merge([f"{T}/b{w}.ttf", j, g])
    m.save(base)
    cm = m.getBestCmap(); print(w, [c for c in "ΩµΔ√≤≥→×²áñ¿" if ord(c) not in cm], m["name"].getDebugName(1), m["OS/2"].usWeightClass)
