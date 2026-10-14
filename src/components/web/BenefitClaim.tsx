import { useEffect, useState } from 'react';
import { useSession } from '@/lib/data';
import { benefits, describeBenefit, type BenefitPreview } from '@/lib/data/supabase/benefits';
import { Button, LinkButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/primitives';
import { Star } from '@/components/ui/Star';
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

  if (!token) return <Card size="lg" className="mx-auto max-w-md text-center"><h1 className="title-block">Link incompleto</h1><p className="mt-2 text-muted">Abrí el link completo que te mandamos.</p></Card>;
  if (!p && !error) return <SkeletonGroup className="mx-auto max-w-md"><Skeleton className="h-72 rounded-[var(--radius-box)]" /></SkeletonGroup>;
  const next = `/beneficio?c=${token}`;
  return (
    <Card size="lg" className="mx-auto flex max-w-md flex-col items-center gap-3 text-center">
      <Star size={30} className="text-chrome" />
      {p && p.state !== 'no_existe' && <p className="text-sm text-muted">{p.title}</p>}
      {p && p.state !== 'no_existe' && <h1 className="display text-[clamp(26px,7vw,34px)]">{describeBenefit(p)}</h1>}
      {error && <p role="alert" className="text-bad-ink">{error}</p>}
      {done || (p?.state === 'reclamado' && p.mine) ? (
        <>
          <p className="text-muted">¡Es tuyo! Lo tenés en tu cuenta, en <b className="text-ink">Mis beneficios</b>. Canjealo cuando quieras.</p>
          <LinkButton href="/mi-cuenta#beneficios" variant="primary" size="lg" className="w-full">Ir a mis beneficios</LinkButton>
        </>
      ) : p?.state === 'disponible' ? (
        !ready ? null : user ? (
          <Button variant="primary" size="lg" loading={busy} onClick={claim} className="w-full">Reclamar mi beneficio</Button>
        ) : (
          <>
            <p className="text-muted">Para que quede a tu nombre, ingresá o creá tu cuenta. Lo guardamos: aparece solo cuando entres.</p>
            <LinkButton href={`/login?next=${encodeURIComponent(next)}`} variant="primary" size="lg" className="w-full">Ingresar</LinkButton>
            <LinkButton href={`/registro?next=${encodeURIComponent(next)}`} size="lg" className="w-full">Crear cuenta</LinkButton>
          </>
        )
      ) : (
        <p className="text-muted">{p?.state === 'reclamado' ? 'Este link ya lo reclamó otra persona.' : p?.state === 'vencido' ? 'Se venció el plazo para reclamarlo.' : p?.state === 'anulado' ? 'Este beneficio fue anulado.' : 'Este link no existe.'}</p>
      )}
    </Card>
  );
}

export default withBoundary(BenefitClaim, 'web:beneficio');
