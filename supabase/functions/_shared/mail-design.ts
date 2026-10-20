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

/**
 * Gmail del iPhone en modo oscuro da vuelta todos los colores: el negro queda blanco y las letras claras, grises.
 * Arreglo conocido: los fondos van también como imagen (linear-gradient), que Gmail no toca, y el texto claro va
 * dentro de dos capas que, solo en Gmail (selector "u + .body"), vuelven a dar vuelta los colores.
 * No envolver imágenes (el logo o el QR quedarían invertidos) ni la placa blanca.
 */
export const BLACK_BG = 'background-color:#000000;background-image:linear-gradient(#000000,#000000);';
export function gmailKeep(html: string) {
  return `<div class="gmail-screen"><div class="gmail-difference">${html}</div></div>`;
}

export function mailParagraph(text: string, paper = false, small = false) {
  return `<p style="margin-top:0;margin-right:0;margin-bottom:16px;margin-left:0;font-family:${MAIL_FONT};font-size:${small ? 13 : 16}px;line-height:${small ? 21 : 25}px;color:${paper ? MAIL_COLORS.paperMuted : MAIL_COLORS.muted};">${escapeHtml(text)}</p>`;
}

interface Frame { subject: string; preheader: string; title: string; intro: string; content: string; footer: string; siteUrl: string }
export function mailFrame({ subject, preheader, title, intro, content, footer, siteUrl }: Frame) {
  const origin = mailOrigin(siteUrl);
  const logo = `${origin}/brand/logo-mala-costumbre.jpg`;
  return `<!DOCTYPE html><html lang="es-AR" dir="ltr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${escapeHtml(subject)}</title>
  <style>@font-face{font-family:Archivo;font-style:normal;font-weight:400 900;font-stretch:62% 125%;src:url('${origin}/fonts/archivo-es.woff2') format('woff2')}@media only screen and (max-width:480px){.mail-pad{padding-left:20px!important;padding-right:20px!important}.mail-title{font-size:44px!important;line-height:44px!important}.mail-logo{width:280px!important;max-width:100%!important}.ticket-name{font-size:28px!important;line-height:32px!important}}a:focus-visible{outline:2px solid #8b5cf6;outline-offset:4px}u + .body .gmail-screen{background:#000000;mix-blend-mode:screen}u + .body .gmail-difference{background:#000000;mix-blend-mode:difference}@media(prefers-color-scheme:dark){.mail-paper{background-color:#ffffff!important}.mail-paper-text{color:#15111c!important}}</style></head>
  <body class="body" style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;${BLACK_BG}">
  <div lang="es-AR" dir="ltr" style="display:none;font-size:1px;line-height:1px;color:#000000;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table lang="es-AR" dir="ltr" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="${BLACK_BG}"><tr><td align="center" bgcolor="#000000" style="${BLACK_BG}padding-top:12px;padding-right:12px;padding-bottom:24px;padding-left:12px;">
  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000" style="max-width:600px;${BLACK_BG}">
    <tr><td align="center" style="padding-top:12px;padding-right:24px;padding-bottom:10px;padding-left:24px;"><img class="mail-logo" src="${logo}" width="340" height="184" border="0" alt="Mala Costumbre by TTF" style="display:block;width:340px;max-width:100%;height:auto;color:#d6ccff;font-family:${MAIL_FONT};font-size:20px;"></td></tr>
    <tr><td class="mail-pad" align="center" style="padding-top:12px;padding-right:36px;padding-bottom:32px;padding-left:36px;">
      ${gmailKeep(`<h1 class="mail-title" style="margin-top:0;margin-right:0;margin-bottom:18px;margin-left:0;font-family:${MAIL_FONT};font-size:58px;line-height:56px;font-weight:900;font-stretch:62%;font-variation-settings:'wdth' 62,'wght' 900;letter-spacing:-1px;text-transform:uppercase;color:#f1edfa;">${escapeHtml(title)}</h1>
      <p style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;font-family:${MAIL_FONT};font-size:16px;line-height:25px;color:#b7aec7;">${escapeHtml(intro)}</p>`)}
    </td></tr>
    ${content}
    <tr><td class="mail-pad" style="padding-top:26px;padding-right:36px;padding-bottom:22px;padding-left:36px;">
      ${gmailKeep(`${mailParagraph(footer, false, true)}
      <p style="margin-top:24px;margin-right:0;margin-bottom:0;margin-left:0;border-top:1px solid #30263d;padding-top:18px;font-family:${MAIL_FONT};font-size:13px;line-height:21px;color:#b7aec7;"><a href="${origin}" style="font-family:${MAIL_FONT};font-size:13px;line-height:21px;color:#d6ccff;text-decoration:underline;">Mala Costumbre by TTF</a><br>La noche se nos hizo mala costumbre.</p>`)}
    </td></tr>
  </table><!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table></body></html>`;
}

export function mailPaper(content: string) {
  return `<tr><td class="mail-pad mail-paper" bgcolor="#ffffff" style="background-color:#ffffff;padding-top:30px;padding-right:32px;padding-bottom:30px;padding-left:32px;border-radius:18px;">${content}</td></tr>`;
}
