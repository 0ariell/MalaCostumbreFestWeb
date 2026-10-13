import { api } from '@/lib/data';
import { DEMO_USERS } from '@/lib/data/mock/seed';
import { Card } from '@/components/ui/primitives';

const STEPS: { title: string; text: string; who?: string; go: string; cta: string }[] = [
  { title: 'Comprá como cliente', text: 'Elegí una “Entrada + Barra”, completá tus datos y aprobá el pago simulado de Mercado Pago. Se crea tu cuenta y la entrada aparece al instante.', go: '/#entradas', cta: 'Ir a la web' },
  { title: 'Mirá tu entrada', text: 'El QR cambia cada 30 segundos. Probá transferirla a otra persona: el QR viejo deja de valer.', who: DEMO_USERS.martina, go: '/mi-cuenta', cta: 'Entrar como Martina' },
  { title: 'Vendé como pública', text: 'Juani tiene su link, su código y su ranking. Vendé una entrada en efectivo: se emite al momento y suma a su caja, que tiene un tope.', who: DEMO_USERS.juani, go: '/panel/vender', cta: 'Entrar como Juani' },
  { title: 'Controlá el equipo como organizador', text: 'Tomi ve a sus públicas y registra cuando le entregan el efectivo.', who: DEMO_USERS.tomi, go: '/panel/equipo', cta: 'Entrar como Tomi' },
  { title: 'Todo el control como owner', text: 'Resumen en vivo, caja para conciliar, compradores con reembolsos, comisiones por escalones, precios y cupos, usuarios y auditoría.', who: DEMO_USERS.owner, go: '/panel', cta: 'Entrar como owner' },
  { title: 'La noche: puerta', text: 'Escaneá con la cámara (abrí “Mis entradas” en otro celular con la cuenta de Martina) o usá los botones de simulación. Probá también una captura vieja y el modo sin señal.', who: DEMO_USERS.puerta, go: '/staff/puerta', cta: 'Entrar como puerta' },
  { title: 'La noche: barra', text: 'Escaneá la entrada, cargá tragos y cobrá: se descuenta del saldo y la diferencia se cobra aparte.', who: DEMO_USERS.barra, go: '/staff/barra', cta: 'Entrar como barra' },
];

export default function DemoTour() {
  async function go(step: (typeof STEPS)[number]) {
    if (step.who) await api.loginAsDemo(step.who);
    location.href = step.go;
  }
  return (
    <ol className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
      {STEPS.map((s, i) => (
        <li key={s.title}>
          <Card className="flex h-full flex-col gap-2">
            <span className="num text-sm text-muted">{i + 1}.</span>
            <h2 className="font-semibold">{s.title}</h2>
            <p className="text-sm text-muted">{s.text}</p>
            <button onClick={() => go(s)} className="mt-auto cursor-pointer self-start rounded-[var(--radius-ctl)] border border-line-strong px-4 py-2 text-sm font-semibold hover:border-chrome/60 hover:bg-surface-2">{s.cta} →</button>
          </Card>
        </li>
      ))}
    </ol>
  );
}
