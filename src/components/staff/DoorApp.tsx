import { Card } from '@/components/ui/primitives';
import { StaffShell } from './StaffShell';
export default function DoorApp() {
  return <StaffShell title="Control de ingreso" perm="door.scan">
    <Card>
      <h2 className="mb-3 text-xl font-semibold">El control de ingreso todavía no está habilitado</h2>
      <p className="text-muted">La organización debe habilitar la validación de entradas antes de usar esta pantalla en la puerta.</p>
      <p className="mt-3 text-sm text-muted">No uses esta pantalla para autorizar ingresos hasta que esté habilitada.</p>
    </Card>
  </StaffShell>;
}
