import type { ReactNode } from 'react';
import { activeEventId } from '@/config/supabase';

/** Ingresos de puerta y ventas de barra hechos sin señal que este celular todavía no subió, para esta persona. */
export function pendingFor(userId: string): { ingresos: number; ventas: number } {
  const count = (key: string, pick: (v: unknown) => unknown) => {
    try { const v = pick(JSON.parse(localStorage.getItem(key) || 'null')); return Array.isArray(v) ? v.length : 0; } catch { return 0; }
  };
  return {
    ingresos: count(`mc-door-v1:${activeEventId}:${userId}`, (v) => (v as { queue?: unknown } | null)?.queue),
    ventas: count(`mc-bar-queue:${activeEventId}:${userId}`, (v) => v),
  };
}

type Ask = { title: string; text: ReactNode; ok: string; danger?: boolean };

/**
 * Antes de salir de la cuenta: intenta subir lo pendiente y, si queda algo, avisa. Las colas son de cada persona y de este
 * celular: si sale sin subirlas, las otras puertas no ven esos ingresos (alguien podría entrar de nuevo) y la caja no cierra.
 * Devuelve true si se puede salir.
 */
export async function leaveSafely(userId: string, confirm: (ask: Ask) => Promise<boolean>): Promise<boolean> {
  if (!pendingFor(userId).ingresos && !pendingFor(userId).ventas) return true;
  try {
    const [{ door }, { bar }] = await Promise.all([import('./door'), import('./bar')]);
    door.bindUser(userId); bar.bindUser(userId);
    await Promise.allSettled([door.sync(), bar.sync()]);
  } catch { /* sin señal: se avisa abajo */ }
  const { ingresos, ventas } = pendingFor(userId);
  if (!ingresos && !ventas) return true;
  const que = [ingresos && `${ingresos} ${ingresos === 1 ? 'ingreso' : 'ingresos'} de puerta`, ventas && `${ventas} ${ventas === 1 ? 'venta' : 'ventas'} de barra`].filter(Boolean).join(' y ');
  return confirm({
    title: 'Todavía hay cosas sin subir',
    text: `Este celular tiene ${que} sin subir. Si salís ahora, las otras puertas no los ven (alguien podría volver a entrar) y la caja no va a cerrar. Se suben cuando vuelvas a entrar con este mismo usuario y tengas señal.`,
    ok: 'Salir igual', danger: true,
  });
}
