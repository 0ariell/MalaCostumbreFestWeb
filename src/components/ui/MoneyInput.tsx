import type { InputHTMLAttributes } from 'react';

/**
 * Campo de plata (plan 13 · A.5): se ve "$ 18.000" mientras escribís, igual que en el resto de la app.
 * Acepta solo números y entrega el valor crudo en `e.target.value` ("18000"), así sirve con
 * los mismos manejadores que un input numérico (`Number(e.target.value)`).
 */
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | string;
  onChange: (e: { target: { value: string } }) => void;
};

const fmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

export function MoneyInput({ value, onChange, className = '', ...rest }: Props) {
  const n = typeof value === 'number' ? value : Number(String(value).replace(/\D/g, '')) || 0;
  const shown = value === '' || (typeof value === 'string' && !value) ? '' : fmt.format(n);
  return (
    <span className="relative block min-w-0">
      <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted">$</span>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={`${className} num pl-7`}
        value={shown}
        onChange={(e) => onChange({ target: { value: e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 10) } })}
      />
    </span>
  );
}
