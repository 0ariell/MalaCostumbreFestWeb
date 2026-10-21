/** Resúmenes de Transacciones y Escaneos para las pruebas: una noche de fiesta creíble, armada según el período pedido. */
const STEP: Record<string, number> = { '15min': 15 * 60_000, hora: 36e5, dia: 864e5 };
const wave = (i: number, seed: number) => Math.abs(Math.sin(i * 1.7 + seed)) * 0.6 + Math.abs(Math.sin(i * 0.31 + seed * 2)) * 0.4;

function buckets(body: any, count = 24) {
  const step = STEP[body.p_bucket] ?? STEP.hora;
  const end = body.p_to ? Math.min(Date.parse(body.p_to), Date.now()) : Date.now();
  const start = body.p_from ? Date.parse(body.p_from) : end - count * step;
  // Los días arrancan a la medianoche de Argentina (03:00 UTC), como en la base.
  const off = body.p_bucket === 'dia' ? 3 * 36e5 : 0;
  const first = Math.floor((start - off) / step) * step + off;
  const out: number[] = [];
  for (let t = first; t <= end && out.length < 400; t += step) out.push(t);
  return out;
}

export function txSummary(body: any) {
  const bar = body.p_scope === 'barra';
  const serie = buckets(body).map((t, i) => { const c = Math.round(wave(i, bar ? 2 : 5) * (bar ? 30 : 9)); return { t: new Date(t).toISOString(), monto: c * (bar ? 7200 : 15800), cantidad: c }; }).filter((p) => p.cantidad > 0);
  const bruto = serie.reduce((a, p) => a + p.monto, 0);
  const cantidad = serie.reduce((a, p) => a + p.cantidad, 0);
  const part = (f: number) => Math.round(bruto * f);
  const recon = { total: bruto, cantidad, conciliado: part(0.62), cantidad_conciliada: Math.round(cantidad * 0.62), sin_conciliar: part(0.04), cantidad_sin_conciliar: 3, error: part(0.02), cantidad_error: 1, manual: part(0.02), cantidad_manual: 1, no_aplica: part(0.3), cantidad_no_aplica: Math.round(cantidad * 0.3), filas: cantidad, comision: part(0.04) };
  return bar ? {
    bruto, cantidad, cargos: 0, comision: part(0.012), devuelto: 21000, cantidad_devuelta: 3, unidades: Math.round(cantidad * 1.6), personas: Math.round(cantidad * 0.4), ultima: serie.at(-1)?.t ?? null, serie,
    medios: [{ id: 'efectivo', monto: part(0.46), cantidad: Math.round(cantidad * 0.5) }, { id: 'transferencia', monto: part(0.34), cantidad: Math.round(cantidad * 0.3) }, { id: 'saldo', monto: part(0.2), cantidad: Math.round(cantidad * 0.4) }],
    beneficios: 36000,
    por_producto: [['Fernet Branca', 0.31], ['Cerveza Quilmes', 0.22], ['Gin tonic', 0.17], ['Vodka con energizante', 0.12], ['Agua', 0.06], ['Speed', 0.05], ['Shot de tequila', 0.04], ['Champagne', 0.03]].map(([n, f]) => ({ nombre: n, monto: part(f as number), cantidad: Math.round(cantidad * (f as number) * 1.6) })),
    por_barra: [{ nombre: 'Barra principal', monto: part(0.58), cantidad: Math.round(cantidad * 0.58) }, { nombre: 'Barra VIP', monto: part(0.27), cantidad: Math.round(cantidad * 0.27) }, { nombre: 'Barra patio', monto: part(0.15), cantidad: Math.round(cantidad * 0.15) }],
    por_barman: [['Juli Sosa', 0.29, 0], ['Tomi Ríos', 0.24, 1], ['Nico Paz', 0.19, 0], ['Agus Vera', 0.16, 2], ['Caro Díaz', 0.12, 0]].map(([n, f, v]) => ({ nombre: n, monto: part(f as number), cantidad: Math.round(cantidad * (f as number)), anuladas: v })),
    conciliacion: recon,
  } : {
    bruto, cantidad, cargos: part(0.06), comision: part(0.045), devuelto: 31600, cantidad_devuelta: 1, unidades: Math.round(cantidad * 1.7), personas: Math.round(cantidad * 1.9), ultima: serie.at(-1)?.t ?? null, serie,
    medios: [{ id: 'mp', monto: part(0.81), cantidad: Math.round(cantidad * 0.8) }, { id: 'transferencia', monto: part(0.19), cantidad: Math.round(cantidad * 0.15) }, { id: 'gratis', monto: 0, cantidad: 12 }],
    por_tipo: [['ENTRADA GENERAL', 0.48, false], ['ENTRADA + BARRA', 0.22, false], ['MESA RAKATA', 0.12, true], ['VOUCHER VIP', 0.1, true], ['ENTRADA ANTICIPADA', 0.08, false]].map(([n, f, v]) => ({ nombre: n, vip: v, monto: part(f as number), cantidad: Math.round(cantidad * (f as number) * 1.7) })),
    por_publica: [['Directo (sin pública)', 0.38], ['Mica Torres', 0.21], ['Fran Luna', 0.16], ['Lola Ibarra', 0.11], ['Santi Gómez', 0.08], ['Pía Romero', 0.06]].map(([n, f]) => ({ nombre: n, monto: part(f as number), cantidad: Math.round(cantidad * (f as number)) })),
    conciliacion: recon,
  };
}

export function scanSummary(body: any) {
  const serie = buckets(body).map((t, i) => ({ t: new Date(t).toISOString(), entraron: Math.round(wave(i, 3) * 38), rechazos: Math.round(wave(i, 9) * 3) })).filter((p) => p.entraron + p.rechazos > 0);
  const entraron = serie.reduce((a, p) => a + p.entraron, 0);
  const rechazos = serie.reduce((a, p) => a + p.rechazos, 0);
  return {
    vendidas: 1240, adentro: Math.min(1240, entraron), qr_total: 1105, qr_escaneados: Math.min(1105, Math.round(entraron * 0.9)), capacidad: 1500, ultimos_15: serie.at(-1)?.entraron ?? 0, entraron, rechazos, lecturas: entraron + rechazos,
    primera: serie[0]?.t ?? null, ultima: serie.at(-1)?.t ?? null, serie,
    por_tipo: [['ENTRADA GENERAL', 640, 0.71, false], ['ENTRADA + BARRA', 280, 0.64, false], ['VOUCHER VIP', 120, 0.48, true], ['MESA RAKATA', 80, 0.9, true], ['FREE PASS', 120, 0.35, false]].map(([n, v, f, vip]) => ({ nombre: n, vip, vendidas: v, adentro: Math.round((v as number) * (f as number)) })),
    por_puesto: [{ nombre: 'Puerta 1', entraron: Math.round(entraron * 0.62), rechazos: Math.round(rechazos * 0.7) }, { nombre: 'Puerta VIP', entraron: Math.round(entraron * 0.38), rechazos: Math.round(rechazos * 0.3) }],
    por_quien: [{ nombre: 'Rami Puerta', entraron: Math.round(entraron * 0.45), rechazos: 9, lecturas: Math.round(entraron * 0.45) + 9 }, { nombre: 'Flor Acceso', entraron: Math.round(entraron * 0.35), rechazos: 4, lecturas: Math.round(entraron * 0.35) + 4 }, { nombre: 'Dani Seguridad', entraron: Math.round(entraron * 0.2), rechazos: 2, lecturas: Math.round(entraron * 0.2) + 2 }],
    motivos: { usada: Math.round(rechazos * 0.5), vencido: Math.round(rechazos * 0.25), firma_invalida: Math.round(rechazos * 0.15), horario: Math.round(rechazos * 0.1) },
    sin_senal: 14, sin_senal_demora_max: 260, a_mano: 6,
    barra: { consultas: 412, validas: 405, rechazos: 7, personas: 298, saldo_promedio: 8400, motivos: { vencido: 4, anulada: 3 }, serie: serie.map((p) => ({ t: p.t, entraron: Math.round(p.entraron * 0.6), rechazos: p.rechazos ? 1 : 0 })) },
  };
}
