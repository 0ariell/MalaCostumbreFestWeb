import { expect, test } from '@playwright/test';

// Con la web cerrada, las páginas que siguen abiertas no pueden revelar la fecha ni el lugar (ni en su texto ni en la vista previa
// al compartirlas). En la portada los reemplaza un Worker mientras dura el cierre.
for (const path of ['/login', '/registro', '/restablecer', '/terminos', '/privacidad', '/arrepentimiento']) {
  test(`${path} no dice la fecha ni el lugar`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    expect(html).not.toMatch(/noviembre|20\/11|Sucht/i);
  });
}
