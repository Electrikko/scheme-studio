Cómo se hicieron assets/fonts/StackSansText-*.ttf (hace falta Python con fonttools y brotli, en un venv):

1. `python 1-stack-a-ttf.py node_modules/@fontsource-variable/stack-sans-text/files assets/fonts`: fija los pesos 300–700 de la variable (latin + latin-ext) y los une.
2. `python 2-injerto-signos.py`: añade √ ≤ ≥ de Jost y → de Geist.
3. Después se cambió el griego (Ω µ Δ φ) por el de DejaVu Sans escalado a 1000 UPM y se rehicieron los nombres (familia «Stack Sans Text», estilos Light…Bold).

assets/fonts/Caveat-*.ttf (letra del trazo «mano», OFL, licencia en OFL-Caveat.txt):

4. `python 3-caveat.py Caveat-VariableFont_wght.ttf assets/fonts`: fija los pesos 400–700 de la variable de Google Fonts (Caveat 2.000). No trae Ω Δ φ √ →: el motor los pone en Stack Sans con un `<tspan>` (text.ts).
