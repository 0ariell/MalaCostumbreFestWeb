import { describe, expect, it, vi } from 'vitest';
import { EXTRA_TEXT } from '@/lib/domain/extraText';
import { REASON_HINT, REASON_LABEL } from '@/lib/domain/scans';
import { EXTRA, buildTicketEmail, ticketLink, retryMinutes, type TicketMail } from '../../../../supabase/functions/enviar-mails/email';
import { deliverMails, type Rpc } from '../../../../supabase/functions/enviar-mails/worker';
import { decodeRpcResponse } from '../../../../supabase/functions/enviar-mails/rpc';

it('cada clase de adicional se usa igual en la web y en el mail, y tiene sus motivos de rechazo', () => {
  const kinds = Object.keys(EXTRA_TEXT) as (keyof typeof EXTRA_TEXT)[];
  expect(Object.keys(EXTRA).sort()).toEqual([...kinds].sort());
  for (const k of kinds) {
    expect(EXTRA[k].use).toBe(EXTRA_TEXT[k].use);
    for (const r of [`es_${k}`, `no_es_${k}`]) expect(REASON_LABEL[r] && REASON_HINT[r]).toBeTruthy();
  }
});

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
  it('acepta respuestas vacías de RPC void sin convertir un envío correcto en 503', async () => {
    await expect(decodeRpcResponse<void>(new Response(null, { status: 204 }))).resolves.toBeNull();
    await expect(decodeRpcResponse<{ ok: boolean }>(new Response('{"ok":true}'))).resolves.toEqual({ ok: true });
  });
  it('manda instrucciones sin cuenta, grupos, horario argentino y HTML escapado', () => {
    const email = buildTicketEmail(message, config.siteUrl);
    expect(email.text).toContain('No necesitás registrarte');
    expect(email.text).toContain('viernes, 20 de noviembre');
    expect(email.text).toContain('2 lugares');
    expect(email.html).toContain('Juan &lt;script&gt;');
    expect(email.html).not.toContain('Juan <script>');
    expect(email.html).toContain('cid:qr-0');
    expect(email.html).toContain('lang="es-AR" dir="ltr"');
    expect(email.text).toContain('/qr#MC1.');
  });
  it('adicionales: solos no hablan de entrar; junto con una entrada, cada QR dice para qué es', () => {
    const bus = { ...message.passes[0], type: 'Bus ida y vuelta', vip: false, extra: 'bus' as const, until: null };
    const only = buildTicketEmail({ ...message, kind: 'compra', passes: [bus] }, config.siteUrl);
    expect(only.subject).toBe('Tu compra en Mala Costumbre');
    expect(only.text).toContain('no es una entrada');
    expect(only.text).toContain('al subir al bus');
    expect(only.text).not.toContain('Mostrá el QR y tu DNI físico en la puerta');
    const mix = buildTicketEmail({ ...message, kind: 'compra', passes: [{ ...message.passes[0], vip: false, people: 1 }, bus] }, config.siteUrl);
    expect(mix.subject).toContain('Tus entradas');
    expect(mix.text).toContain('Este QR se usa al subir al bus');
    expect(mix.html).toContain('BUS 2');
    const vaso = buildTicketEmail({ ...message, kind: 'compra', passes: [{ ...bus, type: 'Vaso', extra: 'retiro' as const, people: 2 }] }, config.siteUrl);
    expect(vaso.html).toContain('PARA RETIRAR 1');
    expect(vaso.text).toContain('2 unidades');
  });
  it('acepta el QR firmado (MC2) y rechaza uno mal armado', () => {
    const mc2 = `MC2.aaaaaaaa-0000-0000-0000-000000000001.0a1b2c3d.${'A_-b'.repeat(21)}Ab`;
    const email = buildTicketEmail({ ...message, passes: [{ ...message.passes[0], token: mc2 }] }, config.siteUrl);
    expect(email.text).toContain(`/qr#${mc2}`);
    expect(() => buildTicketEmail({ ...message, passes: [{ ...message.passes[0], token: mc2.slice(0, -1) }] }, config.siteUrl)).toThrow();
  });
  it('la prueba no inventa un QR', () => {
    const email = buildTicketEmail({ ...message, kind: 'prueba', passes: [] }, config.siteUrl);
    expect(email.text).toContain('no es una entrada');
    expect(email.html).not.toContain('cid:');
  });
  it('el recordatorio usa su tarea y no inventa un QR', () => {
    const email = buildTicketEmail({ ...message, kind: 'recordatorio', passes: [], reminder: { title: 'Confirmar seguridad', detail: 'Llamar al encargado antes de las 18.', remind_at: '2026-11-20T18:00:00Z' } }, config.siteUrl);
    expect(email.subject).toBe('Recordatorio: Confirmar seguridad');
    expect(email.text).toContain('Llamar al encargado');
    expect(email.html).not.toContain('cid:');
  });
  it('invitación de equipo sin cuenta: asunto, rol, link a registro, seguridad y sin QR', () => {
    const email = buildTicketEmail({
      ...message,
      kind: 'equipo',
      name: 'Lucía <script>&"Fernández"',
      passes: [],
      invite: { role: 'rrpp', has_account: false },
    }, config.siteUrl);
    expect(email.subject).toBe('Te sumaron al equipo de Mala Costumbre');
    expect(email.text).toContain('Pública');
    expect(email.text).toContain('creá tu cuenta con este mismo mail');
    expect(email.text).toContain('Crear mi cuenta: https://festival.org/registro?next=%2Fpanel');
    expect(email.text).toContain('Por seguridad, nunca te vamos a pedir tu contraseña por correo.');
    expect(email.html).toContain('Crear mi cuenta');
    expect(email.html).toContain('https://festival.org/registro?next=%2Fpanel');
    expect(email.html).toContain('Hola, Lucía.'); expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('cid:');
  });
  it('invitación de equipo con cuenta existente: login directo y aviso de rol activo', () => {
    const email = buildTicketEmail({
      ...message,
      kind: 'equipo',
      name: 'Martín',
      passes: [],
      invite: { role: 'organizador', has_account: true },
    }, config.siteUrl);
    expect(email.subject).toBe('Ya tenés acceso al equipo de Mala Costumbre');
    expect(email.text).toContain('Organizador');
    expect(email.text).toContain('Ingresar al panel: https://festival.org/login?next=%2Fpanel');
    expect(email.html).toContain('Ingresar al panel');
    expect(email.html).toContain('https://festival.org/login?next=%2Fpanel');
    expect(email.html).not.toContain('cid:');
  });
  it('soporta todos los roles del equipo: puerta, barra y dueño', () => {
    for (const [role, label] of [['puerta', 'Puerta'], ['barra', 'Barra'], ['owner', 'Dueño']] as const) {
      const email = buildTicketEmail({
        ...message,
        kind: 'equipo',
        name: 'Staff',
        passes: [],
        invite: { role, has_account: false },
      }, config.siteUrl);
      expect(email.text).toContain(label);
      expect(email.html).toContain(label);
    }
  });
  it('invitado (solo mira): no es "el equipo", dice qué va a ver, que es solo para mirar y que use este mismo mail', () => {
    const email = buildTicketEmail({ ...message, kind: 'equipo', name: 'Carla', passes: [], invite: { role: 'invitado', has_account: false } }, config.siteUrl);
    expect(email.subject).toBe('Te invitaron a ver los datos de Mala Costumbre');
    expect(email.subject).not.toContain('equipo');
    expect(email.text).toContain('solo para mirar');
    expect(email.text).toContain('creá tu cuenta con este mismo mail (con otro mail no vas a ver nada)');
    expect(email.text).toContain('avisale a quien te invitó');
    expect(email.text).not.toContain('herramientas');
    expect(email.text).toContain('Crear mi cuenta: https://festival.org/registro?next=%2Fpanel');
    const has = buildTicketEmail({ ...message, kind: 'equipo', name: 'Carla', passes: [], invite: { role: 'invitado', has_account: true } }, config.siteUrl);
    expect(has.text).toContain('Ver los datos: https://festival.org/login?next=%2Fpanel');
    expect(has.html).toContain('Ver los datos');
    expect(has.html).not.toContain('herramientas');
  });
  it('la fecha es la de la noche: una fiesta que arranca el sábado 01:15 es la del viernes', () => {
    const email = buildTicketEmail({ ...message, kind: 'equipo', passes: [], invite: { role: 'invitado', has_account: true }, event: { ...message.event, starts_at: '2026-11-28T04:15:00Z' } }, config.siteUrl);
    expect(email.text).toContain('viernes, 27 de noviembre');
  });
  it('worker entrega correo de equipo sin adjuntos de imagen QR', async () => {
    const teamMail: TicketMail = {
      ...message,
      kind: 'equipo',
      name: 'Juana',
      passes: [],
      invite: { role: 'rrpp', has_account: false },
    };
    const send = vi.fn().mockImplementation(async () => new Response('{"id":"resend-team-1"}', { status: 200 }));
    const rpc = database(teamMail);
    const result = await deliverMails(rpc as Rpc, config, async () => 'png-base64', send);
    expect(result.sent).toBe(1);
    const call = send.mock.calls[0][1];
    expect(JSON.parse(call.body).attachments).toBeUndefined();
    expect(rpc).toHaveBeenCalledWith('mail_done', expect.objectContaining({ p_ok: true, p_provider_id: 'resend-team-1' }));
  });
  it('cada pase tiene su propio QR, link y datos del grupo, con el logo real', () => {
    const email = buildTicketEmail({ ...message, kind: 'compra', passes: [message.passes[0], { ...message.passes[0], people: 10, type: 'Mesa 5', credit: 180000, token: token.replace('123456789abc', 'abcdef123456') }] }, config.siteUrl);
    expect(email.html).toContain('https://festival.org/brand/logo-mala-costumbre.jpg');
    expect(email.html).toContain('cid:qr-0');
    expect(email.html).toContain('cid:qr-1');
    expect(email.html).toContain('/qr#' + token.replace('123456789abc', 'abcdef123456'));
    expect(email.text).toContain('180.000');
    expect(email.text).toContain('10 lugares');
    expect(email.text).toContain('repartí los lugares');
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
  it('arma con diseño los avisos sin QR (transferencia, vencida, devolución, arrepentimiento)', () => {
    const base = { ...message, passes: [], name: 'Ana <b>' };
    const order = { code: 'AB12', total: 25000, items: '2× ENTRADA GENERAL', reserved_until: '2026-11-10T15:00:00Z', alias: 'malacostumbre.fest', holder: 'Thomas' };
    const t = buildTicketEmail({ ...base, kind: 'transferencia', order }, config.siteUrl);
    expect(t.text).toContain('malacostumbre.fest');
    expect(t.text).toContain('AB12');
    expect(t.html).toContain('Ana');
    expect(t.html).not.toContain('<b>');
    for (const kind of ['vencida', 'devolucion'] as const) expect(buildTicketEmail({ ...base, kind, order }, config.siteUrl).html).toContain('AB12');
    const regret = { code: 'ARR-1', status: 'resuelto' as const, note: 'Ok', in_term: true, order: 'AB12' };
    expect(buildTicketEmail({ ...base, kind: 'arrepentimiento', regret }, config.siteUrl).subject).toContain('ARR-1');
    expect(buildTicketEmail({ ...base, kind: 'arrepentimiento_resuelto', regret }, config.siteUrl).text).toContain('aceptamos');
  });
  it('la seña de una mesa dice cuánto pagó, cuánto falta y hasta cuándo', () => {
    const pass = { holder: 'Ana', type: 'RAKATA', vip: true, kind: 'mesa', detail: 'Sillón', people: 10, until: null, credit: 0, token };
    const order = { code: 'AB12', total: 500000, paid: 200000, balance: 300000, balance_due_at: '2026-11-20T07:00:00Z', stage: 'sena' as const, items: '1× RAKATA' };
    const email = buildTicketEmail({ ...message, kind: 'compra', passes: [pass], order }, config.siteUrl);
    expect(email.subject).toContain('Seña confirmada');
    expect(email.text).toContain('Falta pagar');
    expect(email.html).toContain('MESA VIP 1');
    expect(email.html).toContain('Sillón');
    expect(email.html).toContain('Pagar el saldo');
  });
  it('el recordatorio dice mañana u hoy según la noche, y no muestra datos sin confirmar', () => {
    const pass = { holder: 'Ana', type: 'General', vip: false, people: 1, until: null, credit: 0, token };
    const event = { ...message.event, name: 'Freak Party', starts_at: '2027-01-17T01:00:00Z', address: 'Dirección a confirmar', doors_open: 'Horario a confirmar' };
    const at = (now: string) => buildTicketEmail({ ...message, kind: 'vispera', passes: [pass], event }, config.siteUrl, new Date(now));
    expect(at('2027-01-15T15:00:00Z').subject).toBe('Mañana es Freak Party: tus QR');
    expect(at('2027-01-16T18:00:00Z').subject).toBe('Hoy es Freak Party: tus QR');
    const mail = at('2027-01-15T15:00:00Z');
    expect(mail.text).toContain('Empieza a las 22:00');
    expect(mail.text).toContain('sábado, 16 de enero');
    expect(mail.text + mail.html).not.toMatch(/a confirmar/i);
    expect(buildTicketEmail({ ...message, kind: 'compra', passes: [pass], event }, config.siteUrl).text).toContain('Dirección a confirmar');
  });
});
