import { useMemo } from 'react';
import type { EventDevice } from '@/lib/data/supabase/eventDevices';
import { useEventDevices } from '@/lib/data/useEventDevices';
import { ago, boardSummary, deviceHealth, netName, sortDevices } from '@/lib/domain/devices';
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { EmptyState, ListBox, SectionLabel, Stat, StatGrid, StatusPill } from '@/components/ui/primitives';
import { PageHeader } from './shared';

/** F7.3 · Tablero de la noche: cómo está cada celular de puerta y barra (señal, batería, lo que falta subir). */
export default function Celulares() {
  const { devices, error, now, reload } = useEventDevices();
  const sorted = useMemo(() => devices ? sortDevices(devices, now) : [], [devices, now]);
  const tonight = sorted.filter((d) => deviceHealth(d, now).state !== 'viejo');
  const old = sorted.filter((d) => deviceHealth(d, now).state === 'viejo');
  const s = useMemo(() => boardSummary(devices ?? [], now), [devices, now]);

  return (
    <>
      <PageHeader title="Celulares" description="Cómo está cada celular de puerta y barra. Se actualiza solo cada 15 segundos." />
      {!devices ? (error ? <ErrorState title="No pudimos consultar los celulares." message={error} retry={reload} />
        : <SkeletonGroup className="flex flex-col gap-5"><Skeleton className="h-24" /><Skeleton className="h-64" /></SkeletonGroup>) : (
        <div className="flex flex-col gap-7">
          {error && <ErrorState title="No pudimos actualizar: lo de abajo puede estar atrasado." message={error} retry={reload} />}
          {!tonight.length ? (
            <EmptyState title="Ningún celular conectado esta noche">
              Aparecen solos cuando alguien abre Control de ingreso o Cobrar en barra con su usuario.
            </EmptyState>
          ) : (
            <>
              <Verdict problems={s.problems} silent={s.silent} total={tonight.length} />
              <StatGrid>
                <Stat label="Conectados" value={s.active} sub={`de ${tonight.length} esta noche`} tone={s.silent ? undefined : 'ok'} />
                <Stat label="Sin noticias" value={s.silent} sub="sin señal, pantalla apagada o cerrado" tone={s.silent ? 'warn' : undefined} />
                <Stat label="Sin subir" value={s.pending} sub={s.pending ? 'ingresos o ventas guardados en el celular' : 'todo está en el sistema'} tone={s.pending ? 'warn' : 'ok'} />
              </StatGrid>
              <section aria-labelledby="celulares-title">
                <SectionLabel id="celulares-title">Esta noche</SectionLabel>
                <ListBox>{tonight.map((d) => <DeviceRow key={`${d.area}:${d.device}:${d.operator_name}`} d={d} now={now} />)}</ListBox>
              </section>
            </>
          )}
          {!!old.length && (
            <details>
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm text-muted hover:text-ink">Celulares de otras noches ({old.length})</summary>
              <ListBox>{old.map((d) => <DeviceRow key={`${d.area}:${d.device}:${d.operator_name}`} d={d} now={now} />)}</ListBox>
            </details>
          )}
        </div>
      )}
    </>
  );
}

function Verdict({ problems, silent, total }: { problems: number; silent: number; total: number }) {
  const text = problems ? `${problems === 1 ? 'Un celular necesita' : `${problems} celulares necesitan`} atención`
    : silent ? `${silent === 1 ? 'Un celular está' : `${silent} celulares están`} sin noticias, sin nada por subir`
    : `Todo en orden: ${total === 1 ? 'el celular está conectado' : `los ${total} celulares están conectados`} y con todo subido`;
  const tone = problems ? 'bad' : silent ? 'warn' : 'ok';
  // Frase larga: no va en un chip (se cortaría en el celular). Mismo punto de color que los chips de estado.
  return (
    <p role="status" className={`flex items-start gap-2.5 text-[17px] font-semibold ${{ ok: 'text-ok-ink', warn: 'text-warn-ink', bad: 'text-bad-ink' }[tone]}`}>
      <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full ${{ ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' }[tone]}`} />{text}
    </p>
  );
}

function DeviceRow({ d, now }: { d: EventDevice; now: number }) {
  const h = deviceHealth(d, now);
  // Lo que ya está como aviso (batería baja, lista vieja) no se repite abajo.
  const warned = (word: string) => h.issues.some((i) => i.text.startsWith(word));
  const facts = [
    d.battery != null && !warned('Batería') ? `Batería ${d.battery} %${d.charging ? ' (cargando)' : ''}` : null,
    netName(d.net),
    d.synced_at ? `Todo subido ${ago(Math.max(0, (now - Date.parse(d.synced_at)) / 60_000))}` : null,
    d.area === 'puerta' && d.list_at && !warned('Lista') ? `Lista bajada ${ago(Math.max(0, (now - Date.parse(d.list_at)) / 60_000))}` : null,
  ].filter(Boolean);
  const pill = h.pillTone === 'neutral' ? null : h.pillTone;
  return (
    <div className="flex flex-col gap-1.5 border-b border-line py-4 last:border-b-0" data-testid="celular">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="min-w-0 font-semibold">
          {d.station || (d.area === 'puerta' ? 'Puerta' : 'Barra')}
          <span className="font-normal text-muted"> · {d.area === 'puerta' ? 'Puerta' : 'Barra'}{d.operator_name && ` · ${d.operator_name}`}</span>
        </p>
        {pill ? <StatusPill tone={pill}>{h.headline}</StatusPill> : <span className="text-sm text-muted">{h.headline}</span>}
      </div>
      {h.issues.map((i) => <p key={i.text} className={`text-sm font-medium ${i.tone === 'bad' ? 'text-bad-ink' : 'text-warn-ink'}`}>{i.text}</p>)}
      {!!facts.length && <p className="num text-sm text-muted">{facts.join(' · ')}</p>}
    </div>
  );
}
