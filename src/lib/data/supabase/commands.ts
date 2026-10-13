import type { Api } from '@/lib/data/api';
import { auth, authStore } from '@/lib/data/auth';
import { homeFor } from '@/lib/domain/permissions';
import { fail, ok } from '@/lib/domain/types';
import { ageOn } from '@/lib/domain/validation';
import { EVENT_CONTENT } from '@/config/event';
import { catalog } from './catalog';
import { payments } from './payments';
import { operations } from './operations';

/** Las funciones con dinero, accesos y entradas permanecen cerradas hasta implementar RPC segura. */
const unavailable = (name: string) => async () => fail(`La función ${name} todavía no está habilitada para operaciones reales.`);
const implemented = {
  // Etapa 2.2: el owner configura la fiesta (RLS decide; todo queda auditado).
  ...catalog,
  // Etapa 3: compra online con Mercado Pago.
  ...payments,
  // Venta en efectivo, caja e invitados.
  ...operations,
  async loginWithEmail(email: string, password: string, captchaToken?: string) {
    try {
      await auth.login(email, password, captchaToken);
      const roles = authStore.rolesSnapshot();
      const home = homeFor(roles);
      return ok({home});
    }
    catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo ingresar.'); }
  },
  async register(input: Parameters<Api['register']>[0]) {
    try {
      if (input.password.length < 12) return fail('Usá una contraseña de al menos 12 caracteres.');
      // Mayor de 18 el día de la fiesta (misma regla que el formulario).
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate) ? input.birthDate : '';
      if (!iso || ageOn(iso, new Date(EVENT_CONTENT.startsAt)) < 18) return fail('La fiesta es para mayores de 18 el día del evento.');
      const signedIn = await auth.register(input);
      return ok({ home: signedIn ? '/mi-cuenta' : '/login?registrado=1' });
    } catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo completar el registro.'); }
  },
  async logout() { await auth.logout(); },
  async recoverPassword(email: string, captchaToken?: string) {
    try { await auth.recover(email, captchaToken); return ok(undefined); }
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
