import { MAIL_FONT, mailButton, mailFrame, mailPaper, mailParagraph } from '../_shared/mail-design.ts';

type EmailChangeRecipient = 'current' | 'new';

export interface AuthEmailOptions {
  name?: string;
  help?: boolean;
  redirectTo?: string;
  emailChangeRecipient?: EmailChangeRecipient;
  allowedRedirectOrigins?: string[];
  /** Código de un solo uso, para ingresar o comprar sin contraseña. */
  code?: string;
  /** La persona lo pidió desde una pantalla que espera el código: el mail es solo el código, sin link. */
  codeOnly?: boolean;
}

interface LinkAction {
  subject: string;
  title: string;
  message: (hi: string, recipient?: EmailChangeRecipient) => string;
  button: string;
  path: string;
  note: string;
}

interface NotificationAction {
  subject: string;
  title: string;
  message: (hi: string) => string;
  note: string;
}

const linkActions: Record<string, LinkAction> = {
  signup: { subject: 'Confirmá tu cuenta en Mala Costumbre', title: 'Confirmá tu mail.', message: (hi) => `${hi ? `${hi}, falta` : 'Falta'} un paso: confirmá este mail para terminar de crear tu cuenta.`, button: 'Confirmar mi cuenta', path: '/login', note: 'Después ingresás con tu mail y tu contraseña. Tus entradas te llegan también por mail.' },
  recovery: { subject: 'Cambiá tu contraseña de Mala Costumbre', title: 'Nueva contraseña.', message: (hi) => `${hi ? `${hi}, pediste` : 'Pediste'} cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.`, button: 'Elegir contraseña nueva', path: '/restablecer', note: 'El link vence en una hora. Si venció, pedí otro desde la web.' },
  invite: { subject: 'Tu acceso a Mala Costumbre', title: 'Configurá tu acceso.', message: (hi) => `${hi ? `${hi}, te` : 'Te'} invitaron a crear tu cuenta. Elegí tu contraseña para ingresar.`, button: 'Elegir mi contraseña', path: '/restablecer', note: 'El link vence en 24 horas.' },
  magiclink: { subject: 'Ingresá a Mala Costumbre', title: 'Tu link para ingresar.', message: (hi) => `${hi ? `${hi}, usá` : 'Usá'} este link para ingresar a tu cuenta sin contraseña.`, button: 'Ingresar a mi cuenta', path: '/login', note: 'El link se usa una sola vez. Si venció, pedí otro desde la web.' },
  email_change: { subject: 'Confirmá el cambio de mail · Mala Costumbre', title: 'Cambio de mail.', message: (hi, recipient) => recipient === 'current' ? `${hi ? `${hi}, confirmá` : 'Confirmá'} que querés cambiar el mail de tu cuenta.` : `${hi ? `${hi}, confirmá` : 'Confirmá'} este mail para terminar de actualizar tu cuenta.`, button: 'Confirmar cambio de mail', path: '/mi-cuenta', note: 'Si no pediste este cambio, ignorá el mail y escribinos.' },
  email: { subject: 'Confirmá tu mail en Mala Costumbre', title: 'Confirmá tu mail.', message: (hi) => `${hi ? `${hi}, confirmá` : 'Confirmá'} este mail para continuar.`, button: 'Confirmar mi mail', path: '/login', note: 'El link es de un solo uso.' },
  reauthentication: { subject: 'Confirmá que sos vos · Mala Costumbre', title: 'Confirmá tu identidad.', message: (hi) => `${hi ? `${hi}, necesitamos` : 'Necesitamos'} confirmar que sos vos para continuar.`, button: 'Confirmar identidad', path: '/login', note: 'El link es de un solo uso y vence pronto.' },
};

const notificationActions: Record<string, NotificationAction> = {
  password_changed_notification: { subject: 'Se cambió tu contraseña · Mala Costumbre', title: 'Contraseña actualizada.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} cambió la contraseña de tu cuenta.`, note: 'Si no fuiste vos, recuperá el acceso desde la web y escribinos.' },
  email_changed_notification: { subject: 'Se cambió el mail de tu cuenta · Mala Costumbre', title: 'Mail actualizado.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} cambió el mail de tu cuenta.`, note: 'Si no fuiste vos, escribinos cuanto antes.' },
  phone_changed_notification: { subject: 'Se cambió el celular de tu cuenta · Mala Costumbre', title: 'Celular actualizado.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} cambió el celular de tu cuenta.`, note: 'Si no fuiste vos, revisá la seguridad de tu cuenta.' },
  identity_linked_notification: { subject: 'Se vinculó un acceso a tu cuenta · Mala Costumbre', title: 'Acceso vinculado.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} vinculó un nuevo acceso a tu cuenta.`, note: 'Si no reconocés este cambio, escribinos.' },
  identity_unlinked_notification: { subject: 'Se desvinculó un acceso de tu cuenta · Mala Costumbre', title: 'Acceso desvinculado.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} desvinculó un acceso de tu cuenta.`, note: 'Si no reconocés este cambio, escribinos.' },
  mfa_factor_enrolled_notification: { subject: 'Se agregó una verificación a tu cuenta · Mala Costumbre', title: 'Verificación agregada.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} agregó una verificación de seguridad a tu cuenta.`, note: 'Si no fuiste vos, escribinos.' },
  mfa_factor_unenrolled_notification: { subject: 'Se quitó una verificación de tu cuenta · Mala Costumbre', title: 'Verificación quitada.', message: (hi) => `${hi ? `${hi}, se` : 'Se'} quitó una verificación de seguridad de tu cuenta.`, note: 'Si no fuiste vos, escribinos cuanto antes.' },
};

export const AUTH_EMAIL_ACTIONS = [...Object.keys(linkActions), ...Object.keys(notificationActions)] as const;

function siteOrigin(siteUrl: string) {
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || site.username || site.password) throw new Error('El sitio de correo debe usar HTTPS.');
  return site.origin;
}

function safeRedirect(action: string, siteUrl: string, redirectTo?: string, allowedRedirectOrigins: string[] = []) {
  const origin = siteOrigin(siteUrl);
  const fallback = linkActions[action]?.path || '/mi-cuenta';
  const target = new URL(redirectTo || `${origin}${fallback}`, origin);
  const allowed = new Set([origin, ...allowedRedirectOrigins.map((value) => new URL(value).origin)]);
  if (!allowed.has(target.origin) || target.username || target.password) throw new Error('La redirección del correo no pertenece a un origen permitido.');
  return target.toString();
}

function firstName(value?: string) { return (value || '').trim().split(/\s+/)[0] || ''; }

function notificationContent(action: string, name: string, siteUrl: string) {
  const content = notificationActions[action];
  if (!content) throw new Error('Tipo de correo no habilitado.');
  const message = content.message(name);
  return {
    subject: content.subject,
    html: mailFrame({ subject: content.subject, title: content.title, preheader: message, intro: message, siteUrl, content: mailPaper(mailParagraph(content.note, true) + `<div style="padding-top:8px;">${mailButton(`${siteOrigin(siteUrl)}/mi-cuenta`, 'Abrir mi cuenta', 'light')}</div>`), footer: 'Si no pediste este cambio, no compartas tus datos y escribinos.' }),
    text: `${content.title}\n\n${message}\n\n${content.note}\n\nAbrir mi cuenta: ${siteOrigin(siteUrl)}/mi-cuenta`,
  };
}

/**
 * ¿El mail es solo el código? Lo dice el pedido (la web pone `codigo=1`), no la cuenta: si alguien registró antes ese mail con una
 * contraseña suya, un link la dejaría sirviendo; el código no (la web la cambia al confirmarlo). La web no manda links para ingresar.
 */
export function wantsCodeOnly(action: string, redirectTo?: string) {
  if (action === 'magiclink') return true;
  try { return action === 'signup' && new URL(redirectTo ?? '').searchParams.get('codigo') === '1'; } catch { return false; }
}
/** El código primero en el asunto: se lee en la notificación, sin abrir el mail ni salir de la compra. */
function codeContent(code: string, name: string, siteUrl: string, help?: boolean) {
  const subject = `${code} es tu código de Mala Costumbre`;
  const title = 'Tu código.';
  const message = `${name ? `${name}, escribilo` : 'Escribilo'} en la pantalla donde lo pediste para seguir.`;
  const note = 'Sirve una sola vez y vence en menos de una hora. Nadie de Mala Costumbre te lo va a pedir: no lo compartas.';
  const box = `<p class="mail-paper-text" style="margin:0;padding:8px 0 4px;text-align:center;font-family:${MAIL_FONT};font-size:44px;line-height:52px;font-weight:800;letter-spacing:6px;color:#15111c;">${code}</p>`;
  return {
    subject,
    html: mailFrame({ subject, title, preheader: message, intro: message, siteUrl, help, content: mailPaper(box + `<div style="padding-top:14px;">${mailParagraph(note, true, true)}</div>`), footer: 'Si no lo pediste, ignorá este mail: sin el código nadie puede entrar.' }),
    text: `${title}\n\n${code}\n\n${message}\n\n${note}\n\nSi no lo pediste, ignorá este mail.`,
  };
}

export function buildAuthEmail(action: string, tokenHash: string, projectUrl: string, siteUrl: string, opts: AuthEmailOptions = {}) {
  const project = new URL(projectUrl);
  if (project.protocol !== 'https:' || project.username || project.password) throw new Error('El proyecto de correo debe usar HTTPS.');
  if (notificationActions[action]) return notificationContent(action, firstName(opts.name), siteUrl);
  const content = linkActions[action];
  if (!content || !tokenHash) throw new Error('Tipo de correo no habilitado o enlace incompleto.');
  const code = /^\d{6,10}$/.test(opts.code ?? '') ? opts.code! : '';
  if (code && opts.codeOnly) return codeContent(code, firstName(opts.name), siteUrl, opts.help);
  const redirect = safeRedirect(action, siteUrl, opts.redirectTo, opts.allowedRedirectOrigins);
  const link = new URL('/auth/v1/verify', project.origin);
  link.searchParams.set('token', tokenHash);
  link.searchParams.set('type', action);
  link.searchParams.set('redirect_to', redirect);
  const url = link.toString();
  const message = content.message(firstName(opts.name), opts.emailChangeRecipient);
  const html = mailFrame({ subject: content.subject, title: content.title, preheader: message, intro: message, siteUrl, help: opts.help, content: mailPaper(mailButton(url, content.button) + `<div style="padding-top:22px;">${mailParagraph(content.note, true, true)}${code ? mailParagraph(`Si la pantalla te pide un código, es ${code}.`, true, true) : ''}</div>`), footer: 'Si no pediste este mail, ignoralo. No compartas el link: da acceso a tu cuenta.' });
  return { subject: content.subject, html, text: `${content.title}\n\n${message}\n\n${content.button}: ${url}\n\n${content.note}${code ? `\n\nSi la pantalla te pide un código, es ${code}.` : ''}\n\nSi no lo pediste, ignorá este mail. No compartas el link.` };
}
