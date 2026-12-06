<p align="center"><img src="docs/capturas/icono.png" width="96" alt="Icono de Scheme Studio"></p>

# Scheme Studio

Le pides a tu IA el multifilar de un punto de luz conmutado y a los pocos segundos lo tienes en PDF, con los símbolos de la norma y su cajetín, guardado en tu carpeta de esquemas. Scheme Studio es gratis y de código abierto, funciona en tu ordenador y lo puede usar Claude, Cursor, Codex o cualquier app que admita servidores MCP locales.

[Descargar para Windows, macOS o Linux](../../releases/latest)

![La bienvenida: la petición en el chat y la hoja que sale dibujada](docs/capturas/bienvenida.png)

## Qué dibuja

El funcional, el multifilar y el unifilar del mismo circuito sin volver a describirlo, el cuadro general de una vivienda, arranques de motor directos, con inversión de giro o en estrella-triángulo, y planos de planta con la escala puesta sola. Sale en PDF, PNG o SVG, o metido en unos apuntes en DOCX o Markdown con el texto alrededor.

| Multifilar con los colores de los cables | Arranque estrella-triángulo |
| --- | --- |
| ![Multifilar de un punto de luz conmutado con L marrón, N azul y PE verde-amarillo](docs/capturas/multifilar-colores.png) | ![Potencia y mando de un arranque estrella-triángulo](docs/capturas/estrella-triangulo.png) |
| Cuadro de una vivienda | Planta de un estudio con baño, a 1:50 |
| ![Unifilar del cuadro general de una vivienda](docs/capturas/cuadro.png) | ![Plano de planta con tomas, puntos de luz y mecanismos](docs/capturas/planta.png) |

## Cómo se trabaja

Escribes en el chat como se lo pedirías a un compañero («hazme el unifilar del cuadro de un piso de 90 m² con cocina eléctrica») y la IA usa Scheme Studio por debajo. Si no queda claro para qué es, si para estudiar, un examen o una memoria, pregunta antes como mucho tres cosas. Antes de guardar un cuadro el programa revisa la sección del cable frente al PIA, los calibres y los diferenciales, y le pasa a la IA lo que no cuadra. Con los planos de planta hace lo mismo con la colocación: un interruptor que queda detrás de la hoja de la puerta, o dos tomas que a esa escala se tapan, vuelven a la IA para que lo corrija antes de dártelo.

## Comentar sobre la hoja

Abres el esquema en la app, pinchas en el cable que está mal y escribes «el retorno, en gris». No hay que copiar ni pegar nada en el chat, porque la IA ve los comentarios en cuanto los guardas, con la posición en milímetros y la página marcada con los números, y cuando vuelve a guardar el archivo la vista se recarga sola. Si le pides algo que no puede hacer, como meter una foto real, te lo deja dicho en ese mismo punto.

![Dos comentarios sobre el multifilar, uno abierto](docs/capturas/comentarios.png)

En Claude Code los comentarios pueden llegar solos a la sesión abierta. Está en vista previa, hace falta entrar con una cuenta de claude.ai o una clave de Console y se arranca con este comando.

```bash
claude --dangerously-load-development-channels server:scheme-studio
```

## La carpeta

Todo se guarda en `Documentos/Scheme Studio` y la app lo enseña como un gestor de archivos, con miniaturas de los PDF y los DOCX, carpetas por tema y un buscador. Si le dices a la IA que lo guarde «en Tema 2», ya queda ordenado.

| Carpetas y esquemas | Dentro de una carpeta |
| --- | --- |
| ![La carpeta de Scheme Studio con tres temas y varios esquemas](docs/capturas/explorador.png) | ![Los esquemas del tema de alumbrado](docs/capturas/carpeta.png) |
| Buscador (Ctrl K) | Clic derecho |
| ![Búsqueda de «conmutado» en todas las carpetas](docs/capturas/buscar.png) | ![Menú del clic derecho](docs/capturas/menu.png) |

Los esquemas se arrastran a otra carpeta o a las migas de pan para moverlos, y los PDF, PNG, SVG, DOCX o MD que sueltes desde fuera se copian a la carpeta abierta. En Mac, donde pone Ctrl es ⌘.

| Tecla | Qué hace |
| --- | --- |
| Doble clic o Intro | Abre la carpeta o el esquema |
| Espacio | Lo ve en grande |
| Retroceso | Sube a la carpeta de arriba |
| F2 | Cambia el nombre |
| Ctrl D | Duplica |
| Supr | Lo manda a la papelera |
| Ctrl Mayús N | Crea una carpeta |
| Flechas | Mueven la selección en la cuadrícula y en lo demás desplazan como la rueda del ratón |

## Tema y modo

Por defecto sale negro sobre blanco, para imprimir o fotocopiar. En el clic derecho, «Tema de los esquemas», tienes el plano azul, el cianotipo, el lápiz y la obra, los cables con su color, el trazo a mano, el grosor, la hoja, el cajetín y el marco, y los modos normal, explicativo, minimalista y blueprint en una rueda que se gira con el ratón.

![Tema y modo, con la hoja de muestra y el inspector](docs/capturas/tema.png)

## Conectar tu IA

La bienvenida busca en tu ordenador Claude Desktop, Claude Code, Cursor, VS Code con GitHub Copilot, Windsurf, Gemini CLI, Codex CLI y LM Studio, y conecta las que tengas con un botón. ChatGPT, Gemini y Copilot en la web no pueden, porque solo admiten conectores por internet y Scheme Studio trabaja en tu ordenador.

![Conectar con una IA](docs/capturas/conexion.png)

## Ejemplos y créditos

Los JSON de los esquemas de esta página y de otros, como el telerruptor, la inversión de giro o la planta de un dormitorio, están en [ejemplos](ejemplos). Los símbolos siguen la IEC 60617 y parten de la colección de [QElectroTech](https://qelectrotech.org) (CC-BY 3.0). El código va con licencia GPL-3.0.
