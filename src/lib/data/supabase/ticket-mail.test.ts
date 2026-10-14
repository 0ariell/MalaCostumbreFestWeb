import { describe, expect, it, vi } from 'vitest';
import { buildTicketEmail, ticketLink, retryMinutes, type TicketMail } from '../../../../supabase/functions/enviar-mails/email';
import { deliverMails, type Rpc } from '../../../../supabase/functions/enviar-mails/worker';

const token = 'MC1.aaaaaaaa-0000-0000-0000-000000000001.S.123456789abc';
const message: TicketMail = { id: 'mail-1', kind: 'recibida', to: 'juan@example.org', name: 'Juan', passes: [{ holder: 'Juan <script>', type: 'Grupo', vip: true, people: 2, until: '02:30', credit: 0, token }], event: { name: 'Mala Costumbre', starts_at: '2026-11-21T02:00:00Z', venue: 'Sucht', address: 'Castelar', doors_open: '23:00' } };
const config = { enabled: true, apiKey: 'test', sender: 'Mala Costumbre <entradas@verified.org>', siteUrl: 'https://festival.org' };
function database(mail: TicketMail | null = message) {
  let claimed = false;
  return vi.fn(async (name: string) => {
    if (name === 'mail_claim') { if (claimed) return []; claimed = true; return [{ id: 'mail-1', lease: 'lease-1', attempts: 1 }]; }
    if (name === 'mail_prepare') return mail;
    return null;
  });
}
describe('correo de entradas', () => {
  it('manda instrucciones sin cuenta, grupos, horario argentino y HTML escapado', () => {
    const email = buildTicketEmail(message, config.siteUrl);
    expect(email.text).toContain('No necesitás cuenta');
    expect(email.text).toContain('viernes, 20 de noviembre');
    expect(email.text).toContain('2 lugares');
    expect(email.html).toContain('Juan &lt;script&gt;');
    expect(email.html).not.toContain('Juan <script>');
    expect(email.html).toContain('cid:qr-0');
    expect(email.html).toContain('lang="es-AR" dir="ltr"');
    expect(email.text).toContain('/qr#MC1.');
  });
  it('la prueba no inventa un QR', () => {
    const email = buildTicketEmail({ ...message, kind: 'prueba', passes: [] }, config.siteUrl);
    expect(email.text).toContain('no es una entrada');
    expect(email.html).not.toContain('cid:');
  });
  it('cada pase tiene su propio QR, link y datos del grupo, con el logo real', () => {
    const email = buildTicketEmail({ ...message, kind: 'compra', passes: [message.passes[0], { ...message.passes[0], people: 10, type: 'Mesa 5', credit: 180000, token: token.replace('123456789abc', 'abcdef123456') }] }, config.siteUrl);
    expect(email.html).toContain('https://festival.org/brand/logo-mala-costumbre.jpg');
    expect(email.html).toContain('cid:qr-0');
    expect(email.html).toContain('cid:qr-1');
    expect(email.html).toContain('/qr#' + token.replace('123456789abc', 'abcdef123456'));
    expect(email.text).toContain('180.000');
    expect(email.text).toContain('10 lugares');
    expect(email.text).toContain('creá tu cuenta en la web con este mismo mail');
    expect(buildTicketEmail({ ...message, kind: 'reenvio' }, config.siteUrl).subject).toContain('de nuevo');
    expect(buildTicketEmail({ ...message, kind: 'prueba' }, config.siteUrl).html).not.toContain('cid:');
  });
  it('no pone el QR en querystring y rechaza URL insegura o token inválido', () => {
    const link = new URL(ticketLink(config.siteUrl, token));
    expect(link.search).toBe('');
    expect(link.hash).toBe('#' + token);
    expect(() => ticketLink('http://festival.org', token)).toThrow();
    expect(() => ticketLink(config.siteUrl, 'javascript:alert(1)')).toThrow();
  });
  it('aplica espera creciente y Retry-After, sin reintentar destinatario inválido', () => {
    expect([1, 2, 3, 8].map(a => retryMinutes(a, 503))).toEqual([1, 2, 4, 60]);
    expect(retryMinutes(1, 429, '600')).toBe(10);
    expect(retryMinutes(1, 422)).toBeNull();
    expect(retryMinutes(1, 401)).toBe(1);
  });
  it('sin configuración deja los pendientes sin reservar ni consumir intentos', async () => {
    const rpc = database(); const send = vi.fn();
    expect(await deliverMails(rpc as Rpc, { enabled: false }, vi.fn(), send)).toEqual({ configured: false, sent: 0 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });
  it('omite un QR que cambió de titular después del claim', async () => {
    const send = vi.fn();
    await deliverMails(database(null) as Rpc, config, vi.fn(), send);
    expect(send).not.toHaveBeenCalled();
  });
  it('un timeout deja reintento y conserva lease en el ACK', async () => {
    const rpc = database();
    await deliverMails(rpc as Rpc, config, async () => 'png', vi.fn().mockRejectedValue(new Error('timeout')));
    expect(rpc).toHaveBeenCalledWith('mail_done', expect.objectContaining({ p_lease: 'lease-1', p_ok: false, p_retry_minutes: 1 }));
  });
  it('la misma versión usa la misma clave y lleva QR PNG inline', async () => {
    const send = vi.fn().mockImplementation(async () => new Response('{"id":"provider-1"}', { status: 200 }));
    const rpc = database();
    await deliverMails(rpc as Rpc, config, async () => 'png-base64', send);
    await deliverMails(database() as Rpc, config, async () => 'png-base64', send);
    const first = send.mock.calls[0][1]; const second = send.mock.calls[1][1];
    expect(first.headers['Idempotency-Key']).toEqual(second.headers['Idempotency-Key']);
    expect(JSON.parse(first.body).attachments[0]).toMatchObject({ content: 'png-base64', content_id: 'qr-0' });
    expect(rpc).toHaveBeenCalledWith('mail_done', expect.objectContaining({ p_ok: true, p_provider_id: 'provider-1' }));
  });
  it('si falla guardar el ACK no pisa éxito con un error de proveedor', async () => {
    const rpc = database();
    const failing: Rpc = async (name) => { if (name === 'mail_done') throw new Error('db down'); return rpc(name) as never; };
    await expect(deliverMails(failing, config, async () => 'png', vi.fn().mockResolvedValue(new Response('{"id":"provider-1"}')))).rejects.toThrow('db down');
    expect(rpc.mock.calls.filter(c => c[0] === 'mail_done')).toHaveLength(0);
  });
  it('arma cada mail sin QR con lo que la persona necesita hacer', () => {
    const base = { ...message, passes: [], name: 'Lucía Fernández' };
    const tr = buildTicketEmail({ ...base, kind: 'transferencia', order: { id: 'o-1', code: 'MC-48213', total: 20000, items: '2× Entrada', reserved_until: '2026-11-19T02:00:00Z', alias: 'mala.costumbre.mp', holder: 'TTF SRL' } }, config.siteUrl);
    expect(tr.subject).toBe('Tu reserva MC-48213: transferí $20.000');
    expect(tr.text).toContain('Alias: mala.costumbre.mp');
    expect(tr.text).toContain('miércoles 18/11 a las 23:00');
    expect(tr.html).toContain('/checkout?orden=o-1&amp;estado=transferencia');
    expect(tr.html).not.toContain('cid:');
    expect(buildTicketEmail({ ...base, kind: 'vencida', order: { code: 'MC-48213', total: 20000 } }, config.siteUrl).text).toContain('respondé este mail con el comprobante');
    expect(buildTicketEmail({ ...base, kind: 'devolucion', order: { code: 'MC-1', total: 39000 } }, config.siteUrl).subject).toBe('Te devolvimos $39.000');
    const rg = buildTicketEmail({ ...base, kind: 'arrepentimiento', regret: { code: 'ARR-7', status: 'pendiente', note: null, in_term: true, order: null } }, config.siteUrl);
    expect(rg.text).toContain('ARR-7');
    const done = buildTicketEmail({ ...base, kind: 'arrepentimiento_resuelto', regret: { code: 'ARR-7', status: 'resuelto', note: 'Te devolvimos el total.', in_term: true, order: null } }, config.siteUrl);
    expect(done.text).toContain('Te devolvimos el total.');
    const eq = buildTicketEmail({ ...base, kind: 'equipo', invite: { role: 'rrpp', has_account: false } }, config.siteUrl);
    expect(eq.subject).toContain('pública');
    expect(eq.html).toContain('/registro?next=%2Fpanel');
    expect(() => buildTicketEmail({ ...base, kind: 'transferencia', order: { code: 'X', total: 1 } }, config.siteUrl)).toThrow();
  });
  it('con casilla de respuestas la manda como reply_to y avisa en el pie; sin entradas no adjunta nada', async () => {
    const send = vi.fn().mockImplementation(async () => new Response('{"id":"p"}', { status: 200 }));
    const mail = { ...message, kind: 'devolucion' as const, passes: [], order: { code: 'MC-1', total: 1000 } };
    await deliverMails(database(mail) as Rpc, { ...config, replyTo: 'hola@festival.org' }, async () => 'png', send);
    const body = JSON.parse(send.mock.calls[0][1].body);
    expect(body.reply_to).toBe('hola@festival.org');
    expect(body.attachments).toBeUndefined();
    expect(body.html).toContain('Respondé este mail');
  });
});
