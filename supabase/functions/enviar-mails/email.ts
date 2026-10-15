import { escapeHtml as escape, mailButton, mailFrame, mailPaper, mailParagraph, MAIL_FONT } from '../_shared/mail-design.ts';
export interface TicketMail {
  id: string;
  kind: 'compra' | 'recibida' | 'reenvio' | 'prueba' | 'recordatorio';
  to: string;
  name: string | null;
  passes: { holder: string; type: string; vip: boolean; people: number; until: string | null; credit: number; token: string }[];
  event: { name: string; starts_at: string; venue: string; address: string; doors_open: string };
  reminder?: { title: string; detail: string; remind_at: string };
}

export const STATIC_TOKEN = /^MC1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.S\.[0-9a-f]{12}$/i;

export function ticketLink(siteUrl: string, token: string) {
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || !STATIC_TOKEN.test(token)) throw new Error('URL o QR inválido.');
  // Fragmento: el QR no aparece en solicitudes HTTP, Referer ni logs del sitio.
  return `${site.origin}/qr#${token}`;
}

export function buildTicketEmail(mail: TicketMail, siteUrl: string) {
  const test = mail.kind === 'prueba';
  const reminder = mail.kind === 'recordatorio';
  if (!test && !reminder && !mail.passes.length) throw new Error('El correo no tiene entradas.');
  const variants = {
    compra: { subject: 'Tus entradas para Mala Costumbre', title: 'Estás adentro.', intro: 'Tu compra está confirmada. Acá están tus QR para entrar.' },
    recibida: { subject: 'Recibiste entradas para Mala Costumbre', title: 'Tenés tu lugar.', intro: 'Te pasaron entradas para Mala Costumbre. Estos QR están a tu nombre.' },
    reenvio: { subject: 'Tu QR de Mala Costumbre, de nuevo', title: 'Acá está tu QR.', intro: 'Guardalo en tu celular para tenerlo a mano en la puerta.' },
    prueba: { subject: 'Prueba de correo de Mala Costumbre', title: 'Correo conectado.', intro: 'El envío funciona. Este mail de prueba no es una entrada y no incluye un QR de acceso.' },
    recordatorio: { subject: `Recordatorio: ${mail.reminder?.title ?? mail.event.name}`, title: mail.reminder?.title ?? 'Recordatorio del evento', intro: 'Este aviso fue programado desde el centro de operación.' },
  };
  const { subject, title, intro } = variants[mail.kind];
  const date = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(mail.event.starts_at));
  const instruction = 'Mostrá el QR y tu DNI físico en la puerta. No necesitás registrarte ni tener una cuenta. Guardá el QR en tu celular antes de salir.';
  const notes = 'El QR es personal: no lo compartas. Si transferís la entrada, este QR deja de servir. Si repartís lugares, el grupo original queda con menos lugares.';
  const eventText = `${mail.event.name}\n${date} · ${mail.event.venue}\n${mail.event.address}${mail.event.doors_open ? `\nPuertas: ${mail.event.doors_open} (hora argentina).` : ''}`;
  const event = `<tr><td class="mail-pad" style="padding:0 32px 24px;font-family:${MAIL_FONT};color:#f1edfa;"><p style="margin:0 0 6px;font-size:18px;line-height:26px;font-weight:700;">${escape(mail.event.name)}</p><p style="margin:0;font-size:15px;line-height:24px;color:#b7aec7;">${escape(date)} · ${escape(mail.event.venue)}${mail.event.address ? `<br>${escape(mail.event.address)}` : ''}${mail.event.doors_open ? `<br>Puertas: ${escape(mail.event.doors_open)} (hora argentina)` : ''}</p></td></tr>`;
  const rows = (test || reminder ? [] : mail.passes).map((p, i) => {
    const link = ticketLink(siteUrl, p.token);
    const people = `${p.people} ${p.people === 1 ? 'lugar' : 'lugares'}`;
    const until = p.until ? `Ingreso hasta las ${p.until} (hora argentina).` : '';
    const credit = p.credit > 0 ? `Saldo para la barra: ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(p.credit)}.` : '';
    const group = p.people > 1 ? 'Este QR cubre a tu grupo. En la puerta decís cuántas personas entran. Si llegan por separado, repartí los lugares desde Mis entradas.' : '';
    return {
      text: `${p.holder} · ${p.type}${p.vip ? ' · VIP' : ''} · ${people}\n${until} ${credit}\n${group}\nAbrir QR sin cuenta: ${link}`,
      html: mailPaper(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top"><p class="mail-paper-text" style="margin:0 0 6px;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;">ENTRADA ${i + 1}${p.vip ? ' · VIP' : ''}</p><h2 class="ticket-name mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:32px;line-height:36px;font-weight:800;color:#15111c;">${escape(p.holder)}</h2><p class="mail-paper-text" style="margin:8px 0 0;font-family:${MAIL_FONT};font-size:16px;line-height:24px;color:#62596f;">${escape(p.type)}</p></td><td align="right" valign="top" style="padding-left:16px;"><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:36px;line-height:40px;font-weight:800;color:#15111c;">${p.people}</p><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;">${p.people === 1 ? 'lugar' : 'lugares'}</p></td></tr></table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:22px 0;"><img src="cid:qr-${i}" width="240" height="240" border="0" alt="QR para ${people} a nombre de ${escape(p.holder)}" style="display:block;width:240px;max-width:100%;height:auto;"></td></tr></table>
        ${until ? mailParagraph(until, true) : ''}${credit ? mailParagraph(credit, true) : ''}
        ${mailButton(link, 'Abrir mi QR')}
        <div style="padding-top:16px;">${mailParagraph(group || 'También tenés el QR adjunto como imagen para guardarlo sin conexión.', true, true)}</div>`)+`<tr><td height="16" style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>`,
    };
  });
  const reminderDetail = reminder ? (mail.reminder?.detail?.trim() || 'Revisá esta tarea antes del evento.') : '';
  return { subject,
    text: `${subject}\n\n${eventText}\n\n${intro}\n${reminder ? reminderDetail : test ? '' : instruction}\n\n${rows.map(r => r.text).join('\n\n')}\n\n${test || reminder ? '' : notes}`,
    html: mailFrame({ subject, title, preheader: reminder ? reminderDetail : test ? intro : 'Tu QR y tu DNI físico: todo lo que necesitás en la puerta.', intro, siteUrl,
      content: event + rows.map(r => r.html).join('') + (test ? mailPaper(mailParagraph('Los mails de compra, entrada recibida y reenvío incluyen los QR vigentes de cada entrada.', true)) : reminder ? mailPaper(mailParagraph(reminderDetail, true)) : ''),
      footer: reminder ? 'Recordatorio programado por el equipo de Mala Costumbre.' : test ? 'Prueba solicitada desde el panel de Mala Costumbre.' : `${instruction} ${notes}` }),
  };
}

export function retryMinutes(attempts: number, status: number, retryAfter: string | null = null): number | null {
  if (status >= 400 && status < 500 && ![401, 403, 408, 409, 429].includes(status)) return null;
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  const after = Number.isFinite(seconds) ? seconds / 60 : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 60000 : 0;
  return Math.min(60, Math.max(1, 2 ** Math.min(Math.max(attempts - 1, 0), 6), Math.ceil(after || 0)));
}
