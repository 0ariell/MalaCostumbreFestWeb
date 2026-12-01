import { auth, authStore } from '@/lib/data/auth';
import { homeFor } from '@/lib/domain/permissions';
import { fail, ok } from '@/lib/domain/types';
import { ageOn } from '@/lib/domain/validation';
import { EVENT_CONTENT } from '@/config/event';
import { catalog } from './catalog';
import { payments } from './payments';
import { operations } from './operations';
import { mail } from './mail';
import { health } from './health';
import { inbox } from './inbox';

/** Todo lo que la interfaz puede pedirle al sistema. Permisos y reglas los valida siempre la base. */
export const supabaseApi = {
  // Etapa 2.2: el owner configura la fiesta (RLS decide; todo queda auditado).
  ...catalog,
  // Etapa 3: compra online con Mercado Pago.
  ...payments,
  // Transferir entradas.
  ...operations,
  ...mail,
  ...health,
  ...inbox,
  async loginWithEmail(email: string, password: string, captchaToken?: string) {
    try {
      await auth.login(email, password, captchaToken);
      const roles = authStore.rolesSnapshot();
      const home = homeFor(roles);
      return ok({home});
    }
    catch (e) { return fail(e instanceof Error ? e.message : 'No se pudo ingresar.'); }
  },
  async register(input: { name: string; dni: string; email: string; password: string; birthDate: string; phone?: string; captchaToken?: string }) {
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
