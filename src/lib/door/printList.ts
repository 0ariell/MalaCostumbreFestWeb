import type { DoorEntry } from './offline';
import type { DoorGuest } from './door';

/**
 * Plan B en papel (plan 13 · fase C): la lista bajada en el celular, ordenada por nombre,
 * para tachar a mano si fallan los celulares o la señal. Sale de lo que ya está en el teléfono:
 * no pide nada a internet. Contiene DNI: imprimir solo lo justo y romperla después del evento.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const byName = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'base' });

export function printableHtml(opts: { title: string; savedAt: number; entries: DoorEntry[]; guests: DoorGuest[] }): string {
  const entries = opts.entries.filter((e) => e.status !== 'anulada' && !e.blocked).sort((a, b) => byName(a.holderName, b.holderName));
  const guests = [...opts.guests].sort((a, b) => byName(a.name, b.name));
  const when = new Date(opts.savedAt || Date.now()).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
  const row = (cells: string[], done: boolean) => `<tr${done ? ' class="d"' : ''}><td class="c">${done ? '✓' : ''}</td>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(opts.title)}</title><style>
    body{font:11pt system-ui,sans-serif;margin:12mm;color:#000}
    h1{font-size:15pt;margin:0 0 2mm} p{margin:0 0 4mm;font-size:9pt}
    h2{font-size:12pt;margin:6mm 0 2mm;break-after:avoid}
    table{width:100%;border-collapse:collapse} th,td{border:1px solid #999;padding:1.5mm 2mm;text-align:left;vertical-align:top}
    th{background:#eee;font-size:9pt} td.c{width:7mm;text-align:center} tr{break-inside:avoid}
    tr.d td{color:#666;text-decoration:line-through} tr.d td.c{text-decoration:none}
    thead{display:table-header-group}
  </style></head><body>
  <h1>${esc(opts.title)}</h1>
  <p>Lista bajada el ${esc(when)} · ${entries.length} entradas · ${guests.length} en listas. Tachá a mano al dar ingreso. Contiene DNI: romper al terminar.</p>
  <h2>Entradas</h2>
  <table><thead><tr><th></th><th>Nombre</th><th>DNI</th><th>Tipo</th></tr></thead><tbody>
  ${entries.map((e) => row([e.holderName, e.holderDni, e.typeName], e.status === 'usada')).join('')}
  </tbody></table>
  ${guests.length ? `<h2>Listas</h2><table><thead><tr><th></th><th>Nombre</th><th>DNI</th><th>De</th><th>Hasta</th></tr></thead><tbody>
  ${guests.map((g) => row([g.name, g.dni, g.promoterName ?? '', g.validUntil ?? ''], !!g.checkedInAt)).join('')}
  </tbody></table>` : ''}
  </body></html>`;
}

/** Abre el diálogo de impresión del navegador (o "Guardar como PDF"). */
export function printList(html: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
}
