import { Card } from '@/components/ui/primitives';
import { LinkButton } from '@/components/ui/Button';
export default function CheckoutApp() {
  return <Card className="mx-auto max-w-lg p-6 text-center sm:p-8">
    <h1 className="mb-3 text-2xl font-semibold">La venta de entradas todavía no está habilitada</h1>
    <p className="mb-5 text-muted">La organización está preparando la venta. Volvé a la web para consultar las novedades del evento.</p>
    <LinkButton href="/" variant="primary">Volver al evento</LinkButton>
  </Card>;
}
