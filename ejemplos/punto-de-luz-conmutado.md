# Punto de luz conmutado

Un punto de luz conmutado enciende y apaga una misma lámpara desde **dos sitios distintos**, por ejemplo desde las dos puertas de un pasillo. Se usan dos conmutadores unidos por dos conductores llamados **puentes**.

## Esquema funcional

La fase entra por el común del primer conmutador, pasa por uno de los dos puentes y sale por el común del segundo hacia la lámpara. El neutro va directo a la lámpara.

```cajetin
{
 "tipo": "funcional",
 "subtitulo": "Punto de luz conmutado",
 "lugar": "Circuito C1 · Alumbrado",
 "datos": [
  {
   "k": "Tensión",
   "v": "230 V ~ 50 Hz"
  },
  {
   "k": "Sección",
   "v": "1,5 mm²"
  },
  {
   "k": "Protección",
   "v": "PIA 10 A"
  }
 ],
 "circuito": {
  "alimentacion": {
   "proteccion": "PIA 10 A",
   "seccion": "1,5 mm²"
  },
  "ramas": [
   [
    "S1 conmutador",
    "S2 conmutador",
    "E1 lámpara 60 W"
   ]
  ]
 },
 "pie": "Esquema funcional del punto de luz conmutado"
}
```

## Esquema unifilar

En el unifilar cada trazo es una canalización y las rayitas indican cuántos conductores van dentro.

```cajetin
{
 "tipo": "unifilar",
 "subtitulo": "Punto de luz conmutado",
 "lugar": "Circuito C1 · Alumbrado",
 "datos": [
  {
   "k": "Tensión",
   "v": "230 V ~ 50 Hz"
  },
  {
   "k": "Sección",
   "v": "1,5 mm²"
  },
  {
   "k": "Protección",
   "v": "PIA 10 A"
  }
 ],
 "circuito": {
  "alimentacion": {
   "proteccion": "PIA 10 A",
   "seccion": "1,5 mm²"
  },
  "ramas": [
   [
    "S1 conmutador",
    "S2 conmutador",
    "E1 lámpara 60 W"
   ]
  ]
 },
 "pie": "Esquema unifilar del mismo circuito"
}
```

## Material

- 2 conmutadores
- 1 portalámparas con lámpara de 60 W
- Conductor de 1,5 mm² (fase, neutro, protección y dos puentes)
