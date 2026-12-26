# Visuales de Mala Costumbre: entregas y cómo seguir

Proyecto de video con Remotion (React) en `visuales/`.

**Qué hay en el repositorio y qué no:** el **audio NO está en el repo**: el dueño lo tiene (lo mandó él) y hay que copiarlo a mano a `visuales/public/audio/malas-costumbres.mp3` (294,82 s, 44,1 kHz). Tampoco están los videos ya hechos ni el preview de 20 s: pesan mucho y la conexión de subida no alcanzaba. El dueño los recibió por el chat; se regeneran con los comandos de abajo. Sí está `timeline/letra.json` (palabras alineadas con el audio).

## Videos terminados (pantallas del boliche y redes), fuera del repo
| Archivo | Medida | Para qué |
|---|---|---|
| `marca-cuadrada.mp4` | 2160×2160, 20 s, loop | Pantalla cuadrada gigante |
| `marca-marquesina.mp4` | 3840×512, 40 s, loop (2 fases de 20 s, 3 logos) | Marquesinas de 1 m × 7–8 m |
| `fecha-27-11-historia.mp4` | 1080×1920 | Historia de Instagram, Mala Costumbre X Vinicius 27/11 |
| `fecha-27-11-posteo.mp4` | 1080×1350 | Posteo de Instagram, ídem |
| `*-celular.mp4` | reducidos | Solo para mirar en el celular |

Se vuelven a generar con `npm run render:cuadrada`, `render:marquesina`, `render:historia`, `render:posteo` (desde `visuales/`). Textos y datos: `src/Root.tsx`. Coreografía: `src/lib/ritmo.ts`. Colores: `src/lib/marca.ts`.

## En curso: video LED del tema "Pegaito a la pared" (Tego Calderón con Plan B), 4:55
- **Audio:** `visuales/public/audio/malas-costumbres.mp3` (intro hablada + tema completo en un solo archivo, 294,82 s). Es un tema comercial: mantener el repositorio PRIVADO.
- **Tiempos reales medidos:** `visuales/timeline/AUDIO.md` y `audio.json` (108,00 BPM; intro 0–11,47 s; casi silencio hasta 13,68 s; **el beat entra a los 13,679 s = cuadro 821 a 60 fps**; 16 secciones). Palabras alineadas con el audio: `letra.json` y `frases.json`.
- **Storyboard:** `visuales/timeline/STORYBOARD.md` y `escenas.json`: 23 escenas, **10 hechas** (E01–E05, E08, E10, E15, E19, E21; varias son variantes de E08) y **13 pendientes** (E06, E07, E09, E11–E14, E16–E18, E20, E22, E23).
- **Código:** `visuales/src/pegadito/` (`Pegadito.tsx`, `config.ts`, `paleta.ts`, `lib/audio.ts`, `capas2d/`, `escenas/Apertura.tsx` y `ParedEstribillo.tsx`). `three/` y `bench/` son pruebas 3D descartadas: no usar.
- **Preview:** hay uno de 0–20 s con audio (no está en el repo); se regenera con `scripts/pegadito/` (ver `render-tramos.sh`).
- **Render:** `scripts/pegadito/render-tramos.sh` (por tramos y con reanudación, porque el entorno a veces se reinicia) y `scripts/pegadito/medir.sh`. Medido: **0,34 s por cuadro a 1920×1080, 60 fps** (17.689 cuadros ≈ 1 h 40 min a 2 h 30 min).

## Decisiones del dueño (no cambiarlas sin preguntar)
- **Todo 2D / 2.5D, sin 3D real** (perspectiva CSS, extrusión falsa con capas, cromado con degradados, parallax, texturas, partículas, glitch con criterio). 3D real solo como excepción de pocos segundos.
- **Paleta = el violeta de la web:** negro `#000`, cromo/lavanda `#d6ccff`, violeta `#8b5cf6`, blanco. Logo de la web sin recolorear. (No es rosa.)
- Estética: underground argentino, reggaetón, Y2K, brutalismo tipográfico, caos visual controlado. Nada de lyric video básico, plantillas, espectros ni interfaces.
- Pantalla LED: alto contraste, negros profundos, elementos enormes. Fotosensibilidad: sin flashes de área grande más de 3 por segundo.
- Resolución y fps en `src/pegadito/config.ts` (provisorio 1920×1080 a 60 fps).
- Entregar al final: MP4 con audio, versión sin audio para el VJ, proyecto con código y el comando exacto de render.
- Sincronizar con los golpes y las palabras REALES (`audio.json`, `letra.json`). Nada de tiempos inventados. El tramo ≈4:21–4:51 tiene un "a la pared" de baja confianza: tratarlo como instrumental.

## Historia animada "Me voy a dormir" (redes, 24/12/2026)
- Vertical 1080×1920, 31,2 s, 30 fps, con música y efectos propios (sin derechos de terceros). Primer corte, a la espera de cambios del dueño.
- Código: `src/historia/` (`tiempos.ts` las escenas, `Persona.tsx` los personajes, `Historia.tsx` la historia). Composición: `HistoriaDormir`.
- Rehacerla, desde `visuales/`: `python3 scripts/historia/musica.py` (hace el audio, necesita numpy) y después
  `npx remotion render HistoriaDormir out/historia-dormir.mp4 --crf=18` (cerca de 1 minuto).
- Fecha, lugar, bus y web se cambian en `src/Root.tsx`, sin tocar la animación.

## Historia 3D "Voy un rato y me vuelvo" (redes, 24/12/2026)
- Vertical 1080×1920, 18,6 s. El dueño pidió 3D para estas historias (la regla de "sin 3D" sigue para "Pegadito").
- Personajes, lugar y movimiento: `scripts/historia3d/rato.py` (Blender, paquete `bpy` 5.3 con Python 3.13, en un entorno aparte).
  Se dibuja a 720×1280 y 15 imágenes por segundo: unos 14 s por imagen, 50 min en total. Un solo proceso a la vez rinde más.
- Voces: `scripts/historia3d/voces.py` (Kokoro-82M, Apache 2.0). La voz argentina de Piper se descartó: sale de datos con licencia dudosa para publicidad.
- Sonido: `scripts/historia3d/musica.py` (usa `scripts/historia/sintesis.py`). Textos y cierre: `src/historia3d/Rato.tsx`, composición `HistoriaRato`.
- Orden para rehacerla: `rato.py` por escena (A a E) hacia `public/rato3d/` → `voces.py` → `musica.py` → `npx remotion render HistoriaRato`.

## Historia 3D "No te des vuelta" (redes, 26/12/2026)
- Vertical 1080×1920, 70 s, 24 imágenes reales por segundo, con diálogo, música y efectos propios. 16 tomas y cierre.
- Código en `scripts/vuelta/`: `guion.py` (orden, duración y voces de cada toma: de acá leen todos), `persona.py` (cuerpos, piel,
  pelo, ropa, gestos), `elenco.py` (Cami, Nico, Mónica, Roberto), `tomas.py` (lugares, luces, cámara, calidad), `escenas.py`
  (qué hace cada uno), `voces.py` (diálogo, coro y movimiento de boca), `musica.py` (tema propio a 96 por minuto, efectos y mezcla).
  La edición, los subtítulos y las horas: `src/vuelta/Vuelta.tsx`, composición `HistoriaVuelta`.
- Hace falta, en un entorno aparte con Python 3.13: `bpy` 5.3, numpy, scipy, pillow, onnxruntime, phonemizer-fork, espeakng-loader.
  Cuerpos: datos de MakeHuman con licencia CC0 que trae el paquete `anny` de PyPI (variable `ANNY`). Voces: Kokoro-82M, Apache 2.0.
- Orden: `voces.py <modelo> <voces>` → `guion.py <voces>/voces.json src/vuelta/tiempos.json` → `VOCES=… tomas.py <toma> 540 960 5 <carpeta>`
  por cada toma (retoma lo que falta; unos 7 s por imagen, 3 horas en total) → agrandar a 1080×1920 en `public/vuelta/` con
  `agrandar.py` → `musica.py <voces> public/audio/vuelta.wav` → `npx remotion render HistoriaVuelta`.
- `public/vuelta/foto.jpg` es un retrato de Cami con los ojos cerrados (la foto del celular). Imágenes, voces y video: carpeta `video-gancho` del proyecto.
- La historia supone que la quinta tiene pileta. Los personajes son inventados y adultos.
