import { mailButton, mailFrame, mailPaper, mailParagraph } from '../_shared/mail-design.ts';
const actions: Record<string, {subject: string; title: string; message: (hi: string) => string; button: string; path: string; note: string}> = {
  signup: {subject:'Confirmá tu cuenta en Mala Costumbre',title:'Confirmá tu mail.',message:(hi)=>`${hi ? `${hi}, falta` : 'Falta'} un paso: confirmá este mail para terminar de crear tu cuenta.`,button:'Confirmar mi cuenta',path:'/login',note:'Después ingresás con tu mail y tu contraseña. Tus entradas te llegan también por mail.'},
  recovery: {subject:'Cambiá tu contraseña de Mala Costumbre',title:'Nueva contraseña.',message:(hi)=>`${hi ? `${hi}, pediste` : 'Pediste'} cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.`,button:'Elegir contraseña nueva',path:'/restablecer',note:'El link vence en una hora. Si venció, pedí otro desde la web.'},
  invite: {subject:'Tu acceso a Mala Costumbre',title:'Configurá tu acceso.',message:(hi)=>`${hi ? `${hi}, te` : 'Te'} invitaron a crear tu cuenta. Elegí tu contraseña para ingresar.`,button:'Elegir mi contraseña',path:'/restablecer',note:'El link vence en 24 horas.'},
  magiclink: {subject:'Ingresá a Mala Costumbre',title:'Tu link para ingresar.',message:(hi)=>`${hi ? `${hi}, usá` : 'Usá'} este link para ingresar a tu cuenta sin contraseña.`,button:'Ingresar a mi cuenta',path:'/login',note:'El link se usa una sola vez. Si venció, pedí otro desde la web.'},
};
export function buildAuthEmail(action: string, tokenHash: string, projectUrl: string, siteUrl: string, opts: {name?: string; help?: boolean} = {}) {
  const content = actions[action];
  if (!content || !tokenHash) throw new Error('Tipo de correo no habilitado o enlace incompleto.');
  const project = new URL(projectUrl);
  const site = new URL(siteUrl);
  if (project.protocol !== 'https:' || site.protocol !== 'https:') throw new Error('Las URLs deben usar HTTPS.');
  const link = new URL('/auth/v1/verify',project.origin);
  link.searchParams.set('token',tokenHash);
  link.searchParams.set('type',action);
  link.searchParams.set('redirect_to',site.origin + content.path);
  const url = link.toString();
  const hi = (opts.name ?? '').trim().split(/\s+/)[0] ?? '';
  const message = content.message(hi);
  const html = mailFrame({subject:content.subject,title:content.title,preheader:message,intro:message,siteUrl,help:opts.help,
    content:mailPaper(mailButton(url,content.button)+`<div style="padding-top:22px;">${mailParagraph(content.note,true,true)}</div>`),
    footer:'Si no pediste este mail, ignoralo. No compartas el link: da acceso a tu cuenta.'});
  return {subject:content.subject,html,text:`${content.title}\n\n${message}\n\n${content.button}: ${url}\n\n${content.note}\n\nSi no lo pediste, ignorá este mail. No compartas el link.`};
}
