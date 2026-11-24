/**
 * Borrar cuentas (decisión del dueño, 23/11/2026). La base decide si se puede (owner_account_deletable) y la edge
 * function borrar-cuenta borra: los datos personales se van y las compras quedan a nombre de "Cuenta eliminada".
 */

/** La cuenta que guarda lo borrado: no se lista ni se borra. */
export const DELETED_ACCOUNT_ID = '00000000-0000-0000-0000-00000000dead';

export type DeleteBlocker = { code: string; text: string };
export interface Deletable { deletable: boolean; reasons: DeleteBlocker[] }

/** Lo mismo que dice la base, pero hablándole a la persona (Mi cuenta). */
const SELF: Record<string, string> = {
  dueno: 'Sos dueño de una fecha: primero otro dueño te tiene que sacar ese rol.',
  caja: 'Tenés una caja de barra abierta: cerrala primero.',
  saldo: 'Te queda saldo para la barra sin usar.',
  sena: 'Tenés una seña con saldo por pagar.',
  compra: 'Tenés una compra esperando el pago. Terminala o esperá a que venza.',
  entradas: 'Tenés entradas para una fecha que todavía no pasó. Si borrás la cuenta, dejarían de estar a tu nombre y no podrías entrar: esperá a que pase la fiesta.',
  comision: 'Tenés comisiones o premios de pública sin liquidar.',
  efectivo: 'Tenés efectivo a cargo sin rendir.',
  arrepentimiento: 'Tenés un pedido de arrepentimiento sin resolver.',
};

export function parseDeletable(raw: unknown): Deletable {
  const r = (raw ?? {}) as { deletable?: unknown; reasons?: unknown };
  const reasons = Array.isArray(r.reasons)
    ? r.reasons.map((x: any) => ({ code: String(x?.code ?? ''), text: String(x?.text ?? '') })).filter((x) => x.text)
    : [];
  return { deletable: r.deletable === true && reasons.length === 0, reasons };
}

/** Los motivos en una frase, en tercera persona (panel) o hablándole a la persona (Mi cuenta). */
export function blockerText(reasons: DeleteBlocker[], self = false): string {
  return reasons.map((r) => (self && SELF[r.code]) || r.text).join(' ');
}

/** Mismo criterio que la ventana de confirmar y la edge function: sin espacios de más ni mayúsculas. */
export const sameText = (a: string, b: string) => {
  const n = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  return n(a) === n(b);
};
