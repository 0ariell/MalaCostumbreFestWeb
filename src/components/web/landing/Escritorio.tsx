import { Suspense, useState } from 'react';
import { type Line } from '../useTickets';
import { Pill, PillLink } from '../ui';
import { BASE_AGE, BASE_TEXTS, sectionOn, type WebLook } from '../webLook';
import { longDate } from '@/lib/data/supabase/events';
import { NightPicker, flyerDate } from '../NightPicker';
import type { PublicEvent } from '@/lib/data/supabase/publicEvents';
import { HeroMedia, type Tk, coverOf, dateLong, placeOf, customDoors, doorsPhrase } from './comun';
import { Batches, Vip } from './Ventas';
import { CoverLogo, Countdown } from './Portada';

/** Nebulosas de luz en CSS, sin texturas ampliadas, detrás de todos los capítulos. */
export function FlyerAtmosphere() {
  return (
    <div className="flyer-atmosphere" aria-hidden="true">
      <svg className="flyer-stars" viewBox="0 0 600 900" fill="currentColor">
        <path d="M18 240q0 8-8 9 8 1 8 9 1-8 9-9-8-1-9-9ZM580 710q0 12-12 14 12 1 12 14 2-13 14-14-12-2-14-14ZM580 360q0 5-5 6 5 1 5 6 1-5 6-6-5-1-6-6Z" />
      </svg>
    </div>
  );
}
export function DesktopLanding({ tk, w, common, vip, presale, nights, withNight, faqOn }: { tk: Tk; w: WebLook; common: Line[]; vip: Line[]; presale: boolean; nights: PublicEvent[]; withNight: boolean; faqOn: boolean }) {
  const ev = tk.db.event;
  const [category, setCategory] = useState<'general' | 'vip'>('general');
  const vipOn = vip.length > 0 && sectionOn(w.ev, 'vip');
  // Sin entradas comunes (todo es VIP): se muestra solo el VIP, sin el selector General / VIP.
  const onlyVip = tk.load.ready && common.length === 0 && !tk.lines.some((l) => l.t.sector === 'extra') && vipOn;
  const tagline = w.ev.texts.tagline;
  const age = w.brand.ageNote;
  return (
    <section aria-label={w.brand.identity.name ? `Fecha y entradas de ${w.brand.identity.name}` : 'Fecha y entradas'} data-original-landing className="relative hidden overflow-hidden lg:block">
      {w.ev.heroVideo && <Suspense fallback={null}><HeroMedia video={w.ev.heroVideo} poster={coverOf(tk)} buttonClass="right-6 top-6" /></Suspense>}
      <div className="relative mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1.15fr)_minmax(400px,.85fr)] items-start gap-12 px-10 py-10 xl:gap-20 xl:px-16">
        <div className="flex min-w-0 flex-col pt-6">
          <NightPicker list={nights} className="mb-6" />
          <CoverLogo hero={w.ev.hero} identity={w.brand.identity} />
          <h1 className="flyer mt-2 text-[clamp(64px,6.4vw,100px)]">{longDate(ev.date).split(' ')[0]} {flyerDate(ev.date).split(' ')[1]}<span className="mt-2 block text-chrome">{ev.venue}.</span></h1>
          {tagline && <p data-reveal="" className="mt-5 max-w-[26ch] text-[22px] leading-snug">{tagline === BASE_TEXTS.tagline ? <>La noche se nos hizo<br />mala costumbre…</> : tagline}</p>}
          {(!w.ev.hero?.hideCountdown || age) && <div data-reveal="" className="mt-6 flex items-center gap-6">{!w.ev.hero?.hideCountdown && <Countdown to={ev.date} />}{age && <span className="max-w-[15ch] text-sm text-muted">{age === BASE_AGE ? <>Mayores de 18.<br />QR y DNI físico.</> : age}</span>}</div>}
          {faqOn && <PillLink href="#preguntas" size="head" tone="outline" className="mt-6 self-start">Preguntas frecuentes</PillLink>}
        </div>
        <div className="flex h-[clamp(590px,calc(100vh-160px),800px)] min-h-0 flex-col overflow-hidden web-card web-card-xl web-card-glass p-6 xl:p-8">
          {vipOn && !onlyVip && <div role="group" aria-label="Tipo de entrada" className="mb-6 grid grid-cols-2 gap-2 rounded-full border border-line p-1">
            {(['general', 'vip'] as const).map((c) => <Pill key={c} size="head" tone={category === c ? 'chrome' : 'quiet'} aria-pressed={category === c} onClick={() => setCategory(c)}>{c === 'general' ? 'General' : w.ev.texts.vipTitle || 'Mesas y VIP'}</Pill>)}
          </div>}
          {(onlyVip || category === 'vip') && vipOn ? <Vip tk={tk} w={w} vip={vip} /> : <Batches tk={tk} w={w} common={common} presale={presale} />}
        </div>
      </div>
      {withNight && <NightStrip tk={tk} w={w} />}
    </section>
  );
}
/** "La noche" en la compu: fecha, lugar e ingreso al pie de la portada. */
export function NightStrip({ tk, w, compact = false }: { tk: Tk; w: WebLook; compact?: boolean }) {
  const ev = tk.db.event;
  return (
    <div className={compact ? 'grid gap-3 border-t border-line py-4 text-sm' : 'relative mx-auto grid max-w-[1400px] grid-cols-3 gap-10 border-t border-line px-16 py-8 text-sm'}>
      <p className="text-muted">Fecha<span className="mt-1 block font-semibold text-white">{dateLong(ev.date)}{customDoors(w) ? `, ${doorsPhrase(customDoors(w))}` : ''}</span></p>
      <p className="text-muted">Lugar<span className="mt-1 block font-semibold text-white">{ev.venue}{placeOf(ev.address, ' · ')}</span></p>
      {w.brand.ageNote && <p className="text-muted">Ingreso<span className="mt-1 block font-semibold text-white">{w.brand.ageNote}</span></p>}
    </div>
  );
}
