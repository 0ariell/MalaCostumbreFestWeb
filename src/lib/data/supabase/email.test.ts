import { describe,expect,it } from 'vitest';
import { buildAuthEmail } from '../../../../supabase/functions/send-auth-email/email';
import { hookSecrets } from '../../../../supabase/functions/send-auth-email/hook';
describe('Auth emails',()=>{
  it('keeps recovery redirects on the configured site and encodes the token',()=>{
    const message=buildAuthEmail('recovery','hash&redirect_to=evil','https://project.supabase.co','https://site.example.org/path');
    const url=new URL(message.text.split('Elegir contraseña nueva: ')[1].split('\n')[0]);
    expect(url.origin).toBe('https://project.supabase.co');
    expect(url.searchParams.get('redirect_to')).toBe('https://site.example.org/restablecer');
    expect(url.searchParams.get('token')).toBe('hash&redirect_to=evil');
  });
  it('builds a one-time magic link that returns to login',()=>{
    const message=buildAuthEmail('magiclink','magic-hash','https://project.supabase.co','https://site.example.org',{name:'Ana'});
    const url=new URL(message.text.split('Ingresar a mi cuenta: ')[1].split('\n')[0]);
    expect(url.searchParams.get('type')).toBe('magiclink');
    expect(url.searchParams.get('redirect_to')).toBe('https://site.example.org/login');
    expect(message.text).toContain('Ana, usá');
  });
  it('rejects missing tokens, unsupported actions and insecure URLs',()=>{
    expect(()=>buildAuthEmail('recovery','','https://p.supabase.co','https://s.example.org')).toThrow();
    expect(()=>buildAuthEmail('email_change','x','https://p.supabase.co','https://s.example.org')).toThrow();
    expect(()=>buildAuthEmail('signup','x','https://p.supabase.co','http://s.example.org')).toThrow();
  });
  it('accepts both hook secrets during a zero-downtime rotation',()=>{
    expect(hookSecrets('v1,whsec_new-secret | v1,whsec_old-secret')).toEqual(['new-secret','old-secret']);
  });
});
