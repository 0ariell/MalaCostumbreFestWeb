/**
 * Estado del celular para el tablero de la noche (F7.3): batería y tipo de señal, lo que el navegador permita.
 * iPhone (Safari) no da batería ni tipo de red: esos datos quedan vacíos y el tablero muestra "—".
 */
export interface DeviceStatus { battery?: number; charging?: boolean; net?: string; list_at?: number }

interface BatteryLike { level: number; charging: boolean }
interface ConnectionLike { type?: string; effectiveType?: string }

let battery: Promise<BatteryLike | null> | null = null;

/** Cuánto le queda al celular y si está cargando (Android/Chrome); null si el navegador no lo dice. */
function readBattery(nav: Navigator): Promise<BatteryLike | null> {
  const get = (nav as Navigator & { getBattery?: () => Promise<BatteryLike> }).getBattery;
  if (typeof get !== 'function') return Promise.resolve(null);
  // El objeto de batería se actualiza solo: se pide una vez y se lee en cada reporte.
  battery ??= get.call(nav).catch(() => null);
  return battery;
}

/** "wifi", "4g", "3g"… El tipo (wifi/datos) gana sobre la velocidad estimada cuando el navegador lo da. */
export function netLabel(conn: ConnectionLike | undefined): string | undefined {
  if (!conn) return undefined;
  if (conn.type === 'wifi' || conn.type === 'ethernet') return conn.type;
  const speed = conn.effectiveType;
  return speed && /^[a-z0-9-]{1,20}$/.test(speed) ? speed : undefined;
}

export async function deviceStatus(listAt?: number, nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): Promise<DeviceStatus> {
  const out: DeviceStatus = {};
  if (listAt) out.list_at = listAt;
  if (!nav) return out;
  const b = await readBattery(nav);
  if (b && Number.isFinite(b.level)) { out.battery = Math.round(b.level * 100); out.charging = !!b.charging; }
  const net = netLabel((nav as Navigator & { connection?: ConnectionLike }).connection);
  if (net) out.net = net;
  return out;
}

/**
 * Arma el estado y reporta. Si leer batería o señal falla, reporta igual sin estado: el latido (pendientes, "sigo
 * conectado") nunca se pierde por un dato de más.
 */
export async function reportWithStatus(send: (status?: DeviceStatus) => Promise<void>, listAt?: number, nav?: Navigator): Promise<void> {
  let status: DeviceStatus | undefined;
  try { status = await deviceStatus(listAt, nav); } catch { status = undefined; }
  await send(status);
}

/** Solo para pruebas: olvida la batería pedida. */
export function resetDeviceStatus() { battery = null; }
