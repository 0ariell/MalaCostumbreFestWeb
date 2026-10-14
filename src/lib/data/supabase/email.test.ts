import { describe,expect,it } from 'vitest';
import { buildAuthEmail } from '../../../../supabase/functions/send-auth-email/email';
describe('Auth emails',()=>{
  it('keeps recovery redirects on the configured site and encodes the token',()=>{
    const message=buildAuthEmail('recovery','hash&redirect_to=evil','https://project.supabase.co','https://site.example.org/path');
    const url=new URL(message.text.split('Elegir contraseña nueva: ')[1].split('\n')[0]);
    expect(url.origin).toBe('https://project.supabase.co');
    expect(url.searchParams.get('redirect_to')).toBe('https://site.example.org/restablecer');
    expect(url.searchParams.get('token')).toBe('hash&redirect_to=evil');
  });
  it('rejects missing tokens, unsupported actions and insecure URLs',()=>{
    expect(()=>buildAuthEmail('recovery','','https://p.supabase.co','https://s.example.org')).toThrow();
    expect(()=>buildAuthEmail('email_change','x','https://p.supabase.co','https://s.example.org')).toThrow();
    expect(()=>buildAuthEmail('signup','x','https://p.supabase.co','http://s.example.org')).toThrow();
  });
});
