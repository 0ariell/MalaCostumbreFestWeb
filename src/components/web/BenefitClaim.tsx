import { useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { benefits, describeBenefit, type BenefitPreview } from '@/lib/data/supabase/benefits';
import { Flyer, Moment, Pill, PillLink, WebPage } from './ui';
import { LoadingState } from '@/components/ui/LoadingState';
import { withBoundary } from '@/lib/monitoring';

/**
 * Link de beneficio (plan 14 · §6): muestra qué es; con cuenta se reclama con un toque y queda en
 * "Mis beneficios"; sin cuenta, se guarda el código y se reclama solo al ingresar o registrarse.
 */
function BenefitClaim() {
  const { user, ready } = useSession();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [p, setP] = useState<BenefitPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(location.search).get('c');
    setToken(t);
    if (t) { benefits.setPending(t); void benefits.preview(t).then((r) => {
      if (!r.ok) { setError(r.error); return; }
      setP(r.value);
      if (r.value.state !== 'disponible') benefits.clearPending();
    }); }
  }, []);

  async function claim() {
    if (!token) return;
    setBusy(true);
    const r = await benefits.claim(token);
    setBusy(false);
    if (r.ok) setDone(true); else setError(r.error);
  }

  if (token === undefined || (token && !p && !error)) return <WebPage><LoadingState label="Buscando tu beneficio…" detail="Comprobando el enlace que abriste." className="min-h-72 items-center text-center" /></WebPage>;
  if (!token) return <WebPage><Moment><Flyer size="md">Link incompleto</Flyer><p className="text-muted">Abrí el link completo que te mandamos.</p></Moment></WebPage>;
  const next = `/beneficio?c=${token}`;
  return (
    <WebPage><Moment>
      {p && p.state !== 'no_existe' && <p className="text-[15px] text-muted">Te regalaron, por {p.title}:</p>}
      {p && p.state !== 'no_existe' && <Flyer size="lg">{describeBenefit(p)}</Flyer>}
      {p?.includes && <p className="text-[17px]">Incluye {p.includes}.</p>}
      {error && <p role="alert" className="text-bad-ink">{error}</p>}
      {done || (p?.state === 'reclamado' && p.mine) ? (
        <>
          <p className="text-muted">¡Es tuyo! Lo tenés en <b className="text-white">Premios</b>. Canjealo antes de que termine la fiesta.</p>
          <PillLink href="/premios" className="w-full">Ir a canjearlo</PillLink>
        </>
      ) : p?.state === 'disponible' ? (
        !ready ? <LoadingState label="Comprobando tu cuenta…" /> : user ? (
          <Pill loading={busy} onClick={claim} className="w-full">Reclamar mi beneficio</Pill>
        ) : (
          <>
            <p className="text-muted">Para que quede a tu nombre, ingresá o creá tu cuenta. Lo guardamos: aparece solo cuando entres.</p>
            <PillLink href={`/login?next=${encodeURIComponent(next)}`} className="w-full">Ingresar</PillLink>
            <PillLink href={`/registro?next=${encodeURIComponent(next)}`} tone="outline" className="w-full">Crear cuenta</PillLink>
          </>
        )
      ) : (
        <p className="text-muted">{p?.state === 'reclamado' ? 'Este link ya lo reclamó otra persona.' : p?.state === 'vencido' ? 'Se venció el plazo para reclamarlo.' : p?.state === 'terminado' ? 'La fiesta ya terminó: este regalo no se puede usar.' : p?.state === 'anulado' ? 'Este beneficio fue anulado.' : 'Este link no existe.'}</p>
      )}
    </Moment></WebPage>
  );
}

export default withBoundary(BenefitClaim, 'web:beneficio');
