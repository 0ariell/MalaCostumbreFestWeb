# Storyboard · "Pegadito a la pared" (pantallas LED, MALA COSTUMBRE FEST)

Tema completo: 294,82 s, 108 BPM, compás = 2,222 s, drop (beat 0) en 13,679 s. Lista exacta y datos por escena:
`timeline/escenas.json` (la genera `scripts/pegadito/escenas.py` desde `audio.json`; los cortes caen en compases reales).
Código: `src/pegadito/Pegadito.tsx` (una sola composición, cada escena es un `<Sequence>` en su tiempo real).

## Idea rectora
**La luz revela y la letra se estampa.** Todo vive en la oscuridad (en LED, negro = pixel apagado) y solo se ve donde
pega la luz. La letra no se "muestra": viaja desde la cámara y **pega contra una pared** en la sílaba exacta en que se
canta (`frases.json`), pierde la extrusión al pegar (queda "pegadita"), agrieta la pared y prende la luz donde pegó.
El audio decide: kicks reales mueven la luz y la cámara; snares, los cortes; los graves, la distorsión. Nada de
espectro ni de "todo crece igual".

## Sistema visual
- Paleta (`src/pegadito/paleta.ts`): negro `#000`, cromo/lavanda `#d6ccff`, violeta `#8b5cf6`, violeta hondo `#3b1f7a`, blanco.
- Tipografía: Archivo variable de la marca (`archivo-es.woff2`), en cortes muy distintos: **flyer** (62 % / 800, la voz de
  flyer), **ancha** (125 % / 900), contorno (variante "negro"), cromo pintado con degradados, extrusión falsa de hasta
  16 capas, reflejo que barre, aberración cromática solo en el impacto. Pendientes: itálica falsa (skew), distressed (máscara de revoque).
- Materiales: revoque/bloques generado (`scripts/pegadito/texturas.py`), logo real recortado y partido en fragmentos
  (`public/brand/logo-fragmentos.json`), grano, viñeta, sacudón, desenfoque direccional (SVG), distorsión por graves (SVG).
- Técnica: todo 2.5D con CSS 3D (perspective / rotate / translateZ). Sin Three.js (los prototipos de `three/` quedan descartados).
- Fotosensibilidad: un solo destello grande (el drop). Los impactos que prenden la pared son pocos (las palabras
  principales); los rápidos (SI TE CAÉS YO TE SUBO) solo iluminan la letra, no la pantalla.

## Arco de intensidad
```
5 |                ███    ███          ███            ███     ███
4 |        ████        ███   ██████████   ████████        ████
3 |    ██   ██                                                  ███
2 |  ██                              ████          ████            ██
1 |█   █
  0s  11 14   38  51 69 80        129 149 162   196 218 231 236 247   295
     intro drop  E1    E1b  verso 2    P1  E2  verso 3  P2  E3 break E4 outro
```

## Escenas (estado: ✅ hecha en la fase 1 · ⏳ pendiente)
| Id | Tiempo | Sección | Int. | Qué pasa | Técnica |
|---|---|---|---|---|---|
| E01 ✅ | 0,00–4,98 | intro | 1 | Oscuridad, línea de luz, ¿QUÉ? en cromo, fragmentos del logo a la deriva | 2.5D |
| E02 ✅ | 4,98–8,60 | intro | 2 | MALAS / COSTUMBRES atraviesan la cámara; NO SE PIERDEN se clava sílaba a sílaba | 2.5D |
| E03 ✅ | 8,60–11,47 | intro | 3 | El logo se arma (momento protagonista), SE RESPETAN, reflejo en el cromo | 2.5D + clip-path |
| E04 ✅ | 11,47–13,68 | tensión | 1→5 | Zoom extremo a la estrella; el "¡ey!" (12,61) agrieta el logo; rendija de luz (13,17); estalla en 13,679 | 2.5D |
| E05 ✅ | 13,68–22,57 | gancho | 4 | Logo estalla hacia la cámara, MCF en neón, SÚPER / OSCURO pegan contra la pared | 2.5D + SVG |
| E06 ⏳ | 22,57–31,46 | presentación | 3 | Marquesina tipográfica en el piso en perspectiva; LA PARED de costado | 2.5D |
| E07 ⏳ | 31,46–38,12 | pre-estribillo | 3 | NO SE VE existe solo donde la barre una linterna | 2.5D + máscara |
| E08 ✅ | 38,12–51,46 | estribillo 1 | 5 | 5 planos: pared rasante, apagón, látigo, palabras que suben, de frente con grietas, cámara pegada a la pared | 2.5D + SVG |
| E09 ⏳ | 51,46–69,23 | verso 1 (Tego) | 4 | Grilla tipográfica brutalista que se reacomoda en cada snare; láseres en los kicks | 2.5D + canvas |
| E10 ✅ | 69,23–80,35 | estribillo 1b | 5 | Variante de E08 (sus tiempos) | 2.5D + SVG |
| E11 ⏳ | 80,35–98,12 | verso 2 (Plan B) | 4 | Jaula de láseres y humo; fragmentos del logo orbitan | 2.5D + canvas |
| E12 ⏳ | 98,12–113,68 | verso 2 | 4 | Pasillo con MALA COSTUMBRE en marquesinas a contramano | 2.5D |
| E13 ⏳ | 113,68–129,23 | verso 2 | 4 | BELLAQUEO itálica ancha deformada por los graves reales | 2.5D + feDisplacementMap |
| E14 ⏳ | 129,23–149,23 | puente 1 | 2 | Baja: casi negro, una línea que respira; NO SE VE aparece y se va | 2.5D |
| E15 ✅ | 149,23–162,57 | estribillo 2 | 5 | Variante de E08 | 2.5D + SVG |
| E16 ⏳ | 162,57–180,35 | verso 3 | 4 | ESCONDIDO detrás de listones en parallax | 2.5D |
| E17 ⏳ | 180,35–195,90 | verso 3 | 4 | Logo cromo que se rompe en bandas (glitch solo en snares fuertes) | 2.5D + glitch |
| E18 ⏳ | 195,90–218,12 | puente 2 | 2 | Logo reflejado en piso mojado; NO SE VE grande y apagado | 2.5D |
| E19 ✅ | 218,12–231,46 | estribillo 3 | 5 | Variante de E08 | 2.5D + SVG |
| E20 ⏳ | 231,46–235,90 | break "así" | 3 | ASÍ repetido en congelados y rampa de velocidad (máx. 3 destellos/s) | 2.5D |
| E21 ✅ | 235,90–247,01 | estribillo 4 | 5 | Estribillo final, el más fuerte | 2.5D + SVG |
| E22 ⏳ | 247,01–260,35 | outro | 3 | Las paredes se pliegan; MALA COSTUMBRE FEST con la voz de flyer | 2.5D |
| E23 ⏳ | 260,35–294,82 | outro | 2 | Cierre instrumental (el "a la pared" dudoso no se usa): logo que respira y fundido a negro | 2.5D |

Palabras en pantalla: solo las de `frases.json` con confianza alta/media (más la marca). Todo lo demás queda "pendiente"
hasta confirmarlo a oído. La letra completa no va al repo.

## Pruebas de estilo de la fase 1 (cuadros revisados)
- (a) Logo de la intro: E01–E03 (fragmentos → logo armado con halo y reflejo).
- (b) Transición y beat: E04→E05 (cuadros 700–830 a 60 fps): zoom a la estrella, grieta en el "¡ey!", rendija, estallido.
- (c) PEGADITO A LA PARED: E08 (los 5 planos).
- Retoques del 25/11 tras mirar cuadros: los fragmentos del logo se ven como constelación (antes casi negros en LED);
  PIERDEN atraviesa la cámara antes de que aparezca SE RESPETAN (se pisaban); "LA" y "PARED" pegan cada una en su
  sílaba; estribillo más luminoso; el plano E abre el ángulo para que "A LA PARED" se lea.
- Sincronía verificada en el preview 0–20 s: la imagen estalla en el cuadro 821 (13,683 s) y el golpe del audio
  aparece entre 13,69 y 13,70 s (dentro de un cuadro, contando el retardo propio del AAC).
- Revisar cuadros: `bash scripts/pegadito/cuadros.sh out/pegadito/x "13.6667 13.6833" 960 540 60`.
