---
name: esquemas-electricos
description: Dibuja esquemas y planos eléctricos (funcional, multifilar, unifilar, cuadro general, planta, mando de motores) con el conector Scheme Studio, sueltos o dentro de apuntes, prácticas y memorias. Úsala siempre que se pida un esquema eléctrico o un documento que lo lleve.
---

# Esquemas eléctricos con Scheme Studio

1. No dibujes el esquema tú (ni SVG, ni mermaid, ni ASCII). Usa las herramientas de Scheme Studio.
2. La primera vez en la conversación, llama a `guia` para ver el formato.
3. Un mismo `circuito` sirve para el funcional, el multifilar y el unifilar: cambia solo `tipo`.
4. Esquema suelto → `dibujar_esquema` (PDF por defecto). Varios en un PDF → `esquemas`.
5. Con texto alrededor (apuntes, práctica, memoria, examen) → `crear_documento` con bloques ```cajetin entre los párrafos.
6. Lo que no cubren las vistas (potencia, motores, automatismos) → tipo `libre` con `buscar_simbolos`.
7. Al terminar, di la ruta del archivo. No describas el esquema línea a línea: el usuario lo ve.
