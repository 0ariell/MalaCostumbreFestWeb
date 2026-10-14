/** Sistema de correo de Mala Costumbre. Tablas e inline CSS para Gmail/Outlook. */
export const MAIL_COLORS = { black: '#000000', ink: '#f1edfa', muted: '#b7aec7', chrome: '#d6ccff', white: '#ffffff', paperInk: '#15111c', paperMuted: '#62596f', line: '#30263d' } as const;
export const MAIL_FONT = "'Archivo','Helvetica Neue',Arial,Helvetica,sans-serif";
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function mailOrigin(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('El sitio de correo debe usar HTTPS.');
  return url.origin;
}

export function mailButton(url: string, label: string, tone: 'dark' | 'light' = 'dark') {
  const bg = tone === 'dark' ? MAIL_COLORS.paperInk : MAIL_COLORS.chrome;
  const ink = tone === 'dark' ? MAIL_COLORS.white : MAIL_COLORS.paperInk;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${bg}" style="background-color:${bg};border-radius:999px;mso-padding-alt:16px 22px;">
    <a href="${escapeHtml(url)}" style="display:block;padding-top:16px;padding-right:22px;padding-bottom:16px;padding-left:22px;border-radius:999px;font-family:${MAIL_FONT};font-size:16px;line-height:22px;font-weight:700;color:${ink};text-decoration:none;text-align:center;">${escapeHtml(label)}</a>
  </td></tr></table>`;
}

export function mailParagraph(text: string, paper = false, small = false) {
  return `<p style="margin-top:0;margin-right:0;margin-bottom:16px;margin-left:0;font-family:${MAIL_FONT};font-size:${small ? 13 : 16}px;line-height:${small ? 21 : 25}px;color:${paper ? MAIL_COLORS.paperMuted : MAIL_COLORS.muted};">${escapeHtml(text)}</p>`;
}

interface Frame { subject: string; preheader: string; title: string; intro: string; content: string; footer: string; siteUrl: string; help?: boolean }
export function mailFrame({ subject, preheader, title, intro, content, footer, siteUrl, help = false }: Frame) {
  const origin = mailOrigin(siteUrl);
  const logo = `${origin}/brand/logo-mala-costumbre.jpg`;
  return `<!DOCTYPE html><html lang="es-AR" dir="ltr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title>
  <style>@font-face{font-family:Archivo;font-style:normal;font-weight:400 900;font-stretch:62% 125%;src:url('${origin}/fonts/archivo-es.woff2') format('woff2')}@media only screen and (max-width:480px){.mail-pad{padding-left:20px!important;padding-right:20px!important}.mail-title{font-size:44px!important;line-height:44px!important}.mail-logo{width:280px!important;max-width:100%!important}.ticket-name{font-size:28px!important;line-height:32px!important}}a:focus-visible{outline:2px solid #8b5cf6;outline-offset:4px}@media(prefers-color-scheme:dark){.mail-paper{background-color:#ffffff!important}.mail-paper-text{color:#15111c!important}}</style></head>
  <body style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;background-color:#000000;">
  <div lang="es-AR" dir="ltr" style="display:none;font-size:1px;line-height:1px;color:#000000;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table lang="es-AR" dir="ltr" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="background-color:#000000;"><tr><td align="center" style="padding-top:12px;padding-right:12px;padding-bottom:24px;padding-left:12px;">
  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="max-width:600px;background-color:#000000;">
    <tr><td align="center" style="padding-top:12px;padding-right:24px;padding-bottom:10px;padding-left:24px;"><img class="mail-logo" src="${logo}" width="340" height="184" border="0" alt="Mala Costumbre by TTF" style="display:block;width:340px;max-width:100%;height:auto;color:#d6ccff;font-family:${MAIL_FONT};font-size:20px;"></td></tr>
    <tr><td class="mail-pad" align="center" style="padding-top:12px;padding-right:36px;padding-bottom:32px;padding-left:36px;">
      <h1 class="mail-title" style="margin-top:0;margin-right:0;margin-bottom:18px;margin-left:0;font-family:${MAIL_FONT};font-size:58px;line-height:56px;font-weight:900;font-stretch:62%;font-variation-settings:'wdth' 62,'wght' 900;letter-spacing:-1px;text-transform:uppercase;color:#f1edfa;">${escapeHtml(title)}</h1>
      <p style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;font-family:${MAIL_FONT};font-size:16px;line-height:25px;color:#b7aec7;">${escapeHtml(intro)}</p>
    </td></tr>
    ${content}
    <tr><td class="mail-pad" style="padding-top:26px;padding-right:36px;padding-bottom:22px;padding-left:36px;">
      ${mailParagraph(footer, false, true)}
      ${help ? mailParagraph('¿Dudas? Respondé este mail y te contestamos.', false, true) : ''}
      <p style="margin-top:24px;margin-right:0;margin-bottom:0;margin-left:0;border-top:1px solid #30263d;padding-top:18px;font-family:${MAIL_FONT};font-size:13px;line-height:21px;color:#b7aec7;"><a href="${origin}" style="font-family:${MAIL_FONT};font-size:13px;line-height:21px;color:#d6ccff;text-decoration:underline;">Mala Costumbre by TTF</a> · Mayores de 18, con DNI físico.<br>
      <a href="${origin}/terminos" style="color:#b7aec7;text-decoration:underline;">Términos</a> · <a href="${origin}/privacidad" style="color:#b7aec7;text-decoration:underline;">Privacidad</a> · <a href="${origin}/arrepentimiento" style="color:#b7aec7;text-decoration:underline;">Botón de arrepentimiento</a></p>
    </td></tr>
  </table><!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table></body></html>`;
}

export function mailPaper(content: string) {
  return `<tr><td class="mail-pad mail-paper" bgcolor="#ffffff" style="background-color:#ffffff;padding-top:30px;padding-right:32px;padding-bottom:30px;padding-left:32px;border-radius:18px;">${content}</td></tr>`;
}

/** Ficha de datos sobre negro (cuándo, dónde, código…): etiqueta chica arriba, dato grande abajo. */
export function mailFacts(rows: [string, string][]) {
  const cells = rows.filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:12px 0;border-top:1px solid ${MAIL_COLORS.line};font-family:${MAIL_FONT};"><p style="margin:0;font-size:12px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:${MAIL_COLORS.muted};">${escapeHtml(k)}</p><p style="margin:2px 0 0;font-size:17px;line-height:25px;font-weight:700;color:${MAIL_COLORS.ink};">${escapeHtml(v)}</p></td></tr>`).join('');
  return `<tr><td class="mail-pad" style="padding:0 36px 24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${cells}</table></td></tr>`;
}

/** Dato que hay que copiar o no perderse (alias, código): grande, en la placa blanca. */
export function mailBig(label: string, value: string) {
  return `<p class="mail-paper-text" style="margin:0;font-family:${MAIL_FONT};font-size:12px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:${MAIL_COLORS.paperMuted};">${escapeHtml(label)}</p><p class="mail-paper-text" style="margin:2px 0 16px;font-family:${MAIL_FONT};font-size:26px;line-height:32px;font-weight:800;color:${MAIL_COLORS.paperInk};word-break:break-all;">${escapeHtml(value)}</p>`;
}

/** Plata como en la web: $30.000 (sin espacio ni decimales). */
export const mailMoney = (n: number) => `$${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(n))}`;
