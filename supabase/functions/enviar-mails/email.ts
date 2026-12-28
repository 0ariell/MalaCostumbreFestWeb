import { escapeHtml as escape, mailButton, mailFrame, mailPaper, mailParagraph, mailOrigin, MAIL_FONT, gmailKeep } from '../_shared/mail-design.ts';
export interface TicketMail {
  id: string;
  kind: 'compra' | 'recibida' | 'reenvio' | 'prueba' | 'recordatorio' | 'equipo' | 'vispera' | NoticeKind;
  to: string;
  name: string | null;
  passes: { holder: string; type: string; vip: boolean; extra?: ExtraKind | null; /** Base anterior a la decisión 023. */ bus?: boolean; kind?: string; detail?: string; people: number; until: string | null; credit: number; token: string }[];
  event: { name: string; starts_at: string; venue: string; address: string; doors_open: string };
  reminder?: { title: string; detail: string; remind_at: string };
  invite?: { role: string; has_account: boolean };
  order?: { id?: string; code: string; total: number; items: string | null; reserved_until?: string; paid?: number; balance?: number; balance_due_at?: string | null; stage?: 'sena' | 'saldo' | 'completa'; coupon?: string | null; pay_method?: string | null; alias?: string | null; holder?: string | null; bank?: string | null; cbu?: string | null };
  regret?: { code: string; status: 'pendiente' | 'resuelto' | 'rechazado'; note: string | null; in_term: boolean; order: string | null };
}

type NoticeKind = 'transferencia' | 'vencida' | 'devolucion' | 'arrepentimiento' | 'arrepentimiento_resuelto';
const NOTICE_KINDS: string[] = ['transferencia', 'vencida', 'devolucion', 'arrepentimiento', 'arrepentimiento_resuelto'];
const money = (n: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n);
const when = (iso: string) => new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(iso));

const PASS_LABEL: Record<string, string> = { mesa: 'MESA VIP', vip: 'VOUCHER VIP', barra: 'ENTRADA + CONSUMO' };
/** Adicionales (decisión 023): dónde se muestra cada QR. Mismas clases que src/lib/domain/extraText.ts (una prueba compara `use`). */
type ExtraKind = 'bus' | 'estacionamiento' | 'retiro';
export const EXTRA: Record<ExtraKind, { label: string; use: string }> = {
  bus: { label: 'BUS', use: 'al subir al bus' },
  estacionamiento: { label: 'ESTACIONAMIENTO', use: 'al entrar con el auto' },
  retiro: { label: 'PARA RETIRAR', use: 'al retirarlo' },
};
const kindOf = (p: { extra?: ExtraKind | null; bus?: boolean }): ExtraKind | null => p.extra ?? (p.bus ? 'bus' : null);
function passLabel(p: { kind?: string; vip: boolean; extra?: ExtraKind | null; bus?: boolean }, i: number) { const k = kindOf(p); return `${k ? EXTRA[k].label : PASS_LABEL[p.kind ?? ''] ?? (p.vip ? 'VIP' : 'ENTRADA')} ${i + 1}`; }
function dataTable(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">${rows.map(([k, v]) => `<tr><td class="mail-paper-text" style="padding:8px 0;border-bottom:1px solid #e7e2ef;font-family:${MAIL_FONT};font-size:14px;line-height:20px;color:#62596f;white-space:nowrap;">${escape(k)}</td><td class="mail-paper-text" align="right" style="padding:8px 0 8px 12px;border-bottom:1px solid #e7e2ef;font-family:${MAIL_FONT};font-size:16px;line-height:22px;font-weight:700;color:#15111c;word-break:break-word;">${escape(v)}</td></tr>`).join('')}</table>`;
}

/** Avisos sin QR: transferencia pendiente, reserva vencida, devolución y arrepentimiento. Mismo diseño que las entradas. */
function buildNoticeEmail(mail: TicketMail, siteUrl: string) {
  const origin = mailOrigin(siteUrl);
  const hi = mail.name?.trim().split(/\s+/)[0];
  const o = mail.order;
  const r = mail.regret;
  const rows: [string, string][] = [];
  if (o?.items) rows.push(['Compra', o.items]);
  if (o?.code) rows.push(['Código', o.code]);
  let subject: string, title: string, intro: string, body: string[] = [], button: [string, string] | null = null;
  switch (mail.kind) {
    case 'transferencia':
      if (!o) throw new Error('Falta la compra.');
      subject = 'Te guardamos el lugar · transferí para confirmar'; title = 'Falta la transferencia.';
      intro = `${hi ? `${hi}, te` : 'Te'} guardamos el lugar. Transferí el total y te mandamos las entradas apenas la confirmemos.`;
      rows.push(['Total a transferir', money(o.total)]);
      if (o.alias) rows.push(['Alias', o.alias]);
      if (o.cbu) rows.push(['CBU', o.cbu]);
      if (o.holder) rows.push(['Titular', o.holder]);
      if (o.bank) rows.push(['Banco', o.bank]);
      body = [`Poné el código ${o.code} en el concepto de la transferencia.`, o.reserved_until ? `Tenés tiempo hasta el ${when(o.reserved_until)} (hora argentina). Si no llega, la reserva se cancela y el lugar se libera.` : 'Si no llega a tiempo, la reserva se cancela y el lugar se libera.'];
      button = [`${origin}/mi-cuenta`, 'Ver mi compra'];
      break;
    case 'vencida':
      if (!o) throw new Error('Falta la compra.');
      subject = 'Tu reserva venció · Mala Costumbre'; title = 'Tu reserva venció.';
      intro = `${hi ? `${hi}, no` : 'No'} recibimos el pago a tiempo, así que liberamos el lugar.`;
      body = ['Si todavía querés ir, podés comprar de nuevo mientras haya lugar.', 'Si ya transferiste y te llegó este mail, respondenos con el comprobante.'];
      button = [`${origin}/#entradas`, 'Comprar de nuevo'];
      break;
    case 'devolucion':
      if (!o) throw new Error('Falta la compra.');
      subject = 'Te devolvimos el dinero · Mala Costumbre'; title = 'Devolución hecha.';
      intro = `${hi ? `${hi}, te` : 'Te'} devolvimos ${money(o.total)} de tu compra. Las entradas de esa compra quedaron anuladas.`;
      body = ['Si pagaste con Mercado Pago, el dinero vuelve al mismo medio. Según tu banco puede tardar unos días hábiles en verse.'];
      break;
    case 'arrepentimiento':
      if (!r) throw new Error('Falta el pedido.');
      subject = `Recibimos tu pedido de arrepentimiento · ${r.code}`; title = 'Pedido recibido.';
      intro = `${hi ? `${hi}, recibimos` : 'Recibimos'} tu pedido para cancelar la compra. Lo revisamos y te avisamos por este medio.`;
      rows.length = 0; rows.push(['Número de pedido', r.code]); if (r.order) rows.push(['Compra', r.order]);
      body = [r.in_term ? 'Lo pediste dentro del plazo legal.' : 'Lo pediste fuera del plazo de 10 días o a menos de 24 horas de la fiesta: lo vamos a revisar igual.', 'Guardá este número por cualquier consulta.'];
      break;
    case 'arrepentimiento_resuelto':
      if (!r) throw new Error('Falta el pedido.');
      subject = `Tu pedido ${r.code} fue ${r.status === 'resuelto' ? 'aceptado' : 'revisado'}`; title = r.status === 'resuelto' ? 'Pedido aceptado.' : 'Pedido revisado.';
      intro = r.status === 'resuelto' ? `${hi ? `${hi}, aceptamos` : 'Aceptamos'} tu arrepentimiento. Las entradas quedan anuladas y la devolución se procesa al mismo medio de pago.` : `${hi ? `${hi}, revisamos` : 'Revisamos'} tu pedido y no pudimos aceptarlo. Tus entradas siguen válidas.`;
      rows.length = 0; rows.push(['Número de pedido', r.code]);
      if (r.note) body = [`Nota del equipo: ${r.note}`];
      break;
    default: throw new Error('Tipo de correo no habilitado.');
  }
  const table = rows.length ? dataTable(rows) : '';
  const content = mailPaper(table + body.map((b) => mailParagraph(b, true)).join('') + (button ? `<div style="padding-top:8px;">${mailButton(button[0], button[1])}</div>` : ''));
  const footer = 'Si tenés dudas, respondé este mail.';
  return {
    subject,
    text: `${title}\n\n${intro}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${body.join('\n')}${button ? `\n\n${button[1]}: ${button[0]}` : ''}`,
    html: mailFrame({ subject, title, preheader: intro, intro, siteUrl, content, footer }),
  };
}

// QR que va en el mail: el de siempre (MC1, fijo) o el firmado por el servidor (MC2, F7.2).
export const STATIC_TOKEN = /^(MC1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.S\.[0-9a-f]{12}|MC2\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}\.[A-Za-z0-9_-]{86})$/i;

const ROLE_LABELS: Record<string, string> = {
  rrpp: 'Pública',
  organizador: 'Organizador',
  puerta: 'Puerta',
  barra: 'Barra',
  owner: 'Dueño',
  invitado: 'Invitado',
};
export const roleName = (r?: string) => (r && ROLE_LABELS[r]) || r || 'Equipo';

export function ticketLink(siteUrl: string, token: string) {
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || !STATIC_TOKEN.test(token)) throw new Error('URL o QR inválido.');
  // Fragmento: el QR no aparece en solicitudes HTTP, Referer ni logs del sitio.
  return `${site.origin}/qr#${token}`;
}

const AR_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
/** Día de la noche: antes de las 8 de la mañana es la noche anterior. */
const nightOf = (iso: string) => new Date(new Date(iso).getTime() - 8 * 3600e3);

export function buildTicketEmail(mail: TicketMail, siteUrl: string, now = new Date()) {
  if (NOTICE_KINDS.includes(mail.kind)) return buildNoticeEmail(mail, siteUrl);
  const test = mail.kind === 'prueba';
  const reminder = mail.kind === 'recordatorio';
  const team = mail.kind === 'equipo';
  if (!test && !reminder && !team && !mail.passes.length) throw new Error('El correo no tiene entradas.');

  // Recordatorio a compradores: sale desde el mediodía anterior, pero uno demorado puede salir el mismo día.
  const eve = mail.kind === 'vispera';
  const today = AR_DAY.format(now) === AR_DAY.format(nightOf(mail.event.starts_at));
  const hasAccount = !!mail.invite?.has_account;
  const role = roleName(mail.invite?.role);
  // Invitado: alguien de afuera (dueño del lugar, socio, sponsor) que solo mira datos de UNA fecha. No es "el equipo"
  // ni tiene "herramientas": se le dice qué va a ver, que es solo para mirar y que use este mismo mail.
  const guest = team && mail.invite?.role === 'invitado';
  const guestWhat = 'Vas a ver solo los datos de esta fecha que el dueño te habilite (ventas, ingreso, barra o compradores). Es solo para mirar: no podés vender, cobrar ni cambiar nada.';
  const guestEmpty = 'Si al entrar no ves ningún dato, es porque todavía no te lo habilitaron: avisale a quien te invitó.';
  const o = mail.kind === 'compra' ? mail.order : undefined;
  const hasMesa = mail.passes.some((p) => p.kind === 'mesa');
  const hasVip = mail.passes.some((p) => p.vip);
  // Adicionales (decisión 023): no son entradas. Si la compra es solo de adicionales, el mail no habla de entrar.
  const kinds = mail.passes.map(kindOf);
  const onlyExtras = kinds.length > 0 && kinds.every(Boolean);
  const uses = [...new Set(kinds.filter((k): k is ExtraKind => !!k).map((k) => EXTRA[k].use))].join(' y ');
  const what = hasMesa ? 'mesa' : hasVip ? 'lugar en el VIP' : mail.passes.length > 1 || mail.passes.some((p) => p.people > 1) ? 'entradas' : 'entrada';
  const compra = o?.stage === 'sena'
    ? { subject: `Seña confirmada: tu ${hasMesa ? 'mesa' : 'reserva'} en Mala Costumbre`, title: hasMesa ? 'Mesa reservada.' : 'Reserva confirmada.', intro: `Recibimos tu seña de ${money(o.paid ?? 0)}. Te falta pagar ${money(o.balance ?? 0)}${o.balance_due_at ? ` antes del ${when(o.balance_due_at)}` : ''}.` }
    : o?.stage === 'saldo'
      ? { subject: `Pago completo: tu ${hasMesa ? 'mesa' : 'reserva'} en Mala Costumbre`, title: 'Todo pago.', intro: `Recibimos el saldo. Tu ${hasMesa ? 'mesa' : 'reserva'} está paga completa${mail.passes.some((p) => p.credit > 0) ? ' y el consumo ya está habilitado' : ''}.` }
      : { subject: hasMesa ? 'Tu mesa en Mala Costumbre' : hasVip ? 'Tu VIP en Mala Costumbre' : 'Tus entradas para Mala Costumbre', title: hasMesa ? 'Tu mesa está lista.' : hasVip ? 'Estás en el VIP.' : 'Estás adentro.', intro: `Tu compra está confirmada. Acá ${what === 'entrada' ? 'está tu QR' : 'están tus QR'} para entrar.` };
  const variants = {
    compra: !onlyExtras && uses && !o?.stage?.startsWith('s') ? { ...compra, intro: `Tu compra está confirmada. Acá están tus QR: el de la entrada va en la puerta y los demás, ${uses}.` } : onlyExtras ? { subject: 'Tu compra en Mala Costumbre', title: 'Ya es tuyo.', intro: `Tu compra está confirmada. Mostrá el QR ${uses}: no es una entrada a la fiesta.` } : compra,
    recibida: onlyExtras ? { subject: 'Te pasaron algo para Mala Costumbre', title: 'Ya es tuyo.', intro: `Está a tu nombre. Mostrá el QR ${uses}: no es una entrada a la fiesta.` } : { subject: 'Recibiste entradas para Mala Costumbre', title: 'Tenés tu lugar.', intro: 'Te pasaron entradas para Mala Costumbre. Estos QR están a tu nombre.' },
    reenvio: { subject: 'Tu QR de Mala Costumbre, de nuevo', title: 'Acá está tu QR.', intro: `Guardalo en tu celular para tenerlo a mano ${onlyExtras ? uses : 'en la puerta'}.` },
    prueba: { subject: 'Prueba de correo de Mala Costumbre', title: 'Correo conectado.', intro: 'El envío funciona. Este mail de prueba no es una entrada y no incluye un QR de acceso.' },
    vispera: { subject: `${today ? 'Hoy' : 'Mañana'} es ${mail.event.name}: tus QR`, title: today ? 'Es esta noche.' : 'Mañana es la noche.', intro: onlyExtras ? `Acá tenés de nuevo tu QR: mostralo ${uses}. No es una entrada a la fiesta.` : 'Acá tenés de nuevo tus QR, con la dirección y el horario. Guardalos en el celular antes de salir: en la puerta puede haber poca señal.' },
    recordatorio: { subject: `Recordatorio: ${mail.reminder?.title ?? mail.event.name}`, title: mail.reminder?.title ?? 'Recordatorio del evento', intro: 'Este aviso fue programado desde el centro de operación.' },
    equipo: guest ? {
      subject: `Te invitaron a ver los datos de ${mail.event.name}`,
      title: 'Te invitaron a mirar.',
      intro: hasAccount ? 'Ya podés ver los datos de esta fecha de Mala Costumbre.' : 'Te invitaron a ver los datos de esta fecha de Mala Costumbre.',
    } : {
      subject: hasAccount ? 'Ya tenés acceso al equipo de Mala Costumbre' : 'Te sumaron al equipo de Mala Costumbre',
      title: hasAccount ? 'Ya tenés acceso.' : 'Te sumaron al equipo.',
      intro: hasAccount
        ? `Ahora sos ${role} en Mala Costumbre.`
        : `Te sumaron al equipo de Mala Costumbre como ${role}.`,
    },
  };
  const { subject, title, intro } = variants[mail.kind as keyof typeof variants];
  // "La noche": antes de las 8 de la mañana es la noche anterior (como en la web: la fiesta del vie 27 que arranca el sáb 01:15).
  const date = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' }).format(nightOf(mail.event.starts_at));
  // En el recordatorio, un dato sin cargar ("a confirmar") se saca en vez de mostrarse; el horario de inicio va siempre.
  const known = (v: string) => (eve && /confirmar/i.test(v) ? '' : v);
  const address = known(mail.event.address), doors = known(mail.event.doors_open);
  const starts = eve ? `Empieza a las ${new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(mail.event.starts_at))}` : '';
  const instruction = onlyExtras ? `Mostrá el QR y tu DNI físico ${uses}. Para entrar a la fiesta necesitás tu entrada aparte. No necesitás registrarte ni tener una cuenta.` : 'Mostrá el QR y tu DNI físico en la puerta. No necesitás registrarte ni tener una cuenta. Guardá el QR en tu celular antes de salir.';
  const notes = 'El QR es personal: no lo compartas. Si transferís la entrada, este QR deja de servir. Si repartís lugares, el grupo original queda con menos lugares.';
  const eventText = `${mail.event.name}\n${date} · ${mail.event.venue}\n${address}${starts ? `\n${starts}.` : ''}${doors ? `\nPuertas: ${doors} (hora argentina).` : ''}`;
  const event = `<tr><td class="mail-pad" style="padding:0 32px 24px;font-family:${MAIL_FONT};color:#f1edfa;">${gmailKeep(`<p style="margin:0 0 6px;font-family:${MAIL_FONT};font-size:18px;line-height:26px;font-weight:700;color:#f1edfa;">${escape(mail.event.name)}</p><p style="margin:0;font-family:${MAIL_FONT};font-size:15px;line-height:24px;color:#b7aec7;">${escape(date)} · ${escape(mail.event.venue)}${address ? `<br>${escape(address)}` : ''}${starts ? `<br>${escape(starts)}` : ''}${doors ? `<br>Puertas: ${escape(doors)} (hora argentina)` : ''}</p>`)}</td></tr>`;

  const rows = (test || reminder || team ? [] : mail.passes).map((p, i) => {
    const link = ticketLink(siteUrl, p.token);
    const unit = kinds[i] === 'retiro' ? (p.people === 1 ? 'unidad' : 'unidades') : p.people === 1 ? 'lugar' : 'lugares';
    const people = `${p.people} ${unit}`;
    const until = p.until ? `Ingreso hasta las ${p.until} (hora argentina).` : '';
    const credit = p.credit > 0 ? `${p.kind === 'mesa' ? 'Consumo de la mesa' : 'Saldo para la barra'}: ${money(p.credit)}. Lo usan mostrando este mismo QR.` : o?.stage === 'sena' && p.vip ? 'El consumo incluido se habilita cuando pagás el saldo.' : '';
    const group = kinds[i] ? `Este QR se usa ${EXTRA[kinds[i]!].use}: en la puerta de la fiesta mostrá el de tu entrada.${p.people > 1 ? ` Vale por los ${p.people} que compraste, juntos o de a partes.` : ''}` : p.people > 1 ? 'Este QR cubre a tu grupo. En la puerta decís cuántas personas entran. Si llegan por separado, repartí los lugares desde Mis entradas.' : '';
    return {
      text: `${p.holder} · ${p.type}${p.vip ? ' · VIP' : ''} · ${people}\n${until} ${credit}\n${group}\nAbrir QR sin cuenta: ${link}`,
      html: mailPaper(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top"><p class="mail-paper-text" style="margin:0 0 6px;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;">${escape(passLabel(p, i))}</p><h2 class="ticket-name mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:32px;line-height:36px;font-weight:800;color:#15111c;">${escape(p.holder)}</h2><p class="mail-paper-text" style="margin:8px 0 0;font-family:${MAIL_FONT};font-size:16px;line-height:24px;color:#62596f;">${escape(p.type)}${p.detail?.trim() ? ` · ${escape(p.detail.trim())}` : ''}</p></td><td align="right" valign="top" style="padding-left:16px;"><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:36px;line-height:40px;font-weight:800;color:#15111c;">${p.people}</p><p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;">${unit}</p></td></tr></table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:22px 0;"><img src="cid:qr-${i}" width="240" height="240" border="0" alt="QR para ${people} a nombre de ${escape(p.holder)}" style="display:block;width:240px;max-width:100%;height:auto;"></td></tr></table>
        ${until ? mailParagraph(until, true) : ''}${credit ? mailParagraph(credit, true) : ''}
        ${mailButton(link, 'Abrir mi QR')}
        <div style="padding-top:16px;">${mailParagraph(group || 'También tenés el QR adjunto como imagen para guardarlo sin conexión.', true, true)}</div>`)+`<tr><td height="16" style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>`,
    };
  });

  const origin = mailOrigin(siteUrl);
  const actionUrl = hasAccount
    ? `${origin}/login?next=%2Fpanel`
    : `${origin}/registro?next=%2Fpanel`;
  const actionLabel = hasAccount ? (guest ? 'Ver los datos' : 'Ingresar al panel') : 'Crear mi cuenta';

  const firstName = mail.name?.trim().split(/\s+/)[0];
  const teamHtml = team ? mailPaper(`
    <p class="mail-paper-text" style="margin:0 0 12px;font-family:${MAIL_FONT};font-size:16px;line-height:24px;font-weight:700;color:#15111c;">${escape(firstName ? `Hola, ${firstName}.` : '¡Hola!')}</p>
    ${mailParagraph(guest
      ? (hasAccount ? `Entrá con tu mail y tu contraseña de siempre. ${guestWhat}` : `Para entrar, creá tu cuenta con este mismo mail (con otro mail no vas a ver nada). ${guestWhat}`)
      : hasAccount
      ? `Ya podés entrar al panel con tu mail y tu contraseña de siempre. Vas a ver las herramientas de ${role}.`
      : 'Para entrar, creá tu cuenta con este mismo mail. Apenas la confirmes, el panel se abre solo con las herramientas de tu rol.', true)}
    ${guest ? mailParagraph(guestEmpty, true, true) : ''}
    <div style="padding:8px 0 20px;">
      ${mailButton(actionUrl, actionLabel)}
    </div>
    <p class="mail-paper-text" style="margin:0 0 16px;font-family:${MAIL_FONT};font-size:13px;line-height:20px;color:#62596f;word-break:break-all;">
      Si el botón no anda, copiá este link:<br>
      <a href="${escape(actionUrl)}" style="color:#15111c;text-decoration:underline;">${escape(actionUrl)}</a>
    </p>
  `) : '';

  const teamText = team ? [
    subject,
    '',
    eventText,
    '',
    intro,
    '',
    guest
      ? (hasAccount ? `Entrá con tu mail y tu contraseña de siempre. ${guestWhat}` : `Para entrar, creá tu cuenta con este mismo mail (con otro mail no vas a ver nada). ${guestWhat}`)
      : hasAccount
      ? `Ya podés entrar al panel con tu mail y tu contraseña de siempre.`
      : 'Para entrar, creá tu cuenta con este mismo mail. Apenas la confirmes, el panel se abre solo con las herramientas de tu rol.',
    ...(guest ? ['', guestEmpty] : []),
    '',
    `${actionLabel}: ${actionUrl}`,
    '',
    'Por seguridad, nunca te vamos a pedir tu contraseña por correo.',
  ].join('\n') : '';

  const reminderDetail = reminder ? (mail.reminder?.detail?.trim() || 'Revisá esta tarea antes del evento.') : '';
  const preheader = team
    ? (guest ? (hasAccount ? 'Ya podés ver los datos de esta fecha. Es solo para mirar.' : 'Creá tu cuenta con este mismo mail para ver los datos de esta fecha.')
      : hasAccount ? `Acceso activado como ${role} en Mala Costumbre.` : `Te sumaron al equipo como ${role}. Creá tu cuenta para ingresar.`)
    : reminder ? reminderDetail : test ? intro : 'Tu QR y tu DNI físico: todo lo que necesitás en la puerta.';
  const footer = team
    ? 'Nunca te vamos a pedir tu contraseña por mail ni por mensaje.'
    : reminder ? 'Recordatorio programado por el equipo de Mala Costumbre.' : test ? 'Prueba solicitada desde el panel de Mala Costumbre.' : `${instruction} ${notes}`;

  const summary: [string, string][] = !o ? [] : [
    ...(o.items ? [['Compra', o.items] as [string, string]] : []),
    ['Código', o.code],
    ...(o.coupon ? [['Cupón', o.coupon] as [string, string]] : []),
    [o.stage === 'completa' ? 'Total pagado' : 'Pagaste', money(o.paid ?? o.total)],
    ...(o.stage !== 'completa' ? [['Total', money(o.total)] as [string, string]] : []),
    ...((o.balance ?? 0) > 0 ? [['Falta pagar', money(o.balance!)] as [string, string]] : []),
    ...((o.balance ?? 0) > 0 && o.balance_due_at ? [['Vence', when(o.balance_due_at)] as [string, string]] : []),
  ];
  const summaryHtml = summary.length ? mailPaper(dataTable(summary) + ((o!.balance ?? 0) > 0
    ? mailParagraph('El QR ya sirve para entrar. Si el saldo no se paga a tiempo, la reserva se cancela y la seña no se reintegra, salvo cuando la ley diga lo contrario.', true, true) + mailButton(`${mailOrigin(siteUrl)}/mi-cuenta`, 'Pagar el saldo')
    : '')) + `<tr><td height="16" style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr>` : '';
  const content = event + summaryHtml + (team ? teamHtml : rows.map(r => r.html).join('') + (test ? mailPaper(mailParagraph('Los mails de compra, entrada recibida y reenvío incluyen los QR vigentes de cada entrada.', true)) : reminder ? mailPaper(mailParagraph(reminderDetail, true)) : ''));

  return { subject,
    text: team ? teamText : `${subject}\n\n${eventText}\n\n${intro}\n${summary.map(([k, v]) => `${k}: ${v}`).join('\n')}${summary.length ? '\n' : ''}${reminder ? reminderDetail : test ? '' : instruction}\n\n${rows.map(r => r.text).join('\n\n')}\n\n${test || reminder ? '' : notes}`,
    html: mailFrame({ subject, title, preheader, intro, siteUrl, content, footer }),
  };
}

export function retryMinutes(attempts: number, status: number, retryAfter: string | null = null): number | null {
  if (status >= 400 && status < 500 && ![401, 403, 408, 409, 429].includes(status)) return null;
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  const after = Number.isFinite(seconds) ? seconds / 60 : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 60000 : 0;
  return Math.min(60, Math.max(1, 2 ** Math.min(Math.max(attempts - 1, 0), 6), Math.ceil(after || 0)));
}
