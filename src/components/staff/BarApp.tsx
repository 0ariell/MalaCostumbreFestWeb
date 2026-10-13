import { Card } from '@/components/ui/primitives';
import { StaffShell } from './StaffShell';
export default function BarApp() {
  return <StaffShell title="Barra" perm="bar.charge">
    <Card>
      <h2 className="mb-3 text-xl font-semibold">Los cobros todavía no están habilitados</h2>
      <p className="text-muted">La organización debe habilitar el saldo de las entradas y los medios de pago antes de operar la barra.</p>
      <p className="mt-3 text-sm text-muted">No registres consumos ni cobros desde esta pantalla hasta que esté habilitada.</p>
    </Card>
  </StaffShell>;
}
