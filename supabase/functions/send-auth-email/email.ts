const actions: Record<string, {subject: string; title: string; message: string; button: string; path: string}> = {
  signup: {subject:'Confirmá tu cuenta en Mala Costumbre',title:'Confirmá tu correo',message:'Para terminar de crear tu cuenta, confirmá este correo electrónico.',button:'Confirmar mi cuenta',path:'/login'},
  recovery: {subject:'Restablecé tu contraseña de Mala Costumbre',title:'Recuperá el acceso',message:'Recibimos una solicitud para cambiar tu contraseña. Usá este enlace para elegir una nueva.',button:'Crear nueva contraseña',path:'/restablecer'},
  invite: {subject:'Tu acceso a Mala Costumbre',title:'Configurá tu acceso',message:'Recibiste una invitación para crear tu cuenta. Elegí tu contraseña para ingresar.',button:'Configurar mi cuenta',path:'/restablecer'},
};
function escape(value: string) { return value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!)); }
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
  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${content.subject}</title></head><body style="margin-top:0;margin-right:0;margin-bottom:0;margin-left:0;background-color:#f5f3f8;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding-top:24px;padding-right:16px;padding-bottom:24px;padding-left:16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;"><tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding-top:32px;padding-right:24px;padding-bottom:32px;padding-left:24px;"><p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#70409a;">MALA COSTUMBRE</p><h1 style="font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:34px;color:#201329;">${content.title}</h1><p style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:25px;color:#403648;">${content.message}</p><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#70409a" style="background-color:#70409a;"><a href="${escape(url)}" style="display:block;padding-top:14px;padding-right:24px;padding-bottom:14px;padding-left:24px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:#ffffff;text-decoration:none;">${content.button}</a></td></tr></table><p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#64586d;">Si no solicitaste este correo, podés ignorarlo. No compartas este enlace: permite acceder a tu cuenta.</p><p style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:#64586d;">Si el enlace venció, solicitá uno nuevo desde la web.</p></td></tr></table></td></tr></table></body></html>`;
  return {subject:content.subject,html,text:`${content.title}\n\n${content.message}\n\n${content.button}: ${url}\n\nSi no lo solicitaste, ignorá este correo. No compartas el enlace.`};
}
