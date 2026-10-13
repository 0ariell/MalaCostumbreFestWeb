/**
 * Cobro en barra con billetera (docs/sistema.md §7).
 * Primero se descuenta del saldo; lo que falta se cobra aparte (efectivo o QR).
 * El saldo nunca puede quedar negativo: en producción esto es una RPC con FOR UPDATE.
 */
export interface ChargeSplit {
  total: number;
  fromWallet: number;
  extra: number;
  balanceAfter: number;
}

export function splitCharge(total: number, balance: number | null): ChargeSplit {
  if (total < 0) throw new Error('total negativo');
  const b = Math.max(0, balance ?? 0);
  const fromWallet = Math.min(b, total);
  return { total, fromWallet, extra: total - fromWallet, balanceAfter: b - fromWallet };
}
