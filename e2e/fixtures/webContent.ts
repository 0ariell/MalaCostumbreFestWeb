import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Contenido de "Editar la web" para pruebas y capturas: lo que devolvería rpc/web_public con algo publicado.
// Las fotos se sirven desde public/brand con la misma dirección que tendrían en la carpeta "web" de Supabase.
const cors = { 'access-control-allow-origin': '*' };
const STORAGE = 'https://tdjcdjnonufvieicazxz.supabase.co/storage/v1/object/public/web';
export const PHOTO = {
  humo: `${STORAGE}/humo.webp`,
  board: `${STORAGE}/board.webp`,
  logo: `${STORAGE}/logo.webp`,
};
const FILES: Record<string, string> = { 'humo.webp': 'public/brand/humo-1200.webp', 'board.webp': 'public/brand/mala-costumbre-ttf-board-800.webp', 'logo.webp': 'public/brand/logo-mala-costumbre-620.webp' };

export const MARCA = {
  theme: { bg: '#0d0420', primary: '#ff4fa3', accent: '#ffd400', titleFont: 'anton', buttonShape: 'rounded', background: { kind: 'color', url: '', dim: 40 } },
  logo: PHOTO.logo,
  instagram: '@otra.cuenta',
  ageNote: 'Solo mayores de 21, con DNI',
  faq: [
    { id: 'f1', q: '¿Hay guardarropa?', a: 'Sí, en la entrada.\nSale $2.000 por prenda.' },
    { id: 'f2', q: 'Pregunta oculta', a: 'No se ve.', hidden: true },
  ],
};

export const FECHA = {
  texts: { tagline: 'Perreo hasta que salga el sol', firstBatchGone: 'Volaron los QR gratis' },
  genres: ['Dembow', 'Trap', 'RKT'],
  marquee: false,
  lineup: [
    { id: 'a1', name: 'DJ Destacada', role: 'Cierre de la noche', time: '04:00 – 05:30', instagram: 'dj.destacada', photo: PHOTO.board, featured: true },
    { id: 'a2', name: 'Telonero', role: 'Apertura', time: '00:30 – 02:00' },
    { id: 'a3', name: 'Artista oculto', hidden: true },
  ],
  sections: [
    { id: 'portada', on: true }, { id: 'entradas', on: true }, { id: 'vip', on: false }, { id: 'lineup', on: true },
    { id: 'galeria', on: true }, { id: 'noche', on: true }, { id: 'preguntas', on: true },
  ],
  gallery: [{ id: 'g1', url: PHOTO.humo, alt: 'La pista llena de humo' }, { id: 'g2', url: PHOTO.board, alt: 'El flyer de la noche' }],
  heroVideo: '',
  theme: null,
};

/** Simula web_public (contenido, vacío o caído) y sirve las fotos. Va después de install()/realCatalog(): gana. */
export async function webPublic(page: Page, body: unknown | 'error') {
  await page.route(/storage\/v1\/object\/public\/web\//, (r) => {
    const name = new URL(r.request().url()).pathname.split('/').pop() ?? '';
    const file = FILES[name];
    return file ? r.fulfill({ status: 200, contentType: 'image/webp', headers: cors, body: readFileSync(file) }) : r.fulfill({ status: 404, headers: cors });
  });
  await page.route(/rest\/v1\/rpc\/web_public/, (r) => body === 'error'
    ? r.fulfill({ status: 500, contentType: 'application/json', headers: cors, body: '{"message":"caído"}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) }));
}
