import { useSession } from '@/lib/data';
import { MyBenefits } from './MyBenefits';
import { PillLink, WebPage } from './ui';
import { MemberHeader, MemberEmptyState } from './MemberUI';
import { Icon } from '@/components/ui/Icon';
import { Toaster } from '@/components/ui/toast';
import { withBoundary } from '@/lib/monitoring';
import { LoadingState } from '@/components/ui/LoadingState';

function PrizesScreen() {
  const { user, ready } = useSession();

  return (
    <WebPage wide className="member-page flex flex-col pb-8">
      <MemberHeader title="Premios" subtitle="Tus regalos para esta noche." action={user && <PillLink href="/mi-cuenta" size="head" tone="outline">Mis entradas<Icon name="chevron" size={16} /></PillLink>} />

      {!ready ? (
        <LoadingState label="Buscando tus premios…" detail="Consultando los regalos de tu cuenta." className="min-h-72 items-center text-center" />
      ) : user ? (
        <MyBenefits key={user.id} cards />
      ) : (
        <MemberEmptyState title="Tus premios te esperan" icon="star" action={<div><PillLink href="/login?next=%2Fpremios" size="md">Ingresar</PillLink><PillLink href="/registro?next=%2Fpremios" size="md" tone="outline">Crear cuenta</PillLink></div>}>Ingresá para ver y canjear los premios que recibiste.</MemberEmptyState>
      )}

      <details className="group border-y border-line">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-base font-semibold [&::-webkit-details-marker]:hidden">
          ¿Cómo uso mi premio?
          <Icon name="plus" size={18} className="text-chrome transition-transform group-open:rotate-45" />
        </summary>
        <p className="max-w-2xl pb-5 text-[15px] leading-relaxed text-muted">Si recibiste un link, abrilo para reclamar tu premio. Después canjealo acá y mostrá tu QR en la puerta o en la barra, según lo que ganaste.</p>
      </details>
      <Toaster />
    </WebPage>
  );
}

export default withBoundary(PrizesScreen, 'web:premios');
