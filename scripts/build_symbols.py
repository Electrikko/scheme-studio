#!/usr/bin/env python3
"""Convierte la colección de elementos de QElectroTech (.elmt) en assets/symbols/qet.json.

Uso: python3 scripts/build_symbols.py <carpeta elements de QElectroTech>

Solo se ejecuta al preparar el repositorio (el JSON resultante va en el repo).
Los elementos de QElectroTech se distribuyen con licencia CC-BY 3.0
(https://qelectrotech.org) — ver assets/symbols/LICENCIA-QElectroTech.txt.
"""
import json
import math
import os
import re
import sys
import xml.etree.ElementTree as ET

CARPETAS = ["10_electric/10_allpole", "10_electric/11_singlepole", "10_electric/91_en_60617"]
WEIGHT = {"none": 0, "thin": 0.6, "normal": 1, "hight": 1.8, "high": 1.8, "eleve": 2.6}
LANGS = ("es", "en", "fr", "ca", "it", "de", "pt")


def num(el, k, d=0.0):
    try:
        return round(float(el.get(k, d)), 2)
    except (TypeError, ValueError):
        return d


def estilo(el):
    st = dict(p.split(":", 1) for p in (el.get("style") or "").split(";") if ":" in p)
    w = WEIGHT.get(st.get("line-weight", "normal"), 1)
    fill = st.get("filling", "none")
    if fill in ("none", "hor", "ver", "bdiag", "fdiag"):
        fill = 0
    elif fill == "white":
        fill = 1  # papel
    else:
        fill = 2  # tinta
    dash = {"dashed": 1, "dotted": 2, "dashdotted": 3}.get(st.get("line-style"), 0)
    return w, fill, dash


def arco(x, y, w, h, start, span):
    rx, ry, cx, cy = w / 2, h / 2, x + w / 2, y + h / 2
    a0, a1 = math.radians(start), math.radians(start + span)
    p0 = (cx + rx * math.cos(a0), cy - ry * math.sin(a0))
    p1 = (cx + rx * math.cos(a1), cy - ry * math.sin(a1))
    large = 1 if abs(span) > 180 else 0
    sweep = 0 if span > 0 else 1
    return f"M{p0[0]:.2f} {p0[1]:.2f}A{rx:.2f} {ry:.2f} 0 {large} {sweep} {p1[0]:.2f} {p1[1]:.2f}"


def convertir(path, raiz):
    root = ET.parse(path).getroot()
    if root.tag != "definition":
        return None
    desc = root.find("description")
    if desc is None:
        return None
    prims, terms, xs, ys = [], [], [], []

    def caja(*pts):
        for a, b in pts:
            xs.append(a)
            ys.append(b)

    for el in desc:
        t = el.tag
        if t == "terminal":
            x, y = num(el, "x"), num(el, "y")
            terms.append([x, y, el.get("orientation", "n"), (el.get("name") or "").strip()])
            caja((x, y))
            continue
        w, fill, dash = estilo(el)
        if t == "line":
            x1, y1, x2, y2 = num(el, "x1"), num(el, "y1"), num(el, "x2"), num(el, "y2")
            prims.append(["l", x1, y1, x2, y2, w, dash, el.get("end1", "none"), el.get("end2", "none")])
            caja((x1, y1), (x2, y2))
        elif t == "rect":
            x, y, ww, hh = num(el, "x"), num(el, "y"), num(el, "width"), num(el, "height")
            prims.append(["r", x, y, ww, hh, num(el, "rx"), w, fill, dash])
            caja((x, y), (x + ww, y + hh))
        elif t in ("ellipse", "circle"):
            x, y = num(el, "x"), num(el, "y")
            ww = num(el, "width", num(el, "diameter"))
            hh = num(el, "height", ww)
            prims.append(["e", round(x + ww / 2, 2), round(y + hh / 2, 2), round(ww / 2, 2), round(hh / 2, 2), w, fill, dash])
            caja((x, y), (x + ww, y + hh))
        elif t == "polygon":
            pts, i = [], 1
            while el.get(f"x{i}") is not None:
                pts.append([num(el, f"x{i}"), num(el, f"y{i}")])
                i += 1
            if len(pts) >= 2:
                prims.append(["p", 0 if el.get("closed") == "false" else 1, pts, w, fill, dash])
                caja(*pts)
        elif t == "arc" and num(el, "angle") == 0:
            continue  # QElectroTech no dibuja un arco de ángulo 0
        elif t == "arc":
            x, y, ww, hh = num(el, "x"), num(el, "y"), num(el, "width"), num(el, "height")
            prims.append(["a", arco(x, y, ww, hh, num(el, "start"), num(el, "angle")), w, dash])
            caja((x, y), (x + ww, y + hh))
        elif t == "text":
            txt = (el.get("text") or "").strip()
            if not txt:
                continue
            m = re.match(r"[^,]*,(\d+(?:\.\d+)?)", el.get("font") or "")
            size = float(m.group(1)) if m else num(el, "size", 9)
            x, y = num(el, "x"), num(el, "y")
            prims.append(["t", x, y, size, txt, num(el, "rotation")])
            caja((x, y - size), (x + size * 0.6 * len(txt), y))
    if not prims or not xs:
        return None
    names = {}
    for n in root.iter("name"):
        if n.get("lang") in LANGS and (n.text or "").strip():
            names[n.get("lang")] = " ".join(n.text.split())
    info = (root.findtext("informations") or "").strip()
    rel = os.path.relpath(path, raiz)[:-5]
    return {
        "id": rel,
        "n": names,
        "b": [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)],
        "p": prims,
        "t": terms,
        **({"i": info[:120]} if info else {}),
        **({"k": root.get("link_type")} if root.get("link_type") not in (None, "simple") else {}),
    }


def main():
    raiz = sys.argv[1]
    out = []
    for c in CARPETAS:
        for d, _, files in os.walk(os.path.join(raiz, c)):
            for fn in sorted(files):
                if fn.endswith(".elmt"):
                    try:
                        e = convertir(os.path.join(d, fn), raiz)
                    except ET.ParseError:
                        e = None
                    if e:
                        out.append(e)
    out.sort(key=lambda e: e["id"])
    dst = os.path.join(os.path.dirname(__file__), "..", "assets", "symbols")
    os.makedirs(dst, exist_ok=True)
    with open(os.path.join(dst, "qet.json"), "w") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(raiz, "ELEMENTS.LICENSE")) as src, open(os.path.join(dst, "LICENCIA-QElectroTech.txt"), "w") as fh:
        fh.write("Símbolos convertidos de la colección oficial de QElectroTech (https://qelectrotech.org).\n"
                 "Scheme Studio los redibuja con su propio trazo y color; la forma y los bornes son los originales.\n\n")
        fh.write(src.read())
    print(len(out), "elementos")


if __name__ == "__main__":
    main()
