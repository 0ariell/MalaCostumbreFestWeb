import { BrandLogoSources, isBrandLogo } from '@/components/ui/BrandLogo';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { activeEventId, sandboxEventId, selectPublicHomeEvent, supabaseKey, supabaseUrl } from '@/config/supabase';
import { SITE_SEED, type SiteIdentity } from '@/config/siteIdentity';
import { LoadingState } from '@/components/ui/LoadingState';
import { readPublicHome, type PublicHome as Home } from '@/lib/domain/publicHome';
import { setHomeEvents } from '@/lib/data/supabase/publicEvents';
import { isEditorPreview, type Published } from './webLook';
import { linkFecha, takeBoot, type Boot } from '@/lib/domain/boot';

export default function PublicHome() {
  const [content, setContent] = useState<ReactNode>(null);
  const [account, setAccount] = useState<ReactNode>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    const date = linkFecha(location.pathname, location.search);
    const preview = isEditorPreview();
    let snapshot: Home | undefined;
    // F4.4: la portada, el catálogo y lo publicado ya vienen en la página (si son de esta fecha y recientes).
    // Si la página se recargó porque cambió la fecha, el bloque puede ser el viejo (caché): esa vez se ignora.
    let skipBoot = false;
    try { skipBoot = sessionStorage.getItem(RELOADED) === '1'; sessionStorage.removeItem(RELOADED); } catch { /* sin almacenamiento */ }
    let boot: Boot | null = preview || sandboxEventId || skipBoot ? null : takeBoot();
    if (boot?.home.event) primeEvent(boot.home.event.id, boot);
    // Cuánto tiene el dato de la página: corrige el aviso de fin de fecha (el caché lo pudo guardar unos segundos).
    let bootAge = boot ? Math.max(0, Date.now() - Date.parse(boot.home.server_now)) : 0;
    let nextEnd = Infinity;

    async function mountEvent(id: string) {
      selectPublicHomeEvent(id);
      const url = new URL(location.href);
      const slug = url.searchParams.get('r');
      // El código de la pública se valida mientras baja la portada; queda en la dirección antes de mostrarla.
      const [{ default: Landing }, { default: AccountLink }] = await Promise.all([
        import('./StoryLanding'), import('./AccountLink'),
        slug && !preview && !sandboxEventId ? canonicalRef(id, slug).then((canonical) => {
          if (canonical) url.searchParams.set('r', canonical);
          else url.searchParams.delete('r');
          history.replaceState(null, '', url.pathname + url.search + url.hash);
        }) : undefined,
      ]);
      if (!live) return;
      setAccount(<AccountLink />);
      setContent(<Suspense fallback={<LoadingState fullPage brand label="Cargando la fecha…" />}><Landing /></Suspense>);
      if (!preview) void import('@/lib/analytics/track').then(({ startTracking }) => startTracking());
    }

    function schedule(home: Home, retry = false) {
      window.clearTimeout(timer);
      const until = home.event ? Date.parse(home.event.ends_at) - Date.parse(home.server_now) - bootAge : Infinity;
      bootAge = 0;
      if (!retry) nextEnd = Date.now() + until;
      const delay = retry ? 15000 : Math.min(60000, Math.max(1000, until));
      timer = window.setTimeout(refresh, delay);
    }

    let refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const home = boot?.home ?? await readPublicHome(supabaseUrl, supabaseKey, date);
        boot = null;
        if (!live) return;
        if (snapshot) {
          if (snapshot.event?.id !== home.event?.id) {
            try { sessionStorage.setItem(RELOADED, '1'); } catch { /* sin almacenamiento */ }
            return location.reload();
          }
          setError(false);
          schedule(home);
          return;
        }
        snapshot = home;
        setHomeEvents(home.events);
        if (home.event) await mountEvent(home.event.id);
        else {
          const { applyLook, lookFrom } = await import('./webLookFull');
          if (!live) return;
          const look = lookFrom({ marca: home.brand, fecha: null });
          applyLook(look);
          setAccount(<a className="web-action account-enter-face" href="/mi-cuenta">Mis entradas</a>);
          setContent(<ComingSoon identity={look.brand.identity} direct={!!date} />);
        }
        if (live) schedule(home);
      } catch {
        if (!live) return;
        if (snapshot && contentReady) {
          if (Date.now() >= nextEnd) setError(true);
          schedule(snapshot, true);
        } else setError(true);
      } finally {
        refreshing = false;
      }
    }

    const recheck = () => {
      if (snapshot && document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        void refresh();
      }
    };
    document.addEventListener('visibilitychange', recheck);
    let contentReady = false;
    const initial = preview || sandboxEventId ? mountEvent(activeEventId) : refresh();
    void initial.then(() => { contentReady = true; }, () => { if (live) setError(true); });
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);

  const accountHost = document.querySelector('[data-home-account]');
  return <>
    {accountHost && account && createPortal(account, accountHost)}
    {error ? (
      <section className="mx-auto max-w-lg px-6 py-24 text-center" role="status">
        <p>No pudimos cargar la portada.</p>
        <button className="mt-4 min-h-11 underline" onClick={() => location.reload()}>Reintentar</button>
      </section>
    ) : content ?? <LoadingState fullPage brand identity={SITE_SEED.identity} label="Cargando la portada…" />}
  </>;
}

const RELOADED = 'mc-portada-recargada';

/** El código vigente de una pública (cambió de link, mayúsculas); null si no existe o no se pudo validar. */
async function canonicalRef(id: string, slug: string): Promise<string | null> {
  try {
    const query = new URLSearchParams({ p_event: id, p_slug: slug, apikey: supabaseKey });
    const result = await fetch(`${supabaseUrl}/rest/v1/rpc/public_promoter_ref?${query}`, { signal: AbortSignal.timeout(3000) });
    const canonical: unknown = result.ok ? await result.json() : null;
    return typeof canonical === 'string' ? canonical : null;
  } catch { return null; }
}

/** Deja listos, para la fecha que vino en la página, el catálogo (store.ts) y lo publicado (webLook.ts). */
function primeEvent(id: string, boot: Boot) {
  if (boot.catalog !== undefined) {
    window.__mcCatalogId = id;
    window.__mcCatalog = Promise.resolve(new Response(JSON.stringify(boot.catalog), { headers: { 'Content-Type': 'application/json' } }));
  }
  if (boot.published !== undefined) {
    const d = (boot.published ?? null) as Published | null;
    window.__mcWebId = id;
    window.__mcWebDone = { d };
    window.__mcWeb = Promise.resolve(d);
  }
}

function ComingSoon({ identity, direct }: { identity: SiteIdentity; direct: boolean }) {
  return (
    <section className="relative isolate grid min-h-[65svh] place-items-center overflow-hidden px-6 py-16 text-center">
      <div className="smoke pointer-events-none absolute inset-0 -z-10 opacity-65" aria-hidden="true" />
      <div>
        {identity.coverLogo && <picture>{isBrandLogo(identity.coverLogo) && <BrandLogoSources sizes="min(70vw, 420px)" />}<img className="mx-auto mb-8 w-[min(70vw,420px)]" src={identity.coverLogo} alt={identity.name} /></picture>}
        <h1 className="flyer text-[clamp(3.25rem,12vw,9rem)] leading-[.88]">{direct ? 'Fecha no disponible' : 'Próximamente'}</h1>
        {direct
          ? <a className="mt-5 inline-flex min-h-11 items-center underline" href="/">Volver al inicio</a>
          : <p className="mt-5 text-lg text-muted">Volvemos pronto.</p>}
      </div>
    </section>
  );
}
