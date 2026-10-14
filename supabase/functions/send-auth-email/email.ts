import { mailButton, mailFrame, mailPaper, mailParagraph } from '../_shared/mail-design.ts';
const actions: Record<string, {subject: string; title: string; message: string; button: string; path: string}> = {
  signup: {subject:'Confirmá tu cuenta en Mala Costumbre',title:'Confirmá tu correo',message:'Para terminar de crear tu cuenta, confirmá este correo electrónico.',button:'Confirmar mi cuenta',path:'/login'},
  recovery: {subject:'Restablecé tu contraseña de Mala Costumbre',title:'Recuperá el acceso',message:'Recibimos una solicitud para cambiar tu contraseña. Usá este enlace para elegir una nueva.',button:'Crear nueva contraseña',path:'/restablecer'},
  invite: {subject:'Tu acceso a Mala Costumbre',title:'Configurá tu acceso',message:'Recibiste una invitación para crear tu cuenta. Elegí tu contraseña para ingresar.',button:'Configurar mi cuenta',path:'/restablecer'},
};
export function buildAuthEmail(action: string, tokenHash: string, projectUrl: string, siteUrl: string) {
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
  const html = mailFrame({subject:content.subject, title:content.title, preheader:content.message, intro:content.message, siteUrl,
    content: mailPaper(mailButton(url, content.button) + `<div style="padding-top:22px;">${mailParagraph('Si el enlace venció, solicitá uno nuevo desde la web.', true, true)}</div>`),
    footer:'Si no solicitaste este correo, podés ignorarlo. No compartas este enlace: permite acceder a tu cuenta.'});
  return {subject:content.subject,html,text:`${content.title}\n\n${content.message}\n\n${content.button}: ${url}\n\nSi no lo solicitaste, ignorá este correo. No compartas el enlace.`};
}
