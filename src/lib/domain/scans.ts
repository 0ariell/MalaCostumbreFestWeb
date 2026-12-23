/**
 * Escaneos de QR (puerta y barra): lo que se guardó de cada lectura y cómo se lo cuenta al dueño.
 * El servidor anota cada lectura; acá solo se leen y se ponen en palabras de la noche.
 */
export type ScanPlace = 'puerta' | 'barra';
export type ScanAction = 'ingreso' | 'grupo' | 'grupo_ingreso' | 'manual' | 'sin_senal' | 'consulta';

export interface Scan {
  id: number; at: string; uploadedAt: string; place: ScanPlace; action: ScanAction; ok: boolean; reason: string | null;
  ticketId: string | null; name: string | null; dni: string | null; type: string | null; vip: boolean;
  balance: number | null; due: number | null; groupSize: number | null; admitted: number | null; fixed: boolean | null;
  gate: string | null; device: string | null; who: string; qr: string | null;
}
export interface ScanTotals {
  total: number; valid: number; invalid: number; door: number; bar: number; offline: number; manual: number; rows: number;
  reasons: Record<string, number>;
}

/** Por qué no pasó un QR, como lo diría el de la puerta. */
export const REASON_LABEL: Record<string, string> = {
  usada: 'Ya había entrado',
  anulada: 'Entrada anulada',
  blacklist: 'Persona bloqueada',
  horario: 'Fuera de horario',
  vencido: 'QR vencido (captura vieja)',
  firma_invalida: 'QR trucho',
  formato: 'No es un QR de la fiesta',
  no_existe: 'Entrada que no existe',
  otra_fiesta: 'QR de otra fecha',
  qr_viejo: 'QR viejo (la fecha pide el nuevo)',
  es_bus: 'Pasaje del bus en otro control',
  no_es_bus: 'Otro QR mostrado en el bus',
  es_estacionamiento: 'QR del estacionamiento en otro control',
  no_es_estacionamiento: 'Otro QR mostrado en el estacionamiento',
  es_retiro: 'QR de algo para retirar en otro control',
  no_es_retiro: 'Otro QR mostrado en el retiro',
  desconocido: 'Error desconocido',
};
/** Qué hacer con cada motivo de rechazo, para el resumen de la puerta. */
export const REASON_HINT: Record<string, string> = {
  usada: 'Alguien mostró un QR que ya entró: puede ser una captura compartida.',
  anulada: 'La compra se anuló o se devolvió.',
  blacklist: 'Está en la lista de bloqueados.',
  horario: 'Entrada gratis o con horario que se usó fuera de hora.',
  vencido: 'Mostró una captura vieja: que abra Mis entradas.',
  firma_invalida: 'El QR fue modificado o inventado.',
  formato: 'Leyeron otro QR (no de la fiesta).',
  no_existe: 'El QR tiene formato nuestro pero la entrada no existe.',
  es_bus: 'Mostró el QR del bus en vez del de la entrada: el pasaje no hace entrar.',
  no_es_bus: 'Quiso subir al bus con otro QR: tiene que mostrar el pasaje.',
  es_estacionamiento: 'Mostró el QR del estacionamiento en vez del de la entrada.',
  no_es_estacionamiento: 'Quiso estacionar con otro QR: tiene que mostrar el del estacionamiento.',
  es_retiro: 'Mostró el QR de un vaso, una remera u otro adicional en vez del de la entrada.',
  no_es_retiro: 'Quiso retirar con otro QR: tiene que mostrar el de lo que compró para retirar.',
  otra_fiesta: 'Mostraron un QR de otra fecha (o de la prueba): vale solo en la fiesta en la que se compró.',
  qr_viejo: 'Mostraron el QR de antes de los QR firmados: que abra Mis entradas o el último mail.',
};
export const ACTION_LABEL: Record<ScanAction, string> = {
  ingreso: 'Escaneo en puerta',
  grupo: 'QR de grupo leído',
  grupo_ingreso: 'Entró parte del grupo',
  manual: 'Ingreso a mano desde la lista',
  sin_senal: 'Ingreso sin señal (subido después)',
  consulta: 'Consulta de saldo en barra',
};
export const reasonLabel = (r: string | null) => (r ? REASON_LABEL[r] ?? r : '');

/** Resultado en pocas palabras para la fila. */
export function resultText(s: Scan): string {
  if (!s.ok) return reasonLabel(s.reason);
  if (s.action === 'grupo') return `Grupo de ${s.groupSize ?? '?'}: eligió cuántos entran`;
  if (s.action === 'grupo_ingreso') return `Entraron ${s.admitted ?? 1}${s.groupSize ? ` de ${s.groupSize}` : ''}`;
  if (s.action === 'consulta') return 'Válido';
  return 'Entró';
}

export const parseScans = (list: any[] | null | undefined): Scan[] => (list ?? []).map((r) => ({
  id: Number(r.id), at: r.hora, uploadedAt: r.subido ?? r.hora, place: r.lugar, action: r.accion, ok: !!r.ok, reason: r.motivo ?? null,
  ticketId: r.entrada ?? null, name: r.nombre ?? null, dni: r.dni ?? null, type: r.tipo ?? null, vip: !!r.vip,
  balance: r.saldo ?? null, due: r.debe ?? null, groupSize: r.grupo ?? null, admitted: r.entraron ?? null, fixed: r.fijo ?? null,
  gate: r.puesto ?? null, device: r.equipo ?? null, who: r.quien ?? 'Sin nombre', qr: r.qr ?? null,
}));

export const parseScanTotals = (t: Record<string, any> | null | undefined): ScanTotals => ({
  total: t?.total ?? 0, valid: t?.validos ?? 0, invalid: t?.invalidos ?? 0, door: t?.puerta ?? 0, bar: t?.barra ?? 0,
  offline: t?.sin_senal ?? 0, manual: t?.manual ?? 0, rows: t?.filas ?? 0, reasons: t?.motivos ?? {},
});

/** Los motivos de rechazo de más a menos frecuentes, para el resumen. */
export const topReasons = (t: ScanTotals) =>
  Object.entries(t.reasons).sort((a, b) => b[1] - a[1]).map(([reason, count]) => ({ reason, label: reasonLabel(reason), count }));
