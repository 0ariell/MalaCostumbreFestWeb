/**
 * Alarmas del negocio (solo dueños): lo mismo que la base revisa cada 10 minutos para avisar al celular
 * (compras pagadas sin QR, reservas trabadas, mails sin salir, conciliación detenida o con errores).
 * La base vuelve a verificar que quien pregunta sea dueño de la fecha.
 */
import { activeEventId } from '@/config/supabase';
import { rpc } from './mail';

export interface HealthProblem { key: string; titulo: string; detalle: string; url: string }

export const health = {
  ownerHealth: () => rpc<HealthProblem[]>('owner_health', { p_event: activeEventId }),
};
