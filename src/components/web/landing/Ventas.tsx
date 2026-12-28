import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { available, batchRules, batchState, soldPrice, typeState, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import { isExtra } from '@/lib/domain/extras';
import { ChoiceNote } from '../ChoiceNote';
import { money } from '@/lib/domain/money';
import { Icon } from '@/components/ui/Icon';
import { LoadingState } from '@/components/ui/LoadingState';
import { type Line } from '../useTickets';
import { Flyer, Pill, PillLink, Plate, ScrollPane } from '../ui';
import { TicketCardIcon, ticketCardIcon } from '@/components/ui/TicketCardIcon';
import type { MapTable } from '../venueKeys';
import { sanitizePlan, type Plan } from '@/lib/domain/venuePlan';
import { BASE_TEXTS, type WebLook } from '../webLook';
import { PlanMap, PlanLegend, RichLineup, type Tk, isSoldOut, dateLong, placeOf, customDoors, doorsPhrase } from './comun';

export function Batches({ tk, w, common, presale, toVip, vipNote, vipGroup = true }: { tk: Tk; w: WebLook; common: Line[]; presale: boolean; toVip?: () => void; vipNote?: string; vipGroup?: boolean }) {
  if (!tk.load.ready) return <Loading error={tk.load.error} />;
  if (presale) {
    return (
      <>
        <Flyer as="h2" className="text-white">La venta<br />abre pronto</Flyer>
        {tk.opensAt && <p className="flyer mt-4 text-[24px] text-chrome">Abre el {tk.opensAt.toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' })}</p>}
        <p className="mt-4 max-w-[32ch] text-[17px] text-white/80">Creá tu cuenta ahora y comprá más rápido cuando abra la venta.</p>
        <PillLink href="/registro?next=/%23entradas" className="mt-auto w-full">Crear mi cuenta</PillLink>
      </>
    );
  }
  const extras = tk.lines.filter((l) => isExtra(l.t));
  return (
    <>
      <Flyer as="h2" className="text-white">Entradas</Flyer>
      {tk.closed && <p className="mt-3 text-[16px] font-semibold text-chrome">La venta está cerrada por ahora.</p>}
      {tk.promoterName && <p className="mt-2 text-[15px] text-white/80">Te atiende <b className="text-white">{tk.promoterName}</b>.</p>}
      <ScrollPane label="Entradas comunes" className="flex flex-col gap-6 pt-5 pb-16">
        {[...common, ...extras].map((l) => (
          <Fragment key={l.t.id}>
          {l === extras[0] && <div className={common.length ? 'mt-4 border-t border-line pt-6' : ''}>
            <h3 className="flyer text-[34px] text-white">Adicionales</h3>
            <p className="mt-1 text-[15px] text-white/80">No son entradas: para la fiesta necesitás la tuya aparte.</p>
          </div>}
          <ol aria-label={l.t.name} data-reveal-list="" className="flex flex-col">
            {l.all.map((b) => {
              const st = batchState(tk.db, b);
              const rules = batchRules(l.t, b, money);
              if (st === 'activa') return (
                <Plate as="li" key={b.id} className="my-2 px-4 pt-4 pb-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="flyer text-[28px]">{b.name}</p>
                    <p className="num shrink-0 text-[26px] leading-none font-extrabold [font-stretch:108%]">{b.free ? 'Gratis' : money(unitPrice(b) + unitFee(b))}</p>
                  </div>
                  {b.description?.trim() && <p className="muted mt-1.5 text-[15px]">{b.description.trim()}</p>}
                  {!!l.t.choices?.length && <p className="muted mt-2 text-[14px]"><ChoiceNote db={tk.db} t={l.t} /></p>}
                  {rules && <p className="muted mt-2 text-[14px]">{rules}</p>}
                  {unitCredit(l.t, b) > 0 && <p className="muted mt-1 text-[13px]">El saldo vale solo esa noche.</p>}
                  {tk.db.settings.showRemaining && <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-black/[.06] px-2.5 py-1 text-[13px] font-bold"><span aria-hidden className="size-1.5 rounded-full bg-current" />{available(b) === 1 ? `Queda 1 ${b.free ? 'QR disponible' : 'disponible'}` : `Quedan ${available(b)} ${b.free ? 'QR disponibles' : 'disponibles'}`}</p>}
                  {unitFee(b) > 0 && <p className="muted mt-1 text-[13px]">Incluye {money(unitFee(b))} de cargo de servicio.</p>}
                    <div className="mt-4 flex items-center justify-between gap-3">
                      <span />
                    {!tk.closed && <Stepper l={l} max={tk.maxFor(l)} change={tk.change} />}
                  </div>
                </Plate>
              );
              return (
                <li key={b.id} className={`web-card my-2 px-4 py-3 ${st === 'agotada' || st === 'cerrada' ? 'web-card-off' : ''}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span>
                      <span className={`flyer block text-[22px] ${st === 'agotada' || st === 'cerrada' ? 'text-white/60 line-through decoration-2' : 'text-white'}`}>{b.name}</span>
                    </span>
                    <span className="num shrink-0 text-[20px] font-extrabold text-white">{st === 'agotada' ? 'Agotada' : st === 'cerrada' ? 'Cerrada' : b.free ? 'Gratis' : money(unitPrice(b) + unitFee(b))}</span>
                  </div>
                  {b.description?.trim() && <p className="mt-1 text-[13px] text-white/60">{b.description.trim()}</p>}
                  {st === 'proxima' && <p className="mt-1 text-[13px] text-white/80">{b.opensAt ? `Abre el ${new Date(b.opensAt).toLocaleString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}` : 'Próxima tanda'}</p>}
                </li>
              );
            })}
            {!l.b && <li className="py-2 text-[15px] font-semibold text-white/70">{l.t.name}: {l.all.some((b) => batchState(tk.db, b) === 'proxima') ? 'próximamente' : l.all.length > 0 && l.all.every((b) => available(b) <= 0) ? 'agotado' : 'sin tandas abiertas'}</li>}
          </ol>
          </Fragment>
        ))}
      </ScrollPane>
      {toVip && (
        <button type="button" onClick={toVip} data-reveal="" className="mt-3 flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 web-card web-card-link px-4 py-3 text-left text-white">
          <span><span className="flyer block text-[22px]">{vipGroup ? '¿Vienen en grupo?' : '¿Vas al VIP?'}</span><span className="text-[15px] text-white/70">{vipNote ?? w.ev.texts.vipSubtitle}</span></span>
          <span className="grid size-10 shrink-0 place-items-center rounded-full ring-1 ring-white/40"><Icon name="chevron" size={18} /></span>
        </button>
      )}
    </>
  );
}
/** El plano de la fecha (F6.3), ya revisado; null si no tiene o no sirve. */
export function planOf(tk: Tk): Plan | null {
  const names: Record<string, string> = {};
  for (const l of tk.lines) if (l.t.kind === 'mesa') names[l.t.id] = l.t.name;
  return sanitizePlan(tk.db.settings.venuePlan, names);
}
/** Estado de cada mesa para el mapa, por id de entrada: elegida, libre, vendida o cerrada (sin tanda abierta). */
export function mapTables(lines: Line[]): Record<string, MapTable> {
  const out: Record<string, MapTable> = {};
  for (const l of lines) {
    if (l.t.kind !== 'mesa') continue;
    const state = isSoldOut(l) ? 'vendida' : !l.b ? 'cerrada' : l.q > 0 ? 'elegida' : 'libre';
    const was = soldPrice(l.all);
    const label = state === 'vendida' ? `vendida${was ? ` a ${money(was)}` : ''}` : state === 'cerrada' ? 'no disponible' : `${l.t.peoplePerUnit} personas, ${money(unitPrice(l.b!) + unitFee(l.b!))}${state === 'elegida' ? ', elegida' : ''}`;
    out[l.t.id] = { state, label };
  }
  return out;
}
/** Resumen del VIP para el botón de Entradas y la cabecera: cuántas mesas quedan y si queda algo para vender. */
export function vipSummary(vip: Line[]) {
  const mesas = vip.filter((l) => l.t.kind === 'mesa');
  const left = mesas.filter((l) => !isSoldOut(l)).length;
  const othersOpen = vip.some((l) => l.t.kind !== 'mesa' && l.b);
  return { mesas, left, allSold: mesas.length > 0 && left === 0, othersOpen };
}
const vipOpen = (vip: Line[]) => { const on = vip.filter((l) => l.b); return on.length ? on : vip; };
const withCredit = (list: Line[]) => list.filter((l) => unitCredit(l.t, l.b) > 0).length;
/** ¿El VIP es para venir en grupo (mesas o promos), o son entradas de a una? */
export const vipForGroups = (vip: Line[]) => vipOpen(vip).some((l) => l.t.kind === 'mesa' || l.t.peoplePerUnit > 1);
/** Lo que hay de verdad en el VIP: mesas solo si hay mesas, consumo solo si lo traen (decisión 024). */
export function vipOffer(vip: Line[]): string {
  const list = vipOpen(vip), tables = list.some((l) => l.t.kind === 'mesa'), others = list.some((l) => l.t.kind !== 'mesa'), credit = withCredit(list);
  return `${tables && others ? 'Mesas y entradas VIP' : tables ? 'Mesas VIP' : 'Entradas con acceso al VIP'}${!credit ? '' : credit === list.length ? ', con consumo incluido' : ', algunas con consumo incluido'}`;
}
/** Nombre de la pestaña: "Mesas y VIP" solo si hay mesas (o si el dueño escribió otro título). */
export const vipTab = (vip: Line[], w: WebLook) => {
  const title = w.ev.texts.vipTitle;
  return title && (title !== BASE_TEXTS.vipTitle || vip.some((l) => l.t.kind === 'mesa')) ? title : 'VIP';
};
function vipIntro(vip: Line[]): string {
  const list = vipOpen(vip);
  return `Acceso al VIP${withCredit(list) === list.length ? ' y consumo incluido' : ''}.${vipForGroups(vip) ? ' Un QR para todo el grupo.' : ''}`;
}
export function Vip({ tk, w, vip }: { tk: Tk; w: WebLook; vip: Line[] }) {
  const t = w.ev.texts;
  const tables = mapTables(vip);
  const { mesas, left, allSold, othersOpen } = vipSummary(vip);
  // Ordenado: primero lo que se puede comprar; lo vendido queda abajo, junto y compacto.
  const open = vip.filter((l) => !isSoldOut(l));
  const gone = vip.filter((l) => isSoldOut(l));
  const plan = planOf(tk);
  const onPlan = !!plan && plan.tables.some((s) => s.ticketTypeId && tables[s.ticketTypeId]);
  const pick = (id: string) => {
    const l = vip.find((x) => x.t.id === id);
    if (l && !tk.closed) tk.change(l.t.id, l.q > 0 ? -l.q : 1);
  };
  return (
    <>
      <div className="vip-heading">
        <Flyer as="h2" size="xl" className="text-white">{t.vipTitle && t.vipTitle !== BASE_TEXTS.vipTitle ? t.vipTitle : 'VIP'}</Flyer>
        <svg aria-hidden="true" className="vip-spark" viewBox="0 0 64 64" fill="currentColor"><path d="M32 0c0 23-9 32-32 32 23 0 32 9 32 32 0-23 9-32 32-32C41 32 32 23 32 0Z" /></svg>
      </div>
      {!allSold && <p className="mt-2 text-[16px] text-white/75">{mesas.length ? <><b className="text-white">{left === 1 ? 'Queda 1 mesa' : `Quedan ${left} de ${mesas.length} mesas`}</b>.</> : vipIntro(vip)}</p>}
      <ScrollPane label="Opciones VIP" className="pt-4 pb-16">
      {allSold && (
        <div role="status" className="mr-6 mb-2 rounded-[18px] border border-chrome/25 bg-bg px-5 pt-7 pb-6 text-center">
          <p className="flyer neon-sign text-[clamp(72px,22vw,104px)] leading-[.85]">Sold<br />out</p>
          <p className="mt-5 text-[17px] font-semibold text-white">{othersOpen ? t.vipAllSoldOutTitle : 'Se vendió todo el VIP.'}</p>
          <p className="mt-1 text-[15px] text-white/70">{othersOpen ? t.vipOnlyVouchersLeft : t.vipAllSoldOutBody}</p>
        </div>
      )}
      {open.length > 0 && (
      <ul data-reveal-list="" className="flex flex-col gap-4 px-1 pt-3 pr-6">
        {open.map((l) => {
          const credit = unitCredit(l.t, l.b);
          const off = !l.b;
          const chosen = l.q > 0;
          const icon = ticketCardIcon(l.t.cardIcon);
          return (
            <li key={l.t.id} className={`vip-ticket relative flex min-h-[112px] flex-wrap items-end justify-between gap-x-3 gap-y-2 rounded-[18px] border px-4 py-4 ${off ? 'is-off opacity-65' : chosen ? 'is-chosen text-black' : ''}`}>
              <TicketCardIcon name={l.t.cardIcon} className="absolute -right-4 -top-2 z-10" />
              <span className={`min-w-0 flex-[1_1_150px] ${icon ? 'pr-8' : ''}`}>
                <span className={`flyer block text-[28px] leading-none ${off ? 'text-white/50' : chosen ? '' : 'text-white'}`}>{l.t.name}</span>
                <span className={`flyer num mt-2 block text-[32px] ${off ? 'text-white/50' : chosen ? 'text-black' : 'text-white'}`}>{off ? (typeState(tk.db, l.t) === 'cerrada' ? 'Cerrada' : l.t.kind === 'mesa' ? 'Vendida' : 'Agotada') : money(unitPrice(l.b!) + unitFee(l.b!))}</span>
                {l.b && unitFee(l.b) > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Incluye {money(unitFee(l.b))} de cargo de servicio.</span>}
                <span className={`mt-2 block text-[14px] leading-snug ${chosen ? 'text-black/70' : 'text-white/75'}`}>{l.t.peoplePerUnit === 1 ? '1 persona' : `${l.t.peoplePerUnit} personas`}{credit ? `, ${money(credit)} de consumo` : ''}</span>
                {l.t.kind === 'mesa' && l.b && l.b.quota > 1 && tk.db.settings.showRemaining && <span className={`mt-0.5 block text-[13px] font-bold ${chosen ? 'text-black/70' : 'text-white/80'}`}>{available(l.b) === 1 ? 'Queda 1 mesa' : `Quedan ${available(l.b)} mesas`}</span>}
                {[l.t.detail, l.b?.description].map((x) => x?.trim()).filter(Boolean).map((x) => <span key={x} className={`mt-0.5 block text-[13px] leading-snug ${chosen ? 'text-black/70' : 'text-white/65'}`}>{x}</span>)}
                {credit > 0 && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>El saldo vale solo esa noche.</span>}
                {l.b && <ChoiceNote db={tk.db} t={l.t} className={`mt-1 text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`} />}
                {l.b?.entryUntil && <span className={`mt-1 block text-[13px] ${chosen ? 'text-black/70' : 'text-white/80'}`}>Entrás hasta las {l.b.entryUntil}.</span>}
              </span>
                <span className="ml-auto flex shrink-0 flex-col items-end">
                {!off && !tk.closed && (l.t.kind === 'mesa' && !tk.owner && tk.maxFor(l) <= 1
                  ? <Pill size="sm" tone={chosen ? 'dark' : 'solid'} onClick={() => tk.change(l.t.id, chosen ? -1 : 1)} aria-pressed={chosen} aria-label={`${chosen ? 'Quitar' : 'Reservar'} ${l.t.name}`}>{chosen ? 'Elegida' : 'Reservar'}</Pill>
                  : <Stepper l={l} max={tk.maxFor(l)} change={tk.change} light={!chosen} />)}
              </span>
            </li>
          );
        })}
      </ul>
      )}
      {gone.length > 0 && (
        <section aria-label={allSold ? 'Mesas vendidas' : 'Vendidas'} className="pt-6 pr-6">
          <p className="flyer mb-3 px-1 text-[20px] text-white/60">{allSold && !othersOpen ? 'Todo vendido' : gone.length === 1 ? 'Ya se vendió' : `Ya se vendieron ${gone.length}`}</p>
          <ul data-reveal-list="" className="grid grid-cols-2 gap-3">
            {gone.map((l) => (
              <li key={l.t.id} className="sold-card flex min-h-[92px] flex-col justify-between rounded-[16px] border border-white/10 px-4 py-3">
                <span className="flyer block text-[20px] leading-none text-white/55">{l.t.name}</span>
                <span className="mt-3 flex flex-wrap items-end justify-between gap-2">
                  <span className="flex flex-col text-[13px] leading-tight text-white/45">
                    {soldPrice(l.all) !== undefined && <span className="num text-[15px] font-bold text-white/70">{money(soldPrice(l.all)!)}</span>}
                    <span>{l.t.peoplePerUnit} pers.</span>
                  </span>
                  <span className="flyer rounded-full border border-chrome/45 px-2.5 pt-1 pb-[3px] text-[14px] text-chrome">{l.t.kind === 'mesa' ? 'Vendida' : 'Agotada'}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {plan && onPlan && <figure className="mt-6 mb-2 pr-6">
        <figcaption className="flyer mb-3 px-1 text-[20px] text-white">Mapa de mesas</figcaption>
        <div className="overflow-hidden rounded-[18px] border border-white/15 bg-black">
          <Suspense fallback={null}><PlanMap plan={plan} tables={tables} onPick={tk.closed ? undefined : pick} title={`Mapa de mesas${tk.db.event.venue ? ` de ${tk.db.event.venue}` : ''}`} /></Suspense>
        </div>
        <Suspense fallback={null}><PlanLegend hint={!tk.closed && !allSold} /></Suspense>
      </figure>}
      {plan && !onPlan && <div className="mt-5 pr-6"><MapButton tk={tk} /></div>}
      </ScrollPane>
    </>
  );
}
export function Stepper({ l, max, change, light = false }: { l: Line; max: number; change: (id: string, d: number) => void; light?: boolean }) {
  const tone = light ? 'bg-white text-black' : 'bg-black text-white';
  return l.q === 0 ? (
    <Pill tone={light ? 'solid' : 'dark'} size="sm" className="web-stepper" disabled={max < 1} onClick={() => change(l.t.id, 1)} aria-label={`Agregar ${l.t.name}`}>Agregar</Pill>
  ) : (
    <span className={`web-stepper flex h-11 items-center rounded-[var(--web-btn-radius,9999px)] ${tone}`}>
      <button type="button" className="web-action web-step grid size-11 place-items-center rounded-[inherit] text-xl font-bold focus-visible:outline-offset-[-3px]" onClick={() => change(l.t.id, -1)} aria-label={`Quitar ${l.t.name}`}>−</button>
      <span className="num w-6 text-center text-[18px] font-bold" aria-live="polite">{l.q}</span>
      <button type="button" className="web-action web-step grid size-11 place-items-center rounded-[inherit] text-xl font-bold focus-visible:outline-offset-[-3px] disabled:opacity-30" disabled={l.q >= max} onClick={() => change(l.t.id, 1)} aria-label={`Agregar otra ${l.t.name}`}>+</button>
    </span>
  );
}
/**
 * La noche: los datos y, si el dueño deja el lineup pegado a esta sección (lo normal), el lineup abajo.
 * `artists` null = el lineup tiene su propio capítulo o está apagado.
 */
export function Night({ tk, w, artists, faqOn }: { tk: Tk; w: WebLook; artists: WebLook['ev']['lineup'] | null; faqOn: boolean }) {
  const ev = tk.db.event;
  const db = tk.db.event.doorsOpen?.trim();
  const doors = customDoors(w) || (db && !/confirmar/i.test(db) ? db : '');
  const instagram = w.brand.instagram;
  const facts: [string, string][] = [
    ['Cuándo', `${dateLong(ev.date)}${doors ? `, ${doorsPhrase(doors)}` : ''}`],
    ['Dónde', `${ev.venue}${placeOf(ev.address, ', ')}`],
    ...(w.brand.ageNote ? [['Para entrar', w.brand.ageNote] as [string, string]] : []),
    ...(w.ev.genres.length ? [['Música', w.ev.genres.join(', ')] as [string, string]] : []),
  ];
  return (
    <>
      <Flyer as="h2" className="text-white">La noche</Flyer>
      <ScrollPane label="La noche" className="-mx-1 px-1 pb-16">
      <dl className="mt-4 flex flex-col">
        {facts.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-3">
            <dt className="text-[14px] text-white/60">{k}</dt>
            <dd className="text-right text-[17px] font-semibold text-white">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-10 flex flex-col gap-4">
        {artists && (!artists.length
          ? <p className="flyer text-[34px] text-white">Line-up<br /><span className="text-chrome">muy pronto</span></p>
          : w.custom ? <Suspense fallback={<LoadingState label="Cargando el line-up…" />}><RichLineup artists={artists} /></Suspense>
          : <ul data-reveal-list="">{artists.map((a) => <li key={a.id}><a href={`https://instagram.com/${a.instagram}`} target="_blank" rel="noopener" className="flyer text-[34px] text-white underline-offset-4 hover:underline">{a.name}</a><span className="mt-1 block text-[15px] text-white/70">{a.role}</span></li>)}</ul>)}
        <div className="flex flex-wrap gap-2">
          {instagram && <PillLink href={`https://instagram.com/${instagram}`} target="_blank" rel="noopener" tone="outline" size="md">@{instagram}</PillLink>}
          {planOf(tk) && <MapButton tk={tk} />}
          {faqOn && <PillLink href="#preguntas" tone="outline" size="md">Preguntas</PillLink>}
        </div>
      </div>
      </ScrollPane>
    </>
  );
}
/** El plano de la sede de esta noche, en grande, para ubicar barra, pista y mesas. */
export function MapButton({ tk, label }: { tk: Tk; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(false);
  const [zoom, setZoom] = useState(false);
  const plan = planOf(tk);
  const title = tk.db.event.venue ? `Mapa de ${tk.db.event.venue}` : 'Mapa del lugar';
  useEffect(() => setMounted(true), []);
  // El diálogo va fuera de la tira de capítulos: si no, al abrirse la tira se desplaza y lo oculta.
  return (
    <>
      <Pill tone="outline" size="md" onClick={() => ref.current?.showModal()}>{label ?? title}</Pill>
      {mounted && createPortal(<dialog ref={ref} aria-label={title} onClose={() => setZoom(false)} onClick={(e) => { if (e.target === e.currentTarget) ref.current?.close(); }} className="m-auto w-[min(720px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-y-auto web-card web-card-xl p-5 text-white backdrop:bg-black/80">
        <div className="sticky -top-5 z-10 -mx-5 -mt-5 mb-3 flex items-center justify-between gap-3 bg-surface px-5 py-4">
          <Flyer as="h2" size="md">{title}</Flyer>
          <Pill size="icon" tone="outline" onClick={() => ref.current?.close()} aria-label="Cerrar el mapa"><Icon name="close" size={20} /></Pill>
        </div>
        {plan && <>
          <Pill tone="outline" size="head" aria-pressed={zoom} onClick={() => setZoom(!zoom)} className="mb-3">{zoom ? 'Ajustar a pantalla' : 'Ampliar plano'}</Pill>
          <div className="overflow-x-auto overscroll-contain rounded-[var(--radius-box)]" tabIndex={zoom ? 0 : undefined} role="region" aria-label={`${title}, se puede desplazar`}>
            <div className={zoom ? 'w-[200%] max-w-[1400px]' : 'w-full'}>
              <Suspense fallback={null}><PlanMap plan={plan} tables={mapTables(tk.lines)} onPick={tk.closed ? undefined : (id) => { const l = tk.lines.find((x) => x.t.id === id); if (l) tk.change(id, l.q ? -l.q : 1); }} title={title} /></Suspense>
            </div>
          </div>
          {plan.tables.some((s) => s.ticketTypeId) && <Suspense fallback={null}><PlanLegend /></Suspense>}
        </>}
      </dialog>, document.body)}
    </>
  );
}
export function Loading({ error }: { error?: string | null }) {
  return error
    ? <p className="my-auto text-center text-[17px] text-white/85">No pudimos cargar las entradas. Revisá tu conexión y volvé a abrir la página.</p>
    : <LoadingState label="Cargando las entradas…" className="my-auto" />;
}
