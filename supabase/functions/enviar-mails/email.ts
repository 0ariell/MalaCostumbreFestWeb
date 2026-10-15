export interface TicketMail {
  id: string;
  kind: 'compra' | 'recibida' | 'reenvio' | 'prueba';
  to: string;
  name: string | null;
  passes: { holder: string; type: string; vip: boolean; people: number; until: string | null; credit: number; token: string }[];
  event: { name: string; starts_at: string; venue: string; address: string; doors_open: string };
}

const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const STATIC_TOKEN = /^MC1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.S\.[0-9a-f]{12}$/i;

export function ticketLink(siteUrl: string, token: string) {
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || !STATIC_TOKEN.test(token)) throw new Error('URL o QR inválido.');
  // Fragmento: el QR no aparece en solicitudes HTTP, Referer ni logs del sitio.
  return `${site.origin}/qr#${token}`;
}

export function buildTicketEmail(mail: TicketMail, siteUrl: string) {
  const test = mail.kind === 'prueba';
  if (!test && !mail.passes.length) throw new Error('El correo no tiene entradas.');
  const subject = test ? 'Prueba de correo de Mala Costumbre' : mail.kind === 'recibida' ? 'Recibiste entradas para Mala Costumbre' : 'Tus entradas para Mala Costumbre';
  const date = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(mail.event.starts_at));
  const instruction = 'Mostrá el QR y tu DNI físico en la puerta. No necesitás registrarte ni tener una cuenta. Guardá el QR en tu celular antes de salir.';
  const notes = 'El QR es personal: no lo compartas. Si transferís la entrada, este QR deja de servir. Si repartís lugares, el grupo original queda con menos lugares.';
  const rows = mail.passes.map((p, i) => {
    const link = ticketLink(siteUrl, p.token);
    const people = `${p.people} ${p.people === 1 ? 'lugar' : 'lugares'}`;
    const until = p.until ? `Ingreso hasta las ${p.until} (hora argentina).` : '';
    const credit = p.credit > 0 ? `Saldo para la barra: ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(p.credit)}.` : '';
    return { text: `${p.holder} · ${p.type}${p.vip ? ' · VIP' : ''} · ${people}\n${until} ${credit}\nAbrir QR sin cuenta: ${link}`, html: `<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding-top:24px;padding-right:20px;padding-bottom:24px;padding-left:20px;border-top:1px solid #cccccc;">
      <h2 style="font-family:Arial,Helvetica,sans-serif;font-size:24px;line-height:30px;color:#111111;">${escape(p.holder)}</h2>
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#333333;">${escape(p.type)}${p.vip ? ' · VIP' : ''} · ${people}</p>
      <img src="cid:qr-${i}" width="240" height="240" border="0" alt="QR para ${people} a nombre de ${escape(p.holder)}" style="display:block;max-width:100%;height:auto;">
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#333333;">${escape(until)} ${escape(credit)}</p>
      <p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#111111;"><a href="${escape(link)}" style="color:#111111;">Abrir este QR sin cuenta</a></p></td></tr>` };
  });
  const intro = test ? 'El envío de correo está conectado. Este mail de prueba no es una entrada.' : instruction;
  return { subject, text: `${subject}\n\n${mail.event.name}\n${date} · ${mail.event.venue}\n${mail.event.address}\n${mail.event.doors_open ? `Puertas: ${mail.event.doors_open} (hora argentina).\n` : ''}\n${intro}\n\n${rows.map(r => r.text).join('\n\n')}\n\n${test ? '' : notes}`,
    html: `<!DOCTYPE html><html lang="es-AR" dir="ltr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${subject}</title></head>
    <body style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;background-color:#000000;"><table lang="es-AR" dir="ltr" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding-top:24px;padding-right:16px;padding-bottom:24px;padding-left:16px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding-top:24px;padding-right:20px;padding-bottom:24px;padding-left:20px;">
    <h1 style="font-family:Arial,Helvetica,sans-serif;font-size:28px;line-height:34px;color:#111111;">${subject}</h1>
    <p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#333333;">${escape(mail.event.name)}<br>${escape(date)} · ${escape(mail.event.venue)}<br>${escape(mail.event.address)}${mail.event.doors_open ? `<br>Puertas: ${escape(mail.event.doors_open)} (hora argentina)` : ''}</p>
    <p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#111111;">${intro}</p></td></tr>${rows.map(r => r.html).join('')}
    ${test ? '' : `<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding-top:16px;padding-right:20px;padding-bottom:24px;padding-left:20px;"><p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#333333;">${notes}</p></td></tr>`}</table></td></tr></table></body></html>` };
}

export function retryMinutes(attempts: number, status: number, retryAfter: string | null = null): number | null {
  if (status >= 400 && status < 500 && ![401, 403, 408, 409, 429].includes(status)) return null;
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  const after = Number.isFinite(seconds) ? seconds / 60 : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 60000 : 0;
  return Math.min(60, Math.max(1, 2 ** Math.min(Math.max(attempts - 1, 0), 6), Math.ceil(after || 0)));
}
