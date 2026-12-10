import { BrandLogoSources, brandLogoSizes, isBrandLogo } from '@/components/ui/BrandLogo';
import { Suspense, useEffect, useState } from 'react';
import { available, unitCredit, unitFee, unitPrice } from '@/lib/domain/batches';
import type { Batch } from '@/lib/domain/types';
import type { WebHero } from '@/lib/domain/webContent';
import type { SiteIdentity } from '@/config/siteIdentity';
import { money } from '@/lib/domain/money';
import { Icon } from '@/components/ui/Icon';
import { type Line } from '../useTickets';
import { Pill, Plate } from '../ui';
import { type WebLook } from '../webLook';
import { NightPicker, flyerDate } from '../NightPicker';
import type { PublicEvent } from '@/lib/data/supabase/publicEvents';
import { HeroMedia, type Tk, coverOf } from './comun';

export function CoverLogo({ hero, identity, mobile = false, override, alt }: { hero?: WebHero; identity: SiteIdentity; mobile?: boolean; override?: string; alt?: string }) {
  const size = hero?.logoSize ?? 'normal';
  const phone = { compact: 240, normal: 320, large: 375 }[size], desktop = { compact: 410, normal: 540, large: 650 }[size];
  const width = mobile ? phone : desktop;
  const logo = override || hero?.logo || identity.coverLogo;
  if (!logo) return null;
  const original = isBrandLogo(logo);
  return <picture data-hero-logo="" data-reveal="" data-reveal-kind="logo" className={mobile ? 'mt-7 block w-full shrink-0 px-2' : undefined}>
    {original && <BrandLogoSources sizes={brandLogoSizes(phone, desktop)} />}
    <img src={logo} alt={alt ?? identity.name} width="1705" height="922" style={{ maxWidth: width }}
      className={`${mobile ? 'mx-auto ' : ''}w-full ${!original ? 'aspect-[1705/922] object-contain' : ''}`} fetchPriority="high" />
  </picture>;
}
/** Lo que más apura, con datos reales: la tanda activa con pocos lugares o las tandas que ya se fueron. */
export function urgency(common: Line[], w: WebLook): string | null {
  const gone = common.flatMap((l) => l.all).filter((b) => available(b) <= 0).length;
  return gone ? (gone === 1 ? w.ev.texts.firstBatchGone || null : `Ya se fueron ${gone} tandas`) : null;
}
export function Cover({ tk, w, common, vip, nights, next }: { tk: Tk; w: WebLook; common: Line[]; vip: Line[]; nights: PublicEvent[]; next: () => void }) {
  const ev = tk.db.event;
  const active = [...common, ...vip].map((l) => l.b).filter((b): b is Batch => !!b);
  const from = active.filter((b) => !b.free).map((b) => unitPrice(b) + unitFee(b)).sort((a, b) => a - b)[0];
  const freeOpen = active.some((b) => b.free);
  const alert = tk.load.ready ? urgency(common, w) : null;
  // La entrada más barata y lo que trae para la barra (el gancho de la portada).
  const cheapest = [...common, ...vip].filter((l) => l.b && !l.b.free).sort((x, y) => unitPrice(x.b!) + unitFee(x.b!) - (unitPrice(y.b!) + unitFee(y.b!)))[0];
  const credit = cheapest ? unitCredit(cheapest.t, cheapest.b ?? undefined) : null;
  const cta = tk.load.ready && !tk.lines.length ? 'Cuándo abre la venta' : freeOpen ? 'Sacar mi QR GRATIS' : from ? `Sacá tu entrada a partir de ${money(from)}` : 'Ver entradas';
  const buy = (
    <Pill onClick={next} className="relative w-full">
      {cta}
      <Icon name="chevron" size={18} />
    </Pill>
  );
  const buyFirst = w.ev.hero?.mobileOrder === 'action-first';
  const purchase = (
    <div data-reveal-list="" className={`${buyFirst ? 'mt-1' : 'mt-auto'} flex w-full shrink-0 flex-col items-center gap-3 pt-4`}>
      {from && !freeOpen ? (
        <Plate className="flex w-full items-center justify-between gap-3 py-3 pr-3 pl-5">
          <span className="min-w-0">
            <span className="flyer block text-[clamp(34px,10vw,44px)] leading-none">{money(from)}</span>
            <span className="mt-1 block text-[14px] leading-tight font-semibold">{credit ? `Incluye ${money(credit)} para la barra` : 'Entrada general'}</span>
          </span>
          <Pill tone="dark" size="md" onClick={next} className="shrink-0">Comprar<Icon name="chevron" size={16} /></Pill>
        </Plate>
      ) : buy}
      {alert && <p className="flyer text-center text-[20px] text-chrome">{alert}</p>}
    </div>
  );
  return (
    <>
      {w.ev.heroVideo && <Suspense fallback={null}><HeroMedia video={w.ev.heroVideo} poster={coverOf(tk)} /></Suspense>}
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto pt-1 pb-5">
        <NightPicker list={nights} className="mb-3 w-full justify-center" />
        {/* Con la compra arriba (fechas con anuncios, decisión 015) sin el aire de arriba: fecha, precio y "Comprar" entran en la vista previa de Instagram (360 px). */}
        <h1 className={`flyer ${buyFirst ? 'mt-2' : 'mt-[clamp(0px,calc(100svh-780px),54px)]'} grid min-h-14 shrink-0 place-items-center text-center text-[clamp(38px,11.5vw,52px)] leading-none text-white`}>{flyerDate(ev.date)} · {ev.venue}</h1>
        {buyFirst && purchase}
        <CoverLogo hero={w.ev.hero} identity={w.brand.identity} mobile />
        {!buyFirst && purchase}
        {(!w.ev.hero?.hideCountdown || w.ev.texts.tagline) && <div data-reveal-list="" className="mt-auto flex shrink-0 flex-col items-center gap-3 pt-5">
          {w.ev.texts.tagline && <p className="text-center text-[15px] text-chrome">{w.ev.texts.tagline}</p>}
          {!w.ev.hero?.hideCountdown && <Countdown to={ev.date} />}
        </div>}
      </div>
    </>
  );
}
/** Cuenta regresiva en una placa: días, horas, minutos. */
export function Countdown({ to, done = 'La noche ya empezó' }: { to: string; done?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(id); }, []);
  const ms = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [[Math.floor(ms / 864e5), 'días'], [Math.floor(ms / 36e5) % 24, 'horas'], [Math.floor(ms / 6e4) % 60, 'min']];
  if (!ms) return <Plate className="flyer px-6 py-3 text-[34px]">{done}</Plate>;
  return (
    <Plate className="flex items-start gap-4 px-6 pt-3 pb-3" >
      <span role="timer" className="sr-only">Faltan {parts[0][0]} días, {parts[1][0]} horas y {parts[2][0]} minutos</span>
      {parts.map(([n, l], i) => (
        <span key={l} aria-hidden className={`flex flex-col items-center ${i ? 'border-l border-black/10 pl-4' : ''}`}>
          <span className="num text-[36px] leading-none font-extrabold [font-stretch:110%]">{String(n).padStart(2, '0')}</span>
          <span className="muted mt-0.5 text-[12px] font-medium">{l}</span>
        </span>
      ))}
    </Plate>
  );
}
