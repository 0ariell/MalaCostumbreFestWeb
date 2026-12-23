import type { Page } from '@playwright/test';

// Catálogo con la forma del real (plan 14): QR gratis agotado, tanda con consumición vendiéndose,
// entrada sola después, voucher VIP y mesas con nombre (una vendida). Para recorridos visuales y pruebas.
const cors = { 'access-control-allow-origin': '*' };
import { EVENT_ID } from './ids';
export { EVENT_ID };
const iso = new Date(Date.now() - 1e6).toISOString();
const T = (id: string, name: string, extra: Record<string, unknown>, batches: Record<string, unknown>[]) => ({
  id, event_id: EVENT_ID, name, kind: 'general', description: '', people_per_unit: 1, bar_credit: 0, max_per_order: 6, sort_order: 1, sector: 'comun', vip: false, active: true, sellable: true, group_pass: true, detail: null, commission_pct: null, updated_at: iso, ...extra,
  batches: batches.map((b, i) => ({ id: `${id}-b${i}`, ticket_type_id: id, name: `Tanda ${i + 1}`, sort_order: i + 1, price: 10000, service_fee: 0, quota: 100, sold: 0, reserved: 0, free: false, bar_credit: null, entry_until: null, max_per_dni: null, updated_at: iso, ...b })),
});
export const TYPES = [
  T('t-ent', 'Entrada', { description: 'Entrada a la sala común.' }, [
    { name: 'QR gratis', free: true, price: 0, quota: 50, sold: 50, entry_until: '02:30', max_per_dni: 1 },
    { name: 'Con consumición', price: 10000, quota: 135, sold: 121, bar_credit: 10000 },
    { name: 'Entrada sola', price: 10000, quota: 100, sold: 0 },
  ]),
  T('t-vou', 'Voucher VIP', { sector: 'vip', vip: true, people_per_unit: 5, bar_credit: 80000, max_per_order: 2, sort_order: 2 }, [{ price: 100000, quota: 5, sold: 2 }]),
  T('t-cor', 'LA MALA', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 25, bar_credit: 450000, max_per_order: 1, sort_order: 3, allow_deposit: true }, [{ price: 500000, quota: 1, sold: 0 }]),
  T('t-m4', 'RAKATA', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 4, detail: 'Sillón' }, [{ price: 200000, quota: 1, sold: 1 }]),
  T('t-m5', 'GASOLINA', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 5, detail: 'Sillón' }, [{ price: 200000, quota: 1, sold: 0 }]),
  T('t-ra', 'PERREO', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 5, bar_credit: 140000, max_per_order: 1, sort_order: 8 }, [{ price: 160000, quota: 1, sold: 0 }]),
  T('t-rm', 'ROMPE', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 6 }, [{ price: 200000, quota: 1, sold: 0 }]),
  T('t-rp', 'REPLAY', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 10, bar_credit: 180000, max_per_order: 1, sort_order: 7 }, [{ price: 200000, quota: 1, sold: 1 }]),
  T('t-sf', 'SAFAERA', { sector: 'vip', vip: true, kind: 'mesa', people_per_unit: 5, bar_credit: 140000, max_per_order: 1, sort_order: 9 }, [{ price: 160000, quota: 1, sold: 0 }]),
];
/** Adicionales (decisión 023): se agregan solo en las pruebas que los usan. */
export const BUS = T('t-bus', 'Bus ida y vuelta', { sector: 'extra', extra_kind: 'bus', choices: [], max_per_order: 10, sort_order: 10 }, [{ name: 'Bus ida y vuelta', price: 8000, quota: 40, description: 'Sale 22:00 de Plaza Moreno, vuelve 6:00.' }]);
export const REMERA = T('t-rem', 'Remera', { sector: 'extra', extra_kind: 'retiro', choices: [], sellable: false, sort_order: 11 }, [{ name: 'Remera', price: 9000, quota: 30, description: 'Se retira en la barra.' }]);
export const PANTALON = T('t-pan', 'Pantalón', { sector: 'extra', extra_kind: 'retiro', choices: [], sellable: false, sort_order: 12 }, [{ name: 'Pantalón', price: 14000, quota: 30 }]);
export const VASO = T('t-vas', 'Vaso y abanico', { sector: 'extra', extra_kind: 'retiro', choices: [], sort_order: 13 }, [{ name: 'Vaso y abanico', price: 5000, quota: 60 }]);
// Plano de prueba (F6.3): la imagen de Vinicius con una mesa del catálogo en cada lugar (números 1 a 7).
const SPOTS = [[93, 528], [92, 630], [92, 722], [92, 820], [92, 910], [208, 636], [208, 832]];
export const PLAN = { layout: 'image', image: '/brand/mapa-vinicius.jpg', ratio: 0.473,
  tables: ['t-cor', 't-m4', 't-m5', 't-ra', 't-rm', 't-rp', 't-sf'].map((id, i) => ({ id: `s${i + 1}`, n: String(i + 1), x: Math.round(SPOTS[i][0] / 7.57 * 10) / 10, y: Math.round(SPOTS[i][1] / 16 * 10) / 10, w: 10.6, h: 4.8, shape: 'rect', ticketTypeId: id })) };
export const EVENT_ROW = { id: EVENT_ID, name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00.000Z', venue: 'Sucht', address: 'Castelar', doors_open: '00:30', min_age: 18, capacity: 400, status: 'en_venta', updated_at: iso,
  settings: { venue_plan: PLAN, sector_capacity: { comun: 300, vip: 100 }, transfer_alias: 'mala.costumbre.mp', transfer_holder: 'TTF SRL', transfer_reservation_minutes: 120 } };

export async function realCatalog(page: Page, types = TYPES) {
  await page.route(/rest\/v1\/ticket_types/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(types.map(({ batches, ...t }) => t)) }));
  await page.route(/rest\/v1\/batches/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(types.flatMap((t) => t.batches)) }));
  await page.route(/rest\/v1\/events/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors,
    body: JSON.stringify(new URL(r.request().url()).searchParams.get('select')?.includes('ticket_types(') ? [{ ...EVENT_ROW, ticket_types: types }] : [EVENT_ROW]) }));
  await page.route(/rpc\/ticket_catalog/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify([{ ...EVENT_ROW, ticket_types: types }]) }));
  // Con sesión, los datos llegan juntos por my_bootstrap
  await page.route(/rpc\/my_bootstrap/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({
    event: EVENT_ROW, ticket_types: types.map(({ batches, ...t }) => t), batches: types.flatMap((t) => t.batches), orders: [], tickets: [], wallets: [], secrets: {}, roles: [],
  }) }));
  await page.route(/rpc\/vibe_counts/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ cornudo: 87, infiel: 112 }) }));
}
