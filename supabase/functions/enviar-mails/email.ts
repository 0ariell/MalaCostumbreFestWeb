import { escapeHtml as escape, mailBig, mailButton, mailFacts, mailFrame, mailMoney, mailPaper, mailParagraph, MAIL_FONT } from '../_shared/mail-design.ts';

type Kind = 'compra' | 'recibida' | 'reenvio' | 'prueba' | 'transferencia' | 'vencida' | 'devolucion' | 'arrepentimiento' | 'arrepentimiento_resuelto' | 'equipo';
export interface TicketMail {
  id: string;
  kind: Kind;
  to: string;
  name: string | null;
  passes: { holder: string; type: string; vip: boolean; people: number; until: string | null; credit: number; token: string }[];
  event: { name: string; starts_at: string; venue: string; address: string; doors_open: string };
  order?: { id?: string; code: string; total: number; items?: string | null; reserved_until?: string; alias?: string | null; holder?: string | null; bank?: string | null; cbu?: string | null };
  regret?: { code: string; status: 'pendiente' | 'resuelto' | 'rechazado'; note: string | null; in_term: boolean; order: string | null };
  invite?: { role: string; has_account: boolean };
}

export const STATIC_TOKEN = /^MC1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.S\.[0-9a-f]{12}$/i;

export function ticketLink(siteUrl: string, token: string) {
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || !STATIC_TOKEN.test(token)) throw new Error('URL o QR inválido.');
  // Fragmento: el QR no aparece en solicitudes HTTP, Referer ni logs del sitio.
  return `${site.origin}/qr#${token}`;
}

const AR = 'America/Argentina/Buenos_Aires';
const fmtDate = (iso: string) => new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: AR }).format(new Date(iso));
const fmtUntil = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: AR }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day}/${p.month} a las ${p.hour}:${p.minute}`;
};
const ROLE: Record<string, string> = { owner: 'dueño', organizador: 'organizador de públicas', rrpp: 'pública', puerta: 'puerta', barra: 'barra' };
const first = (name: string | null) => (name ? name.trim().split(/\s+/)[0] : '');

const INSTRUCTION = 'Mostrá el QR y tu DNI físico en la puerta. No necesitás cuenta. Guardalo en el celular antes de salir.';
const NOTES = 'El QR es personal: no lo compartas. Si pasás la entrada a otra persona, este QR deja de servir.';

/** Cada mail que manda la fiesta: misma estructura (título, intro, contenido) y el mismo diseño. */
export function buildTicketEmail(mail: TicketMail, siteUrl: string, opts: { help?: boolean } = {}) {
  const site = new URL(siteUrl).origin;
  const withQr = ['compra', 'recibida', 'reenvio'].includes(mail.kind);
  if (withQr && !mail.passes.length) throw new Error('El correo no tiene entradas.');
  const date = fmtDate(mail.event.starts_at);
  const eventFacts = mailFacts([
    ['Cuándo', `${date[0].toUpperCase()}${date.slice(1)}`],
    ['Dónde', [mail.event.venue, mail.event.address].filter(Boolean).join(', ')],
    ['Puertas', mail.event.doors_open ? `${mail.event.doors_open} (hora argentina)` : ''],
  ]);
  const eventText = `${mail.event.name}: ${date}, ${mail.event.venue}${mail.event.address ? `, ${mail.event.address}` : ''}${mail.event.doors_open ? `. Puertas: ${mail.event.doors_open}.` : '.'}`;
  const hi = first(mail.name);
  const o = mail.order;

  let subject = '', title = '', intro = '', preheader = '', footer = '', content = '', text = '';
  switch (mail.kind) {
    case 'compra':
    case 'recibida':
    case 'reenvio': {
      ({ subject, title, intro } = {
        compra: { subject: 'Tus entradas para Mala Costumbre', title: 'Estás adentro.', intro: `${hi ? `${hi}, tu` : 'Tu'} compra está confirmada. Acá están tus QR para entrar.` },
        recibida: { subject: 'Te pasaron entradas para Mala Costumbre', title: 'Tenés tu lugar.', intro: `${hi ? `${hi}, te` : 'Te'} pasaron entradas para Mala Costumbre. El QR de abajo está a tu nombre.` },
        reenvio: { subject: 'Tu QR de Mala Costumbre, de nuevo', title: 'Acá está tu QR.', intro: 'Te lo mandamos otra vez. Guardalo en el celular para tenerlo a mano en la puerta.' },
      }[mail.kind]);
      preheader = 'Tu QR y tu DNI físico: es todo lo que necesitás en la puerta.';
      const rows = mail.passes.map((p, i) => {
        const link = ticketLink(siteUrl, p.token);
        const people = `${p.people} ${p.people === 1 ? 'lugar' : 'lugares'}`;
        const until = p.until ? `Ingreso hasta las ${p.until} (hora argentina).` : '';
        const credit = p.credit > 0 ? `${mailMoney(p.credit)} de saldo para la barra${p.people > 1 ? ', compartido entre todos' : ''}.` : '';
        const group = p.people > 1 ? `Este QR hace entrar a ${p.people}: en la puerta decís cuántos entran y pueden llegar de a partes. Si alguien llega por su cuenta, creá tu cuenta en la web con este mismo mail y repartí los lugares desde Mis entradas: cada uno recibe su QR.` : '';
        return {
          text: `${p.holder} · ${p.type}${p.vip ? ' · VIP' : ''} · ${people}\n${[until, credit].filter(Boolean).join(' ')}\n${group}\nAbrir el QR: ${link}`,
          html: mailPaper(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top"><p class="mail-paper-text" style="margin:0 0 6px;font-family:${MAIL_FONT};font-size:12px;line-height:18px;letter-spacing:1px;color:#62596f;">${mail.passes.length > 1 ? `ENTRADA ${i + 1} DE ${mail.passes.length}` : 'TU ENTRADA'}${p.vip ? ' · VIP' : ''}</p><h2 class="ticket-name mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:32px;line-height:36px;font-weight:800;color:#15111c;">${escape(p.holder)}</h2><p class="mail-paper-text" style="margin:8px 0 0;font-family:${MAIL_FONT};font-size:16px;line-height:24px;color:#62596f;">${escape(p.type)}</p></td><td align="right" valign="top" style="padding-left:16px;"><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:36px;line-height:40px;font-weight:800;color:#15111c;">${p.people}</p><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;">${p.people === 1 ? 'lugar' : 'lugares'}</p></td></tr></table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:22px 0 18px;"><img src="cid:qr-${i}" width="240" height="240" border="0" alt="QR para ${escape(people)} a nombre de ${escape(p.holder)}" style="display:block;width:240px;max-width:100%;height:auto;"></td></tr></table>
            ${until ? mailParagraph(until, true) : ''}${credit ? mailParagraph(credit, true) : ''}
            ${mailButton(link, 'Abrir mi QR en el celular')}
            <div style="padding-top:16px;">${mailParagraph(group || 'También va adjunto como imagen, para tenerlo sin conexión.', true, true)}</div>`) + `<tr><td height="16" style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>`,
        };
      });
      content = eventFacts + rows.map((r) => r.html).join('');
      footer = `${INSTRUCTION} ${NOTES}`;
      text = `${intro}\n${INSTRUCTION}\n\n${eventText}\n\n${rows.map((r) => r.text).join('\n\n')}\n\n${NOTES}`;
      break;
    }
    case 'transferencia': {
      if (!o?.alias) throw new Error('Falta el alias de la transferencia.');
      subject = `Tu reserva ${o.code}: transferí ${mailMoney(o.total)}`;
      title = 'Te guardamos el lugar.';
      intro = `${hi ? `${hi}, para` : 'Para'} confirmar tu compra, transferí el total al alias de abajo y poné el código en el concepto.`;
      preheader = `Alias ${o.alias} · ${mailMoney(o.total)} · código ${o.code}${o.reserved_until ? ` · hasta el ${fmtUntil(o.reserved_until)}` : ''}`;
      content = mailPaper(mailBig('Monto exacto', mailMoney(o.total)) + mailBig('Alias', o.alias) + mailBig('Concepto (código de tu compra)', o.code)
        + (o.holder ? mailParagraph(`Titular: ${o.holder}${o.bank ? ` · ${o.bank}` : ''}${o.cbu ? ` · CBU ${o.cbu}` : ''}`, true) : '')
        + (o.items ? mailParagraph(`Tu compra: ${o.items}.`, true) : '')
        + (o.reserved_until ? mailParagraph(`Tenés tiempo hasta el ${fmtUntil(o.reserved_until)}. Después, el lugar se libera.`, true) : '')
        + mailButton(o.id ? `${site}/checkout?orden=${encodeURIComponent(o.id)}&estado=transferencia` : `${site}/mi-cuenta`, 'Ya transferí: avisar')) + `<tr><td height="24" style="height:24px;font-size:1px;">&nbsp;</td></tr>` + eventFacts;
      footer = 'Cuando confirmamos la transferencia te llega otro mail con tus QR. Si transferís un monto distinto o sin el código, puede demorar.';
      text = `${intro}\n\nMonto: ${mailMoney(o.total)}\nAlias: ${o.alias}\nConcepto: ${o.code}\n${o.holder ? `Titular: ${o.holder}\n` : ''}${o.reserved_until ? `Hasta el ${fmtUntil(o.reserved_until)}.\n` : ''}\nAvisá que transferiste: ${o.id ? `${site}/checkout?orden=${encodeURIComponent(o.id)}&estado=transferencia` : `${site}/mi-cuenta`}\n\n${footer}`;
      break;
    }
    case 'vencida': {
      subject = `Tu reserva ${o?.code ?? ''} venció`.trim();
      title = 'Se liberó tu lugar.';
      intro = `${hi ? `${hi}, no` : 'No'} pudimos confirmar tu transferencia a tiempo, así que la reserva${o?.items ? ` (${o.items})` : ''} se canceló y el lugar volvió a la venta.`;
      preheader = 'Si ya transferiste, respondé este mail con el comprobante.';
      content = mailPaper(mailParagraph('Si ya transferiste, respondé este mail con el comprobante y el código de la compra: lo revisamos a mano. Si todavía querés ir, podés volver a comprar.', true) + mailButton(`${site}/#entradas`, 'Volver a comprar'));
      footer = `Código de la compra: ${o?.code ?? '—'}.`;
      text = `${intro}\n\nSi ya transferiste, respondé este mail con el comprobante. Para volver a comprar: ${site}/#entradas\n\n${footer}`;
      break;
    }
    case 'devolucion': {
      subject = `Te devolvimos ${o ? mailMoney(o.total) : 'tu compra'}`;
      title = 'Devolución hecha.';
      intro = `${hi ? `${hi}, te` : 'Te'} devolvimos ${o ? mailMoney(o.total) : 'el total'}${o?.items ? ` de tu compra (${o.items})` : ''} por el mismo medio de pago.`;
      preheader = 'Las entradas de esa compra ya no sirven para entrar.';
      content = mailPaper(mailParagraph('Las entradas y los QR de esa compra quedaron anulados. Con tarjeta, la devolución puede tardar uno o dos resúmenes en verse.', true));
      footer = `Código de la compra: ${o?.code ?? '—'}.`;
      text = `${intro}\n\nLas entradas de esa compra quedaron anuladas. Con tarjeta puede tardar uno o dos resúmenes.\n\n${footer}`;
      break;
    }
    case 'arrepentimiento':
    case 'arrepentimiento_resuelto': {
      const r = mail.regret;
      if (!r) throw new Error('Falta el pedido.');
      if (mail.kind === 'arrepentimiento') {
        subject = `Recibimos tu pedido de arrepentimiento ${r.code}`;
        title = 'Pedido recibido.';
        intro = `${hi ? `${hi}, recibimos` : 'Recibimos'} tu pedido para cancelar la compra. Lo revisamos y te escribimos a este mail.`;
        content = mailPaper(mailBig('Código del pedido', r.code) + mailParagraph(r.in_term ? 'Lo pediste dentro del plazo legal. Si corresponde, anulamos la entrada y te devolvemos el total por el mismo medio de pago.' : 'Lo pediste fuera del plazo de 10 días o con menos de 24 horas para la fiesta. Igual lo revisamos y te respondemos.', true));
      } else {
        const ok = r.status === 'resuelto';
        subject = ok ? `Tu pedido ${r.code} está resuelto` : `Respuesta a tu pedido ${r.code}`;
        title = ok ? 'Pedido resuelto.' : 'Revisamos tu pedido.';
        intro = ok ? 'Aceptamos tu pedido de arrepentimiento.' : 'No pudimos aceptar tu pedido de arrepentimiento.';
        content = mailPaper(mailBig('Código del pedido', r.code) + (r.note ? mailParagraph(r.note, true) : mailParagraph(ok ? 'Si había un pago, la devolución sale por el mismo medio.' : 'Si tenés dudas, respondé este mail.', true)));
      }
      preheader = `Pedido ${r.code}`;
      footer = 'Este mail responde a un pedido hecho con el botón de arrepentimiento de la web.';
      text = `${intro}\n\nCódigo del pedido: ${r.code}${r.note ? `\n\n${r.note}` : ''}\n\n${footer}`;
      break;
    }
    case 'equipo': {
      const inv = mail.invite;
      const role = ROLE[inv?.role ?? ''] ?? 'equipo';
      subject = `Te sumaron al equipo de Mala Costumbre (${role})`;
      title = 'Sos del equipo.';
      intro = `${hi ? `${hi}, te` : 'Te'} sumaron al equipo de Mala Costumbre como ${role}.`;
      preheader = inv?.has_account ? 'Ya podés entrar con tu cuenta.' : 'Creá tu cuenta con este mismo mail para entrar.';
      const path = inv?.role === 'puerta' ? '/staff/puerta' : inv?.role === 'barra' ? '/staff/barra' : '/panel';
      content = mailPaper(mailParagraph(inv?.has_account ? 'Ya tenés el acceso activo: entrá con tu cuenta de siempre.' : 'Creá tu cuenta en la web con este mismo mail. El acceso se activa solo al registrarte.', true)
        + mailButton(inv?.has_account ? `${site}/login?next=${encodeURIComponent(path)}` : `${site}/registro?next=${encodeURIComponent(path)}`, inv?.has_account ? 'Entrar' : 'Crear mi cuenta'));
      footer = 'Si no esperabas este mail, ignoralo: sin cuenta con este mail no se activa nada.';
      text = `${intro}\n\n${inv?.has_account ? `Entrá: ${site}/login` : `Creá tu cuenta con este mail: ${site}/registro`}\n\n${footer}`;
      break;
    }
    case 'prueba': {
      subject = 'Prueba de correo de Mala Costumbre';
      title = 'Correo conectado.';
      intro = 'El envío funciona. Este mail de prueba no es una entrada y no incluye un QR de acceso.';
      preheader = intro;
      content = mailPaper(mailParagraph('Así se ven los mails que reciben compradores y equipo: compra, entradas recibidas, transferencia, reserva vencida, devolución, arrepentimiento e invitación al equipo.', true));
      footer = 'Prueba pedida desde el panel de Mala Costumbre.';
      text = `${intro}\n\n${footer}`;
      break;
    }
  }
  return { subject, text, html: mailFrame({ subject, title, preheader, intro, siteUrl, content, footer, help: opts.help }) };
}

export function retryMinutes(attempts: number, status: number, retryAfter: string | null = null): number | null {
  if (status >= 400 && status < 500 && ![401, 403, 408, 409, 429].includes(status)) return null;
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  const after = Number.isFinite(seconds) ? seconds / 60 : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 60000 : 0;
  return Math.min(60, Math.max(1, 2 ** Math.min(Math.max(attempts - 1, 0), 6), Math.ceil(after || 0)));
}
