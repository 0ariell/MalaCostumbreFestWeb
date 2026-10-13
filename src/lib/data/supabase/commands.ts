import type { Api } from '@/lib/data/api';
import { auth, authStore } from '@/lib/data/auth';
import { homeFor } from '@/lib/domain/permissions';
import { fail, ok } from '@/lib/domain/types';

/** Las funciones con dinero, accesos y entradas permanecen cerradas hasta implementar RPC segura. */
const unavailable = (name: string) => async () => fail(`La función ${name} todavía no está habilitada para operaciones reales.`);
const implemented = {
  async loginWithEmail(email: string, password: string) {
    try {
      await auth.login(email, password);
      const roles = authStore.rolesSnapshot();
      const home = homeFor(roles);
      return ok({home});
    }
    catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo ingresar.'); }
  },
  async register(input: Parameters<Api['register']>[0]) {
    try {
      if (input.password.length < 12) return fail('Usá una contraseña de al menos 12 caracteres.');
      const age = (Date.now() - new Date(input.birthDate).getTime()) / (365.25 * 864e5);
      if (!Number.isFinite(age) || age < 18) return fail('Tenés que ser mayor de 18 años.');
      const signedIn = await auth.register(input);
      return ok({ home: signedIn ? '/mi-cuenta' : '/login?registrado=1' });
    } catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo completar el registro.'); }
  },
  async logout() { await auth.logout(); },
  async recoverPassword(email: string) {
    try { await auth.recover(email); return ok(undefined); }
    catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo enviar el correo.'); }
  },
};
/** No usar mock como fallback si la configuración externa está incompleta. */
export const supabaseApi = new Proxy(implemented as unknown as Api, {
  get(target, prop: string) {
    if (prop in implemented) return (target as any)[prop];
    return unavailable(prop);
  },
});
