# 018 · shadcn/ui como fuente de componentes

- **Fecha:** 10/12/2026 ("shadcn y alguna más podés meterlas, te dejo").
- **Qué:** se suma shadcn/ui (código de componentes que se copia al repo, sobre Radix) para las piezas donde lo difícil
  es la accesibilidad: menús, ventanas emergentes, avisos flotantes, selectores. Bibliotecas nuevas: `radix-ui` (solo se
  descarga lo que se usa), `clsx` y `tailwind-merge` (la función `cn` de `src/lib/utils.ts`).
- **Reglas:**
  - Los componentes van en `src/components/ui/shadcn/` y se **adaptan a la casa**: colores, radios y movimiento de
    DESIGN.md; íconos de `Icon` (no lucide); solo las piezas que se usan.
  - **Una cosa, un lugar** ([decisión 012](012-una-cosa-un-lugar.md)): un componente de shadcn **reemplaza** al hecho a mano,
    no convive con él. Se adopta solo si mejora algo medible (teclado, lector de pantalla, posición en pantalla chica).
  - Se suma de a uno con `npx shadcn@latest add <pieza>` (config en `components.json`) y se revisa lo que agrega.
  - Otras fuentes del mismo tipo (bloques de interfaz, microinteracciones) se usan como **referencia** para copiar y
    adaptar, no como biblioteca instalada; si alguna necesitara instalarse, se anota acá.
- **Primera pieza:** el menú "⋯" de Precios y entradas y del editor web (`entradas/Menu.tsx`) pasa a `dropdown-menu`.
- **Costo medido:** Radix suma ~38 KB comprimidos que bajan solo al abrir Precios y entradas o el editor web (el resto
  del panel no cambia). Las próximas piezas (ventana emergente, aviso flotante, selector) reusan buena parte de eso.
- **Cómo se revierte:** volver `entradas/Menu.tsx` a su versión anterior en git, borrar `src/components/ui/shadcn/`,
  `src/lib/utils.ts` y `components.json`, y `npm uninstall radix-ui clsx tailwind-merge`.
