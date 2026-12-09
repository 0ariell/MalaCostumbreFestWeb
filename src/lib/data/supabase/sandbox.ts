/**
 * Entorno de pruebas: abrir/reiniciar la fiesta de prueba, usuarios de prueba, pagos simulados y mails que no salieron.
 * Todo lo verifica la base (solo dueños y solo en la fiesta de prueba).
 */
import { activeEventId, sandboxEventId, SANDBOX_KEY } from '@/config/supabase';
import { request, rpc } from '@/lib/data/client';
import { auth } from '@/lib/data/auth';
import { fail, ok, type Result } from '@/lib/domain/types';

const call = <T,>(path: string, body: Record<string, unknown>, timeout = 20000) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) }, { timeoutMs: timeout });

export type SandboxRole = 'cliente' | 'puerta' | 'barra' | 'rrpp' | 'organizador' | 'owner';
export const SANDBOX_ROLES: { id: SandboxRole; label: string; hint: string }[] = [
  { id: 'cliente', label: 'Cliente', hint: 'Compra entradas y las ve en Mis entradas' },
  { id: 'puerta', label: 'Puerta', hint: 'Escanea QR en /staff/puerta' },
  { id: 'barra', label: 'Barra', hint: 'Cobra en /staff/barra' },
  { id: 'rrpp', label: 'Pública', hint: 'Vende con su link' },
  { id: 'organizador', label: 'Organizador', hint: 'Panel con permisos de organizador' },
  { id: 'owner', label: 'Dueño', hint: 'Panel completo' },
];
export interface SandboxAccount { id: string; email: string; password: string; name: string; role: SandboxRole; createdAt: string }
export interface SandboxMail { id: string; kind: string; to: string; at: string; orderId: string | null }
export interface SandboxPending { id: string; code: string; buyer: string; method: string | null; total: number; at: string; transferReported: boolean }
export interface SandboxCoupon { code: string; kind: 'porcentaje' | 'monto'; value: number; uses: number; max: number; active: boolean }
export interface SandboxGift { id: string; title: string; kind: string; free: string[] }
export interface SandboxOverview { accounts: SandboxAccount[]; mails: SandboxMail[]; pending: SandboxPending[]; coupons: SandboxCoupon[]; gifts: SandboxGift[]; blocked: { dni: string; name: string }[] }

export interface SandboxQr { id: string; key: string; name: string; dni: string; type: string; kind: string; status: string; usedAt: string | null; people: number; inside: number; balance: number | null; blocked: boolean }

/** Guardado al "entrar como": quién es el usuario de prueba, para la franja. */
const AS_KEY = 'mc-prueba-como';
const OWNER_KEY = 'mc-prueba-dueno';
const SESSION_KEY = 'mc-auth-session';

export const sandbox = {
  inSandbox: !!sandboxEventId,
  current(): Promise<Result<string | null>> {
    return rpc<string | null>('sandbox_current', {}, { anon: true, failMessage: 'No se pudo consultar la fiesta de prueba.' });
  },

  /**
   * Crea (o reinicia) la fiesta de prueba copiando una real: la fecha con la que se está trabajando o, desde adentro
   * de la prueba, la fecha principal que dice la base. Devuelve el id nuevo.
   */
  async reset(): Promise<Result<string>> {
    let from: string | null = sandboxEventId ? null : activeEventId || null;
    if (!from) {
      const p = await rpc<string | null>('principal_event', {}, { anon: true, failMessage: 'No se pudo saber qué fecha copiar.' });
      if (!p.ok) return p;
      from = p.value;
    }
    if (!from) return fail('Todavía no hay ninguna fecha para copiar.');
    return call<string>('/rest/v1/rpc/sandbox_reset', { p_from: from });
  },
  async overview(): Promise<Result<SandboxOverview>> {
    const r = await call<Record<string, any>>('/rest/v1/rpc/sandbox_overview', { p_event: activeEventId });
    if (!r.ok) return r;
    return ok({
      accounts: (r.value.usuarios ?? []).map((u: any) => ({ id: u.id, email: u.email, password: u.password, name: u.nombre, role: u.rol, createdAt: u.creado })),
      mails: (r.value.mails ?? []).map((m: any) => ({ id: m.id, kind: m.tipo, to: m.para, at: m.hora, orderId: m.orden ?? null })),
      pending: (r.value.pendientes ?? []).map((o: any) => ({ id: o.id, code: o.codigo, buyer: o.comprador, method: o.medio ?? null, total: Number(o.total) || 0, at: o.hora, transferReported: !!o.transferencia_avisada })),
      coupons: (r.value.cupones ?? []).map((c: any) => ({ code: c.codigo, kind: c.tipo, value: Number(c.valor) || 0, uses: Number(c.usos) || 0, max: Number(c.maximo) || 0, active: !!c.activo })),
      gifts: (r.value.regalos ?? []).map((g: any) => ({ id: g.id, title: g.titulo, kind: g.tipo, free: g.libres ?? [] })),
      blocked: (r.value.bloqueados ?? []).map((b: any) => ({ dni: b.dni, name: b.nombre })),
    });
  },
  async qrList(): Promise<Result<SandboxQr[]>> {
    const r = await call<any[]>('/rest/v1/rpc/sandbox_qr_list', { p_event: activeEventId });
    if (!r.ok) return r;
    return ok((r.value ?? []).map((q) => ({ id: q.id, key: q.clave, name: q.nombre ?? '', dni: q.dni ?? '', type: q.tipo, kind: q.clase, status: q.estado, usedAt: q.entro ?? null,
      people: Number(q.personas) || 1, inside: Number(q.adentro) || 0, balance: q.saldo == null ? null : Number(q.saldo), blocked: !!q.bloqueado })));
  },
  simulatePayment: (orderId: string, approved: boolean) => call<string>('/rest/v1/rpc/sandbox_simulate_payment', { p_order: orderId, p_approved: approved }),
  markPaid: (orderId: string) => call<null>('/rest/v1/rpc/sandbox_mark_paid', { p_order: orderId }),
  createUser: (role: SandboxRole, name: string) =>
    call<{ id: string; email: string; password: string; name: string; role: SandboxRole }>('/functions/v1/entorno-prueba', { action: 'crear_usuario', eventId: activeEventId, role, name }),
  /** Entrar a la web como un usuario de prueba. Guarda la sesión del dueño para volver con un toque. */
  async loginAs(account: Pick<SandboxAccount, 'id' | 'name' | 'role'>): Promise<Result> {
    const r = await call<{ access_token: string; refresh_token: string; expires_in: number; user: any }>('/functions/v1/entorno-prueba', { action: 'entrar_como', eventId: activeEventId, userId: account.id });
    if (!r.ok) return r;
    try {
      if (!localStorage.getItem(OWNER_KEY)) localStorage.setItem(OWNER_KEY, localStorage.getItem(SESSION_KEY) ?? '');
      localStorage.setItem(SESSION_KEY, JSON.stringify({ access_token: r.value.access_token, refresh_token: r.value.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (r.value.expires_in || 3600), user: r.value.user }));
      localStorage.setItem(AS_KEY, JSON.stringify({ name: account.name, role: account.role }));
      localStorage.removeItem('mc-auth-roles');
      sessionStorage.clear();
    } catch { return fail('Este navegador no deja guardar la sesión.'); }
    return ok(undefined);
  },
  /** Entrar a la fiesta de prueba en este navegador (la página se recarga). */
  enter(id: string) {
    try { localStorage.setItem(SANDBOX_KEY, id); localStorage.removeItem('mc-auth-roles'); sessionStorage.clear(); } catch { /* sin almacenamiento */ }
  },
};
