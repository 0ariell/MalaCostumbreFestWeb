import { useEffect, useState } from 'react';
import { LoadingState } from '@/components/ui/LoadingState';
import { push, type PushState } from '@/lib/data/supabase/push';
import { Button } from '@/components/ui/Button';
import { Card, CardTitle, ToggleRow } from '@/components/ui/primitives';
import { report } from '@/components/ui/toast';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from './shared';

const COPY: Record<PushState, { title: string; text: string }> = {
  activo: { title: 'Avisos activados en este celular', text: 'Te llega una notificación por cada entrada o QR entregado, de todas las fechas: ventas, mesas, entradas comunes, QR gratis y regalos.' },
  apagado: { title: 'Avisos apagados en este celular', text: 'Activalos para recibir una notificación por cada entrada o QR entregado, aunque tengas el panel cerrado.' },
  bloqueado: { title: 'El celular bloqueó los avisos', text: 'Entrá a los ajustes del navegador (el candado al lado de la dirección) → Notificaciones → Permitir, y volvé a esta pantalla.' },
  'instalar-iphone': { title: 'En iPhone, primero agregá el panel a la pantalla de inicio', text: 'Apple solo deja recibir avisos desde una app de la pantalla de inicio.' },
  'sin-soporte': { title: 'Este navegador no recibe avisos', text: 'Abrí el panel desde Chrome (Android) o agregalo a la pantalla de inicio (iPhone).' },
};

/** Avisos al celular (solo dueños): activar en este celular, probar y apagar. */
export default function Avisos() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null);
  const refresh = () => void push.state().then(setState);
  useEffect(refresh, []);

  async function run(kind: 'on' | 'off' | 'test') {
    setBusy(kind);
    const r = kind === 'on' ? await push.enable() : kind === 'off' ? await push.disable() : await push.test();
    report(r, kind === 'on' ? 'Avisos activados. Te mandamos uno de prueba.' : kind === 'off' ? 'Avisos apagados en este celular.' : 'Listo: te llega en unos segundos.');
    if (kind === 'on' && r.ok) await push.test();
    setBusy(null);
    refresh();
  }

  const copy = state ? COPY[state] : null;
  return (
    <>
      <PageHeader title="Avisos al celular" />
      <Card className="max-w-2xl">
        {!copy ? <LoadingState label="Revisando este celular…" detail="Comprobando el estado de los avisos." /> : (
          <>
            <div className="flex items-start gap-3">
              <span className={`mt-1 grid size-10 shrink-0 place-items-center rounded-full ${state === 'activo' ? 'bg-ok/15 text-ok-ink' : 'bg-surface-2 text-muted'}`} aria-hidden><Icon name={state === 'activo' ? 'check' : 'alert'} size={20} /></span>
              <div className="min-w-0">
                <h2 className="text-[18px] font-semibold">{copy.title}</h2>
                <p className="mt-1 text-[15px] text-muted">{copy.text}</p>
              </div>
            </div>
            {state === 'instalar-iphone' && (
              <ol className="mt-4 flex list-decimal flex-col gap-1.5 pl-6 text-[15px]">
                <li>Abrí el panel en <b>Safari</b>.</li>
                <li>Tocá <b>Compartir</b> (el cuadrado con la flecha) → <b>Agregar a inicio</b>.</li>
                <li>Abrí <b>MC Panel</b> desde la pantalla de inicio y volvé a esta sección.</li>
              </ol>
            )}
            {(state === 'activo' || state === 'apagado') && (
              <div className="mt-5">
                <ToggleRow label="Avisos en este celular" detail={busy === 'on' ? 'Activando…' : busy === 'off' ? 'Apagando…' : undefined}
                  checked={state === 'activo'} disabled={busy !== null} onChange={(v) => void run(v ? 'on' : 'off')} />
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2 empty:hidden">
              {state === 'activo' && <Button variant="primary" loading={busy === 'test'} onClick={() => run('test')}>Mandarme uno de prueba</Button>}
              {(state === 'bloqueado' || state === 'sin-soporte' || state === 'instalar-iphone') && <Button variant="secondary" onClick={refresh}>Ya lo hice, revisar de nuevo</Button>}
            </div>
          </>
        )}
      </Card>
      {state === 'activo' && /Android/i.test(navigator.userAgent) && (
        <Card className="mt-4 max-w-2xl">
          <CardTitle>Que aparezca arriba de la pantalla</CardTitle>
          <p className="text-[15px] text-muted">Si el aviso solo vibra y no baja desde arriba, Android lo tiene en modo discreto. Se cambia una vez:</p>
          <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-6 text-[15px]">
            <li>Mantené apretado un aviso de Mala Costumbre → tocá el engranaje (o <b>Ajustes de notificaciones</b>).</li>
            <li>Elegí <b>Alertar</b> o <b>Predeterminado</b> (no "Silencioso").</li>
            <li>Activá <b>Mostrar como ventana emergente</b> (en algunos celulares: <b>Ventana emergente</b> o <b>Mostrar en pantalla</b>).</li>
          </ol>
          <p className="mt-3 text-sm text-muted">Después tocá "Mandarme uno de prueba" para verlo.</p>
        </Card>
      )}
      <Card className="mt-4 max-w-2xl">
        <CardTitle>Cómo se ven</CardTitle>
        <ul className="flex flex-col gap-2 text-[15px]">
          <li><b>💸 Venta · $20.000</b><span className="block text-muted">2× ENTRADA GENERAL · Lucía Fernández · pública Tomi</span><span className="block text-muted">Sucht 20/11 · llevás 124 entradas</span></li>
          <li><b>🎟️ QR gratis entregado</b><span className="block text-muted">1× FREE VIP · Juan Pérez</span><span className="block text-muted">Vinicius 27/11 · llevás 32 entradas</span></li>
        </ul>
        <p className="mt-3 text-sm text-muted">Al desplegarlo se ve la portada de la fecha. Cada dueño lo activa en su celular (y en todos los que quiera). Al tocar el aviso se abre Ventas.</p>
      </Card>
    </>
  );
}
