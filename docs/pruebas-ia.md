# Pruebas con IA: fricciones y pendientes

Banco de pruebas del 6-12-2026: Codex (gpt-6.2-sol, esfuerzo medio) usa el conector con carpetas temporales, la app oculta recibe comentarios y Codex los corrige. Aquí va lo que falla o molesta y lo que queda para más adelante.

## Arreglado en la sesión

- Codex pedía aprobación en cada «dibujar_esquema» (en `codex exec` fallaba: «requires approval, but approval policy is never»). Las herramientas que escriben llevan ahora `destructiveHint: false, idempotentHint: true, openWorldHint: false`: Codex ya no pregunta.
- Una nota sin «ref» ni «punto» (la IA quiere una nota general) daba «Nota para «undefined»». Ahora el error dice qué pasa y dónde va lo general.
- Los comentarios de un archivo le llegaban a cualquier conversación que usara el conector: la del cuadro leyó los del conmutado (quedaron «leídos») y no hizo nada. El aviso ahora dice: si es trabajo de esta conversación, corrígelo; si no, termina y pregunta al usuario, sin leerlos.
- Codex guardaba en su carpeta de trabajo («carpeta»: su cwd), donde la app no lo ve ni se puede comentar. El parámetro «carpeta» dice ahora que se deje vacío.
- Para dibujar «la lámpara encendida» Codex se puso a leer el servidor instalado en /opt y a buscar por la carpeta personal, y acabó rehaciendo el funcional en «libre» con un conmutador en espejo y «CERRADO» / «ENCENDIDA» como valores. La guía tiene ahora «Qué hace y qué no»: contactos siempre en reposo, una sola protección en cabeza, nada de aparatos como texto en «datos», no buscar el código.
- Sin pedírselo, Codex dibujaba el funcional sin protección ni datos de línea. La guía pide la alimentación completa.
- Cuadro: los nombres largos de los circuitos («Tomas generales y frigorífico») se pisaban. Ahora se parten en líneas.
- Planta: los interruptores sacaban la palanca fuera de la habitación. Ahora entran, con el círculo pegado a la cara interior de la pared. La guía explica cómo colocar en planta (x, y sobre la pared y giro 0/90/180/270).
- La guía decía que tensión y sección «salen en el cuadro de datos», pero el motor no las pintaba: Codex las repetía a mano en «datos». Ahora, sin «datos», el cuadro sale solo de la alimentación (tensión, sección, protección).
- Con «nombre», el servidor pisaba cualquier archivo con ese nombre: una conversación nueva podía borrar el esquema de otro día. Ahora solo pisa lo que esta sesión del servidor ha guardado o cuyos comentarios ha leído (las correcciones); lo demás va con (2), (3)…
- Pedido «con la luz encendida», Codex rehacía el circuito en «libre» con símbolos girados (sin protección y con tramos sueltos). Con la regla nueva dibuja el funcional en reposo y explica cómo se enciende.
- Las opciones de un test en líneas seguidas se juntaban en un párrafo y con guion salían viñeta y letra. La guía pide un párrafo por opción.
- Notas en la caja de registro de la planta («ref»: "caja").
- Con notas, el dibujo se centraba en la franja a la derecha del cuadro de datos y quedaba media hoja vacía a la izquierda. A igual escala gana ahora la franja de ancho completo.
- Cuadro con un solo diferencial y un circuito: la barra quedaba de longitud cero y el motor caía con «Cannot read properties of undefined (reading '0')». Codex repitió la llamada cuatro veces (el mensaje decía «revisa el formato») y acabó en «libre». Arreglado, y un fallo interno ya no se presenta como error de formato: dice que no repita la llamada y que simplifique o avise.
- Planta: un mecanismo o una toma a menos de 35 cm de una pared se pega a ella y toma su giro; los conmutadores y cruzamientos entran algo más (su borne está en el centro).
- Planta: Codex mandó «lineas: []» y el plano salió sin canalizaciones. Ahora cuenta como si no hubiera «lineas».
- Un «aviso» largo en una sola línea se salía del marco. Ahora se parte a unos 130 mm.
- «cm» salía en mayúsculas («30 CM») en rótulos y avisos.
- Valores que no existen («colores»: "uno", «modo»: "normal") se ignoraban sin decir nada; ahora la respuesta los lista.
- Planta: la escala sale sola, la mayor normalizada que cabe (1:20, 1:25, 1:50… hasta 1:200), con los símbolos al mismo tamaño en el papel, y va al cajetín («S/E» solo si la hoja tuvo que reducir el dibujo). Antes era 1:50 fija y la cocina ocupaba un cuarto de la hoja.
- Planta: «abre: fuera» en la pared de abajo o de la derecha dibujaba la hoja hacia dentro. Ahora dentro y fuera son respecto a la estancia.
- Planta, la «puerta» principal: la respuesta de dibujar_esquema trae una revisión del plano. Lo que el motor ajustó solo (pegar a la pared, giro, escala, «lineas» vacías) para que la IA no lo pelee, y lo que tiene que corregir: aparato en medio de la estancia o fuera de ella, dos aparatos encima, mecanismo en el hueco de la puerta o tras la hoja abierta, puerta que no está sobre una pared, caja fuera, luces sin mando. En el dormitorio Codex recibió «S1 está en el hueco de la puerta», lo movió y la siguiente revisión salió limpia.
- Toma de TV en el catálogo («toma de tv», «antena», «coaxial»): se dibuja en la pared y no lleva línea desde la caja eléctrica. Codex probaba «tv» y «antena» y acababa con una toma de corriente.
- Comentarios que no se pueden hacer («ponle una foto real»): al guardar quedaban «hechos» con un check, y Codex intentó bajar una foto con curl y usar el control del ordenador. Ahora resolver_comentarios lleva «motivo», la app pone «!» en ese punto con el motivo, y la guía dice que no mete fotos ni descarga nada. Repetido: lo marcó con motivo a la primera.
- Multifilar de luz conmutada con una toma «en la misma caja»: Codex no sabía que son dos ramas del mismo circuito, retocó el SVG del motor con Python y entregó un archivo suyo fuera de la carpeta. La guía enseña las ramas y prohíbe retocar o rehacer lo que guarda Scheme Studio. Repetido: entregó desde Scheme Studio.
- «libre»: cajas con «w»/«h» en vez de «ancho»/«alto» rompían el PDF («unsupported number: NaN»). Se aceptan, y sin medidas hay un error claro.
- PDF de varias hojas con una «ajustada» o sin marco: salía una hoja de 528 × 207 mm entre hojas A4. Ahora todas van en el mismo papel y la respuesta lo dice.
- Planta: las líneas se curvaban hacia fuera y salían del plano por encima de la pared. Ahora se curvan hacia el centro de la estancia por la que pasan.
- Planta: los rótulos iban siempre a la derecha y en la pared de arriba se pisaban entre ellos y con la pared. Ahora van según la pared: hacia dentro arriba y a la izquierda (fuera están las cotas), hacia fuera abajo y a la derecha si la pared es exterior.
- Planta: «se pisan» saltaba a 0,25 m sea cual sea la escala; a 1:50 un símbolo mide medio metro. Ahora la distancia mínima sale de la escala (0,4 m a 1:50).
- Planta: un estudio con el baño dentro salía con la estancia «TOTAL 24 m²» (contaba el baño), y la estancia de una puerta o de un punto se buscaba sin mirar si estaba dentro de otra. Ahora el área descuenta lo de dentro, se elige la estancia más pequeña, y la revisión avisa si dos estancias se pisan sin que una quepa en la otra. Última ronda (estudio con baño): Codex recibió «X1 y X2 se tapan a 1:50» y «S3 tras las bisagras», lo arregló y la revisión salió limpia en la tercera llamada.
- Con «reticula: no» desaparecían el cuadro de datos y el cajetín (y con él la escala), aunque su sitio quedaba reservado. Salió al preparar las capturas: Codex lo pone a menudo en las plantas. Ahora van siempre con el marco completo. Y la escala nunca pasaba a «S/E» al reducirse el dibujo, porque se comparaba «Escala» con el rótulo ya en mayúsculas.
- Planta (rondas de diciembre: piso de 90 m², casa en L, adosado y dormitorio con conmutada): una sola línea a mano (el pulsador al timbre) dejaba el plano sin canalizaciones, porque «lineas» lo sustituía todo. Ahora lo que no sale en «lineas» se une de serie. Los rótulos de tomas en un muro exterior caían encima del muro, dos interruptores junto a la puerta iban a la misma luz y dejaban la otra sin mando, la caja del recibidor caía dentro del barrido de la puerta de entrada, y el rótulo de la toma pisaba su semicírculo (la caja del símbolo no contaba los arcos). Arreglado. La revisión cuenta además los mínimos de la Tabla 2 de la ITC-BT-25 en viviendas: en el adosado Codex los cumplió sin aviso. En las cuatro rondas la última llamada salió sin nada «por corregir».

## Fricciones abiertas

- Planta: en un recibidor de 2 m² con cuadro, timbre, pulsador, luz y toma los símbolos se pisan a 1:50. Es la distribución, pero la revisión podría avisar de «demasiado para esta estancia».
- Planta: en un salón grande con tres circuitos de tomas, la primera toma de cada circuito va a la caja con una curva que cruza la estancia.
- Planta: con «aviso» el dibujo no queda centrado en vertical.
- Planta: las líneas salen del borde de la toma que toca la pared, así que dos tomas seguidas en la misma pared hacen una «X» sobre los símbolos.
- Codex sigue mandando «colores: "uno"» aunque la respuesta le dice que no existe.
- Codex itera mucho (6 llamadas en la planta) y rasteriza el PDF por su cuenta con pdftoppm para mirarlo: la vista previa del PDF no le basta o no la ve.
- Codex curiosea fuera de su carpeta (~/.codex, ~/git, /opt) cuando algo no le sale. La regla nueva de la guía debería frenarlo; vigilar.
- La marca de zonas de abajo desaparece donde va el «aviso» (es a propósito, para no pisarlo, pero la regla queda coja).
- Un esquema de otra sesión que el usuario quiere cambiar sin comentarios («cámbiale el título al de ayer») sale ahora como copia (2). Si molesta: parámetro «reemplazar».
- Codex escribe vistas previas de prueba fuera («carpeta»: "/tmp"). Una opción «solo_vista» que no guarde ayudaría a iterar sin ensuciar.
- «aviso»: la 2.ª línea sale subrayada. Las IA lo usan para dos frases normales (escalera) y la segunda queda subrayada sin querer.
- Codex abre su propia habilidad de PDF y rasteriza a /tmp antes de entregar, aunque la vista previa ya va en la respuesta.
- Planta: el mecanismo junto a la puerta todavía pisa el barrido de la hoja, y los símbolos de conmutador y cruzamiento tienen palancas a los dos lados, así que una cruza la pared.
- Codex deja pruebas sueltas en la carpeta del usuario («Multifilar C1 y C2 en color.pdf», copias (2)). Lo de «solo_vista» lo arreglaría.
- El cajetín lleva el autor y el centro de los ajustes: cuidado al hacer capturas públicas.
- En «libre», Codex dibuja conductores que no acaban en nada (el N y el PE de la lámpara salen al borde).

## Para más adelante

- Funcional con varias protecciones en cabeza (IGA → ID → PIA), que es lo que pide un profe con «pon más protecciones de ejemplo». Hoy la salida buena es el cuadro como 2.ª hoja (ya funciona con un solo diferencial); Codex lo resolvió en «libre», que se ve bien pero pierde el enrutado automático.
- Poder dibujar un contacto en posición de trabajo (para explicar estados) con una marca clara de que no es el reposo.
