import { useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { benefits, describeBenefit, type BenefitPreview } from '@/lib/data/supabase/benefits';
import { Flyer, Moment, Pill, PillLink, WebPage } from './ui';
import { Skeleton, SkeletonGroup } from '@/components/ui/DataState';
import { withBoundary } from '@/lib/monitoring';

/**
 * Link de beneficio (plan 14 · §6): muestra qué es; con cuenta se reclama con un toque y queda en
 * "Mis beneficios"; sin cuenta, se guarda el código y se reclama solo al ingresar o registrarse.
 */
function BenefitClaim() {
  const { user, ready } = useSession();
  const [token, setToken] = useState<string | null>(null);
  const [p, setP] = useState<BenefitPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = new URLSearchParams(location.search).get('c');
    setToken(t);
    if (t) { benefits.setPending(t); void benefits.preview(t).then((r) => (r.ok ? setP(r.value) : setError(r.error))); }
  }, []);

  async function claim() {
    if (!token) return;
    setBusy(true);
    const r = await benefits.claim(token);
    setBusy(false);
    if (r.ok) setDone(true); else setError(r.error);
  }

  if (!token) return <WebPage><Moment><Flyer size="md">Link incompleto</Flyer><p className="text-muted">Abrí el link completo que te mandamos.</p></Moment></WebPage>;
  if (!p && !error) return <WebPage><SkeletonGroup><Skeleton className="mx-auto h-80 max-w-lg rounded-[18px]" /></SkeletonGroup></WebPage>;
  const next = `/beneficio?c=${token}`;
  return (
    <WebPage><Moment>
      {p && p.state !== 'no_existe' && <p className="text-[15px] text-muted">Te regalaron, por {p.title}:</p>}
      {p && p.state !== 'no_existe' && <Flyer size="lg">{describeBenefit(p)}</Flyer>}
      {error && <p role="alert" className="text-bad-ink">{error}</p>}
      {done || (p?.state === 'reclamado' && p.mine) ? (
        <>
          <p className="text-muted">¡Es tuyo! Lo tenés en tu cuenta, en <b className="text-white">Mis entradas</b>. Canjealo cuando quieras.</p>
          <PillLink href="/mi-cuenta#beneficios" className="w-full">Ir a canjearlo</PillLink>
        </>
      ) : p?.state === 'disponible' ? (
        !ready ? null : user ? (
          <Pill loading={busy} onClick={claim} className="w-full">Reclamar mi beneficio</Pill>
        ) : (
          <>
            <p className="text-muted">Para que quede a tu nombre, ingresá o creá tu cuenta. Lo guardamos: aparece solo cuando entres.</p>
            <PillLink href={`/login?next=${encodeURIComponent(next)}`} className="w-full">Ingresar</PillLink>
            <PillLink href={`/registro?next=${encodeURIComponent(next)}`} tone="outline" className="w-full">Crear cuenta</PillLink>
          </>
        )
      ) : (
        <p className="text-muted">{p?.state === 'reclamado' ? 'Este link ya lo reclamó otra persona.' : p?.state === 'vencido' ? 'Se venció el plazo para reclamarlo.' : p?.state === 'anulado' ? 'Este beneficio fue anulado.' : 'Este link no existe.'}</p>
      )}
    </Moment></WebPage>
  );
}

export default withBoundary(BenefitClaim, 'web:beneficio');
