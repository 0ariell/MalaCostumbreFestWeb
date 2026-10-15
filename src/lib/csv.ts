/** Serializa filas a CSV (separador ; y BOM para que Excel en español lo abra bien). */
export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    if (typeof v === 'number') return String(v);
    let s = String(v ?? '');
    // Anti-inyección de fórmulas (CSV injection): un texto que arranca con = + - @ (o tab/CR) lo toma
    // Excel/Sheets como fórmula. Se antepone un apóstrofo para que quede como texto, no como cálculo.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(';')).join('\n');
}

/** Descarga un CSV ya protegido contra inyección de fórmulas. */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
