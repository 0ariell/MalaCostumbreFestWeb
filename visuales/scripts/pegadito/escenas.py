#!/usr/bin/env python3
"""Genera timeline/escenas.json (la lista de escenas de "Pegadito a la pared") a partir de audio.json.
Los cortes caen en compases reales (beat0 = drop, compás = 2,222 s) o en tiempos medidos (intro). Uso: python3 scripts/pegadito/escenas.py"""
import json, os
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
A = json.load(open(os.path.join(R, 'timeline', 'audio.json')))
B0, C = A['grilla']['beat0_s'], A['compas_s']
FIN = A['duracion']['s']
comp = lambda n: round(B0 + n * C, 3)
# id, inicio, fin, sección, intensidad, técnica, palabras (solo seguras de frases.json; lo demás "pendiente"), estado, intención, cámara, tipografía, materiales/luz
E = [
 ('E01', 0, 4.98, 'intro', 1, '2.5D CSS', ['¿QUÉ?'], 'hecha',
  'Oscuridad absoluta. Una línea de luz y fragmentos del logo a la deriva, apenas tocados por la luz.', 'Quieta, avanza muy lento en Z.',
  'Archivo ancha 900, extrusión corta, cromo.', 'Negro total, una sola línea cromo/violeta, grano.'),
 ('E02', 4.98, 8.60, 'intro', 2, '2.5D CSS', ['MALAS COSTUMBRES', 'NO SE PIERDEN'], 'hecha',
  'Las palabras atraviesan la cámara (perspectiva + desenfoque al pasar). NO / SE / PIERDEN se clavan en su sílaba.', 'Paneo lateral lento.',
  'Flyer angosta 800 (voz de flyer) vs ancha 900; extrusión de 14 capas.', 'Cromo violáceo pintado con degradados, reflejo que barre, aberración en PIERDEN.'),
 ('E03', 8.60, 11.47, 'intro', 3, '2.5D CSS (clip-path)', ['SE RESPETAN', 'logo'], 'hecha',
  'Momento protagonista del logo: los fragmentos se arman, halo y un reflejo cruza el cromo.', 'Fija, centrada.',
  'SE RESPETAN blanco ancho, firme.', 'Logo real recortado (sin recolorear), halo pre-desenfocado.'),
 ('E04', 11.47, 13.679, 'tension', 1, '2.5D CSS', ['¡EY! (sin texto)'], 'hecha',
  'Tensión: la cámara se mete en la estrella del logo, el "¡ey!" (12,61) lo agrieta, todo se comprime a una rendija de luz (13,17) y estalla en el beat exacto (13,679).',
  'Acercamiento extremo (x5,5) con aplastamiento vertical.', 'Sin texto.', 'Apagón progresivo, ranura negra, un solo destello en el drop.'),
 ('E05', 13.679, comp(4), 'gancho_oscuro', 4, '2.5D CSS + SVG', ['MCF', 'SÚPER OSCURO'], 'hecha',
  'El logo estalla hacia la cámara; MCF en neón sobre la pared; SÚPER y OSCURO llegan desde la cámara y pegan contra la pared (OSCURO más ancho que la pantalla).',
  'Sacudón en cada kick, acercamiento lento hasta el corte.', 'Ancha 900, OSCURO comprimido contra los bordes.', 'Pared de revoque con foco violeta que crece con los kicks, distorsión por graves.'),
 ('E06', comp(4), comp(8), 'presentacion', 3, '2.5D CSS', ['LA PARED (25,38)', 'resto pendiente'], 'pendiente',
  'Presentación: una marquesina tipográfica en el piso en perspectiva (cinta que corre hacia el fondo) y el primer LA PARED estampado de costado.',
  'Cámara baja, casi a ras del piso, avanza.', 'Industrial condensada en cinta repetida.', 'Piso negro brillante con reflejo pintado, zócalo de luz.'),
 ('E07', comp(8), comp(11), 'pre_estribillo_1', 3, '2.5D CSS + máscara', ['NO SE VE (33,90 / 35,62)'], 'pendiente',
  'NO SE VE: la palabra existe solo donde la barre una linterna (máscara radial); el resto es negro.', 'Fija; la luz es la que se mueve.',
  'Distressed (máscara de revoque sobre la letra).', 'Una linterna violeta, negro total alrededor.'),
 ('E08', comp(11), comp(17), 'estribillo_1', 5, '2.5D CSS + SVG', ['LA PARED', 'EN LO OSCURO', 'SI TE CAÉS YO TE SUBO', 'PEGADITO A LA PARED'], 'hecha',
  'Motivo central: cada palabra se estampa contra la pared en su sílaba. Pared rasante derecha → apagón → látigo a la izquierda → palabras que suben → de frente con grietas → cámara pegada a la pared con la frase repetida.',
  '5 planos con corte en la palabra; paneo látigo con desenfoque direccional.', 'Flyer y ancha, cromo/violeta/blanco/contorno.', 'Revoque, foco donde pega la palabra, sombra de contacto, grietas.'),
 ('E09', comp(17), comp(25), 'verso_1', 4, '2.5D CSS + canvas (partículas)', ['LA PARED (55,70)', 'EN LO OSCURO (56,88)', 'resto pendiente'], 'pendiente',
  'Verso de Tego: brutalismo editorial. Grilla tipográfica gigante que se reacomoda en cada snare; láseres finos cortan la pantalla en los kicks.',
  'Dolly lateral constante, cortes en compás.', 'Condensada apilada + itálica falsa (skew).', 'Láseres violeta, humo, grano.'),
 ('E10', comp(25), comp(30), 'estribillo_1b', 5, '2.5D CSS + SVG', ['LA PARED', 'EN LO OSCURO', 'SI TE CAÉS YO TE SUBO', 'PEGADITO A LA PARED'], 'hecha (variante de E08, sin 2.ª vez de PEGADITO)',
  'Variante del estribillo con los tiempos de esta vuelta.', 'Igual a E08.', 'Igual a E08.', 'Igual a E08.'),
 ('E11', comp(30), comp(38), 'verso_2', 4, '2.5D CSS + canvas', ['pendiente'], 'pendiente',
  'Verso de Plan B (1/3): jaula de láseres y humo; fragmentos del logo orbitan en cromo.', 'Órbita lenta alrededor del centro.', 'Extended 125 % en contorno.', 'Humo (texturas humo-a/b), láseres, cromo.'),
 ('E12', comp(38), comp(45), 'verso_2', 4, '2.5D CSS', ['MALA COSTUMBRE (marca)'], 'pendiente',
  'Verso de Plan B (2/3): pasillo de paredes con MALA COSTUMBRE repetido en marquesinas que corren a contramano.', 'Travelling hacia adelante por el pasillo.', 'Voz de flyer repetida.', 'Revoque y zócalos de luz.'),
 ('E13', comp(45), comp(52), 'verso_2', 4, '2.5D CSS + SVG feDisplacementMap', ['BELLAQUEO (114,68)'], 'pendiente',
  'Verso de Plan B (3/3): BELLAQUEO itálica ancha deformada por los graves (desplazamiento SVG), solo en los golpes reales.', 'Movimiento de cámara en mano (sacudón suave).', 'Itálica ancha 900.', 'Cromo, aberración cromática.'),
 ('E14', comp(52), comp(61), 'puente_1', 2, '2.5D CSS', ['NO SE VE (127,92 / 138,84)'], 'pendiente',
  'Baja: casi negro, una sola línea de luz que respira con el bajo; NO SE VE aparece y se va. Pausa para el público.', 'Quieta.', 'Ancha fina en contorno.', 'Mínima luz.'),
 ('E15', comp(61), comp(67), 'estribillo_2', 5, '2.5D CSS + SVG', ['LA PARED', 'EN LO OSCURO', 'SI TE CAÉS YO TE SUBO', 'PEGADITO A LA PARED'], 'hecha (variante de E08)',
  'Estribillo 2.', 'Igual a E08.', 'Igual a E08.', 'Igual a E08.'),
 ('E16', comp(67), comp(75), 'verso_3', 4, '2.5D CSS', ['ESCONDIDO (163,34)', 'resto pendiente'], 'pendiente',
  'ESCONDIDO: la palabra detrás de persianas/listones en parallax; se ve entre las rendijas.', 'Paneo lateral con parallax de 3 planos.', 'Condensada 800.', 'Listones negros, contraluz violeta.'),
 ('E17', comp(75), comp(82), 'verso_3', 4, '2.5D CSS + glitch', ['logo'], 'pendiente',
  'El logo vuelve en cromo y se rompe en bandas (glitch con criterio, solo en snares fuertes).', 'Zoom de golpe en cada compás.', 'Sin texto o MCF.', 'Cromo, aberración, bandas desplazadas.'),
 ('E18', comp(82), comp(92), 'puente_2', 2, '2.5D CSS', ['NO SE VE (196,02 / 202,86)'], 'pendiente',
  'Segunda baja: el logo reflejado en un piso mojado, ondas suaves; NO SE VE grande pero apagado.', 'Picado lento.', 'Ancha en contorno.', 'Reflejo pintado y máscara.'),
 ('E19', comp(92), comp(98), 'estribillo_3', 5, '2.5D CSS + SVG', ['LA PARED', 'EN LO OSCURO', 'SI TE CAÉS YO TE SUBO', 'PEGADITO A LA PARED'], 'hecha (variante de E08)',
  'Estribillo 3.', 'Igual a E08.', 'Igual a E08.', 'Igual a E08.'),
 ('E20', comp(98), comp(100), 'break_asi', 3, '2.5D CSS', ['ASÍ (234,50, confianza media)'], 'pendiente',
  'Break: ASÍ repetido en cuadros congelados y rampa de velocidad; destellos limitados a 3 por segundo.', 'Congelados + rampa.', 'Flyer angosta repetida.', 'Blanco sobre negro.'),
 ('E21', comp(100), comp(105), 'estribillo_4', 5, '2.5D CSS + SVG', ['LA PARED', 'EN LO OSCURO', 'SI TE CAÉS YO TE SUBO', 'PEGADITO A LA PARED'], 'hecha (variante de E08)',
  'Estribillo final, el más fuerte.', 'Igual a E08.', 'Igual a E08.', 'Igual a E08.'),
 ('E22', comp(105), comp(111), 'outro', 3, '2.5D CSS', ['MALA COSTUMBRE FEST'], 'pendiente',
  'Outro instrumental: las paredes se pliegan hacia atrás y queda el logo en cromo con la tipografía de la marca.', 'Grúa hacia atrás.', 'Voz de flyer.', 'Cromo, halo.'),
 ('E23', comp(111), FIN, 'outro', 2, '2.5D CSS', ['logo (instrumental: no se usa el "a la pared" dudoso)'], 'pendiente',
  'Cierre: logo protagonista que respira con el kick, se apaga en la última nota a negro absoluto.', 'Fija.', 'Sin texto.', 'Logo real, halo, fundido a negro.'),
]
esc = [dict(id=i, inicio_s=round(a, 3), fin_s=round(b, 3), seccion=s, intensidad=n, tecnica=te, palabras=p, estado=es, intencion=it, camara=ca, tipografia=ti, materiales_luz=ml)
       for (i, a, b, s, n, te, p, es, it, ca, ti, ml) in E]
for x, y in zip(esc, esc[1:]):
    assert abs(x['fin_s'] - y['inicio_s']) < 1e-6, (x['id'], y['id'])
assert esc[0]['inicio_s'] == 0 and abs(esc[-1]['fin_s'] - FIN) < 1e-6
json.dump({'nota': 'Generado por scripts/pegadito/escenas.py. Tiempos en segundos del mp3 (cuadro = round(s * fps)).', 'bpm': A['bpm'], 'compas_s': C, 'duracion_s': FIN, 'escenas': esc},
          open(os.path.join(R, 'timeline', 'escenas.json'), 'w'), ensure_ascii=False, indent=1)
print(len(esc), 'escenas, cubren 0 →', FIN)
