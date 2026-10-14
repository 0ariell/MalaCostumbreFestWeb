import { useState, type ReactNode } from 'react';
import { Button, LinkButton } from './Button';
import { ErrorState, Skeleton, SkeletonGroup } from './DataState';
import { Icon, type IconName } from './Icon';
import { ActionCard, Badge, Card, CardTitle, EmptyState, Field, ListRow, Modal, Progress, Segmented, Stat, StatGrid, Tag } from './primitives';
import { Toaster, toast } from './toast';

/**
 * Muestra del sistema de diseño (plan 13 · A.5). Solo existe en desarrollo (`/muestra`).
 * Regla: si una pantalla necesita algo que no está acá, se agrega acá primero. No se inventan botones sueltos.
 */
const ICONS: IconName[] = ['home', 'receipt', 'wallet', 'users', 'plus', 'list', 'more', 'share', 'copy', 'close', 'scan', 'search', 'chevron', 'filter', 'sun', 'moon', 'ticket', 'percent', 'glass', 'calendar', 'key', 'ban', 'history', 'check'];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-6">
      <h2 className="title-block">{title}</h2>
      {note && <p className="max-w-[70ch] text-sm text-muted">{note}</p>}
      {children}
    </section>
  );
}

export default function Gallery() {
  const [open, setOpen] = useState(false);
  const [seg, setSeg] = useState<'hoy' | 'semana' | 'todo'>('hoy');
  const [light, setLight] = useState(false);
  return (
    <div className={`mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10 ${light ? 'panel-light' : ''}`}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="title-page">Sistema de diseño</h1>
          <p className="mt-1.5 text-muted">Cada pieza en sus estados. Usá estas, no inventes otras.</p>
        </div>
        <Button size="sm" onClick={() => { setLight((v) => !v); document.body.classList.toggle('panel-light'); }}>
          <Icon name={light ? 'moon' : 'sun'} size={16} /> Tema {light ? 'oscuro' : 'claro'}
        </Button>
      </header>

      <Section title="Títulos" note="Tres niveles: .display (web pública), .title-page (cabecera de pantalla, PageHeader), .title-block (estados y avisos). Dentro de tarjetas: CardTitle.">
        <p className="display text-4xl">Mala Costumbre</p>
        <p className="title-page">Título de pantalla</p>
        <p className="title-block">Título de bloque</p>
        <Card><CardTitle right={<Badge tone="ok">En venta</Badge>}>Título de tarjeta</CardTitle><p className="text-muted">Texto común en gris.</p></Card>
      </Section>

      <Section title="Botones" note="Un solo primario por pantalla. Tamaños: lg 52 px (acción principal), md 44 px (normal), sm 36 px (solo en tablas o barras densas de escritorio).">
        {(['primary', 'secondary', 'ghost', 'danger'] as const).map((v) => (
          <div key={v} className="flex flex-wrap items-center gap-2">
            <Button variant={v} size="lg">{v} lg</Button>
            <Button variant={v}>{v} md</Button>
            <Button variant={v} size="sm">{v} sm</Button>
            <Button variant={v} loading>Cargando</Button>
            <Button variant={v} disabled>Deshabilitado</Button>
          </div>
        ))}
        <div><LinkButton href="#" variant="secondary">Link con forma de botón</LinkButton></div>
      </Section>

      <Section title="Chips y etiquetas">
        <div className="flex flex-wrap gap-2">
          {(['neutral', 'vio', 'ok', 'bad', 'warn'] as const).map((t) => <Badge key={t} tone={t}>{t}</Badge>)}
          <Tag>General</Tag><Tag active>Tanda 1</Tag>
        </div>
      </Section>

      <Section title="Formularios" note="Etiqueta arriba, ayuda abajo; el error reemplaza la ayuda, con texto (no solo color).">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" hint="Como figura en el DNI."><input className="input" placeholder="Martina" /></Field>
          <Field label="DNI" error="Tiene que tener 7 u 8 números." errorId="g-dni"><input className="input" aria-invalid aria-describedby="g-dni" defaultValue="12" /></Field>
        </div>
        <Segmented label="Período" value={seg} onChange={setSeg} options={[{ value: 'hoy', label: 'Hoy' }, { value: 'semana', label: 'Semana' }, { value: 'todo', label: 'Todo' }]} />
      </Section>

      <Section title="Tarjetas y cifras" note="Dos variantes: Card (p-5) y Card size=&quot;lg&quot; para formularios y estados centrales.">
        <StatGrid>
          <Stat label="Vendidas" value="312" sub="de 400"><Progress value={312} max={400} /></Stat>
          <Stat label="Recaudado" value="$5.430.000" tone="ok" />
          <Stat label="Por cobrar" value="$120.000" tone="warn" />
          <Stat label="Adentro" value="0" sub="abre 00:30" />
        </StatGrid>
        <Card size="lg"><p>Card grande</p></Card>
        <ActionCard icon="receipt" title="Acción tocable" detail="Toda la fila es el botón" onClick={() => toast('Tocaste la fila')} />
        <Card>
          <ListRow><span>Fila de lista</span><Badge>dato</Badge></ListRow>
          <ListRow><span>Otra fila</span><Button size="sm">Acción</Button></ListRow>
        </Card>
      </Section>

      <Section title="Cuatro estados" note="Cargando = esqueleto con la forma final · Vacío = explicación + camino · Error = qué pasó + Reintentar en pantalla · Datos. Con <DataState>.">
        <SkeletonGroup className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-[var(--radius-box)]" />
          <Skeleton className="h-24 rounded-[var(--radius-box)]" strong />
          <div className="flex flex-col gap-2"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4" /><Skeleton className="h-4 w-1/2" /></div>
        </SkeletonGroup>
        <EmptyState title="Todavía no hay ventas" action={<Button variant="primary">Compartir el link</Button>}>Cuando alguien compre, aparece acá.</EmptyState>
        <ErrorState message="Sin conexión con el servidor." retry={() => toast('Reintentando…', 'info')} />
      </Section>

      <Section title="Avisos y hojas" note="Toast solo para confirmar algo que salió bien; los errores que bloquean van en pantalla. El modal es una hoja en el celular y se cierra con Atrás.">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => toast('Guardado')}>Toast ok</Button>
          <Button onClick={() => toast('No se pudo guardar', 'bad')}>Toast error</Button>
          <Button onClick={() => setOpen(true)}>Abrir modal</Button>
        </div>
        <Modal open={open} onClose={() => setOpen(false)} title="Confirmar">
          <p className="text-muted">¿Seguro?</p>
          <div className="flex gap-2"><Button variant="primary" onClick={() => setOpen(false)}>Sí</Button><Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button></div>
        </Modal>
      </Section>

      <Section title="Íconos">
        <div className="flex flex-wrap gap-3 text-muted">{ICONS.map((n) => <span key={n} className="flex flex-col items-center gap-1 text-xs"><Icon name={n} />{n}</span>)}</div>
      </Section>
      <Toaster />
    </div>
  );
}
