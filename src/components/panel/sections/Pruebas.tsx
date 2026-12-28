import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import { sandbox, SANDBOX_ROLES, type SandboxOverview, type SandboxRole } from '@/lib/data/supabase/sandbox';
import { dateTime, money } from '@/lib/domain/money';
import { Button, LinkButton } from '@/components/ui/Button';
import { Badge, Card, CardTitle, Empty, Field, ListBox, ListRow } from '@/components/ui/primitives';
import { report, toast } from '@/components/ui/toast';
import { useConfirm } from '@/components/ui/useConfirm';
import { LoadError, PageHeader, SectionSkeleton } from './shared';
import { benefitLink } from '@/lib/data/supabase/benefits';
import { QrDeck } from './PruebasQR';
import { useLiveRefresh } from '@/lib/realtime/changes';

const MAIL_KIND: Record<string, string> = { compra: 'Compra', recibida: 'Entrada recibida', reenvio: 'Reenvío', prueba: 'Mail de prueba', vispera: 'Recordatorio' };
const METHOD: Record<string, string> = { mp: 'Mercado Pago', transferencia: 'Transferencia', beneficio: 'Beneficio' };
const GIFT_KIND: Record<string, string> = { entrada: 'Entrada', saldo: 'Saldo', producto: 'Producto', descuento: 'Descuento' };
const roleLabel = (r: string) => SANDBOX_ROLES.find((x) => x.id === r)?.label ?? r;
/** Adonde va cada rol al "entrar como": la pantalla donde trabaja. */
const LANDING: Partial<Record<SandboxRole, string>> = { puerta: '/staff/puerta', barra: '/staff/barra', rrpp: '/panel', organizador: '/panel', owner: '/panel' };

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copiado`); } catch { toast('No se pudo copiar. Seleccioná el texto.', 'bad'); }
}

/** Fiesta real: explicar, crear/reiniciar la prueba y entrar. */
function OutsideSandbox() {
  const { confirm, dialog } = useConfirm();
  const [current, setCurrent] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { sandbox.current().then((r) => setCurrent(r.ok ? r.value : null)); }, []);
  function enter(id: string) { sandbox.enter(id); location.assign('/panel/pruebas'); }
  async function reset() {
    const again = !!current;
    if (!await confirm({
      title: again ? '¿Empezar una prueba nueva?' : '¿Crear la fiesta de prueba?',
      text: again
        ? 'Se arranca de cero con una copia de las entradas, tandas y barra de hoy. La prueba anterior queda cerrada (no se borra) y sus usuarios y QR dejan de servir.'
        : 'Se crea una copia de la fiesta con las mismas entradas, tandas y barra, pero sin ventas. Lo que hagas ahí no toca la fiesta real.',
      ok: again ? 'Empezar de cero' : 'Crear',
    })) return;
    setBusy(true);
    const r = await sandbox.reset();
    setBusy(false);
    if (report(r, 'Fiesta de prueba lista') && r.ok) enter(r.value);
  }
  return (
    <>
      <PageHeader title="Entorno de pruebas" description="Una copia de la fiesta para probar todo sin miedo: comprar, pagar, escanear y cobrar en la barra." />
      <Card>
        <CardTitle>Qué es</CardTitle>
        <ul className="grid gap-2 text-sm text-muted">
          <li>Tiene las mismas entradas, tandas y barra que la real, pero <b className="text-ink">arranca sin ventas</b>.</li>
          <li>Mercado Pago es <b className="text-ink">simulado</b>: nadie paga de verdad. Los mails <b className="text-ink">no salen</b>; los ves acá.</li>
          <li>Creás usuarios con un botón (cliente, puerta, barra, pública…) y entrás como cada uno.</li>
          <li>Los QR de la prueba <b className="text-ink">no pasan en la puerta real</b>, y los reales no pasan en la prueba.</li>
          <li>Mientras estés en la prueba, arriba de todo hay una franja amarilla.</li>
        </ul>
        <div className="mt-5 flex flex-wrap gap-3">
          {current === undefined ? <Button disabled loading>Buscando</Button>
            : current ? <>
              <Button variant="primary" onClick={() => enter(current)}>Entrar a la prueba</Button>
              <Button loading={busy} onClick={reset}>Empezar de cero</Button>
            </> : <Button variant="primary" loading={busy} onClick={reset}>Crear fiesta de prueba</Button>}
        </div>
        <p className="mt-3 text-xs text-faint">Desde el celular también: entrá a malacostumbrefest.com.ar/prueba.</p>
      </Card>
      {dialog}
    </>
  );
}

function CreateUser({ onCreated }: { onCreated: () => void }) {
  const [role, setRole] = useState<SandboxRole>('cliente');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await sandbox.createUser(role, name);
    setBusy(false);
    if (report(r, r.ok ? `${r.value.name} creado (${roleLabel(r.value.role)})` : '')) { setName(''); onCreated(); }
  }
  return (
    <Card>
      <CardTitle>Crear un usuario de prueba</CardTitle>
      <form onSubmit={submit} className="grid items-end gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))]">
        <Field label="Rol" hint={SANDBOX_ROLES.find((r) => r.id === role)?.hint}>
          <select id="pr-role" className="input" value={role} onChange={(e) => setRole(e.target.value as SandboxRole)}>
            {SANDBOX_ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
        <Field label="Nombre (opcional)"><input id="pr-name" className="input" maxLength={60} autoComplete="off" placeholder="Se inventa uno" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Button type="submit" variant="primary" loading={busy}>Crear usuario</Button>
      </form>
      <p className="mt-3 text-xs text-faint">Queda validado al toque, sin mail de confirmación, con DNI inventado.</p>
    </Card>
  );
}

function InsideSandbox() {
  const [data, setData] = useState<SandboxOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await sandbox.overview();
    if (r.ok) { setData(r.value); setError(null); } else setError(r.error);
  }, []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['orders', 'sandbox_accounts', 'coupons', 'benefit_links', 'blacklist', 'mail_outbox', 'tickets'], () => { void load(); }, 30_000);

  async function loginAs(a: SandboxOverview['accounts'][number]) {
    setBusy(`as-${a.id}`);
    const r = await sandbox.loginAs(a);
    if (!r.ok) { setBusy(null); return report(r, ''); }
    location.assign(LANDING[a.role] ?? '/');
  }
  async function act(key: string, run: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    setBusy(key);
    if (report(await run(), done)) await load();
    setBusy(null);
  }

  if (error && !data) return <LoadError message={error} retry={load} />;
  if (!data) return <SectionSkeleton />;
  return (
    <>
      <PageHeader title="Entorno de pruebas" description="Estás en la fiesta de prueba. Nada de esto es real: los pagos son simulados y los mails no salen." />
      <CreateUser onCreated={load} />

      <Card className="mt-4">
        <CardTitle>Usuarios de prueba</CardTitle>
        {data.accounts.length ? (
          <ListBox>
            {data.accounts.map((a) => (
              <ListRow key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{a.name} <Badge tone="vio">{roleLabel(a.role)}</Badge></p>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                    <button type="button" className="num cursor-pointer break-all text-left underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => copy(a.email, 'Mail')} aria-label={`Copiar mail ${a.email}`}>{a.email}</button>
                    <button type="button" className="num cursor-pointer underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => copy(a.password, 'Contraseña')} aria-label={`Copiar contraseña de ${a.name}`}>{a.password}</button>
                  </p>
                </div>
                <Button size="sm" loading={busy === `as-${a.id}`} onClick={() => loginAs(a)} aria-label={`Entrar como ${a.name}`}>Entrar como esta persona</Button>
              </ListRow>
            ))}
          </ListBox>
        ) : <Empty>Todavía no creaste usuarios. Creá un cliente para probar una compra.</Empty>}
        <p className="mt-3 text-xs text-faint">Tocá el mail o la contraseña para copiarlos (sirven para ingresar desde otro celular). Para volver a tu cuenta, usá la franja amarilla.</p>
      </Card>

      <div className="mt-4"><QrDeck /></div>

      <Card className="mt-4">
        <CardTitle right={<Button size="sm" variant="ghost" onClick={load}>Actualizar</Button>}>Compras pendientes</CardTitle>
        {data.pending.length ? (
          <ListBox>
            {data.pending.map((o) => (
              <ListRow key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-semibold">{o.buyer || 'Sin nombre'} <span className="num font-normal text-muted">#{o.code}</span></p>
                  <p className="mt-1 text-sm text-muted"><span className="num">{money(o.total)}</span> · {METHOD[o.method ?? ''] ?? 'Sin elegir'} · <span className="num">{dateTime(o.at)}</span>{o.transferReported && <> · <b className="text-warn-ink">avisó transferencia</b></>}</p>
                </div>
                <div className="flex max-w-full flex-wrap gap-2">
                  {o.method === 'mp' && <>
                    <Button size="sm" loading={busy === `ok-${o.id}`} onClick={() => act(`ok-${o.id}`, () => sandbox.simulatePayment(o.id, true), 'Pago aprobado: las entradas ya están')}>Simular pago aprobado</Button>
                    <Button size="sm" variant="ghost" loading={busy === `no-${o.id}`} onClick={() => act(`no-${o.id}`, () => sandbox.simulatePayment(o.id, false), 'Pago rechazado')}>Rechazar</Button>
                  </>}
                  <Button size="sm" loading={busy === `paid-${o.id}`} onClick={() => act(`paid-${o.id}`, () => sandbox.markPaid(o.id), 'Dada por pagada: las entradas ya están')}>Dar por pagada</Button>
                </div>
              </ListRow>
            ))}
          </ListBox>
        ) : <Empty>No hay compras esperando pago.</Empty>}
        <p className="mt-3 text-xs text-faint">"Dar por pagada" confirma sin chequear nada. Las transferencias también se pueden aprobar como siempre, desde Todas las ventas.</p>
      </Card>

      <Card className="mt-4">
        <CardTitle>Códigos de descuento</CardTitle>
        {data.coupons.length ? (
          <ListBox>
            {data.coupons.map((c) => {
              const spent = c.uses >= c.max || !c.active;
              return (
                <ListRow key={c.code} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <button type="button" className="code cursor-pointer text-left font-semibold underline decoration-line-strong underline-offset-4 hover:text-ink" onClick={() => copy(c.code, 'Código')} aria-label={`Copiar código ${c.code}`}>{c.code}</button>
                  <span className="min-w-0 flex-1 text-sm text-muted">{c.kind === 'monto' ? `${money(c.value)} menos` : `${c.value}% menos`} · <span className="num">{c.uses}/{c.max}</span> usos</span>
                  {spent ? <Badge tone="warn">Agotada</Badge> : <Badge tone="ok">Sirve</Badge>}
                </ListRow>
              );
            })}
          </ListBox>
        ) : <Empty>No hay códigos de descuento.</Empty>}
        <p className="mt-3 text-xs text-faint">Se escriben en la compra, en "¿Tenés un cupón?". "AGOTADO" está para ver qué pasa con un código sin usos.</p>
      </Card>

      <Card className="mt-4">
        <CardTitle>Regalos (beneficios)</CardTitle>
        {data.gifts.length ? (
          <ListBox>
            {data.gifts.map((g) => (
              <ListRow key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{g.title} <Badge tone="vio">{GIFT_KIND[g.kind] ?? g.kind}</Badge></p>
                  <p className="mt-1 text-sm text-muted">{g.free.length ? `${g.free.length} ${g.free.length === 1 ? 'link libre' : 'links libres'}` : 'Ya se reclamaron todos los links'}</p>
                </div>
                {g.free.length > 0 && <Button size="sm" onClick={() => copy(benefitLink(g.free[0]), 'Link del regalo')} aria-label={`Copiar un link de ${g.title}`}>Copiar un link</Button>}
              </ListRow>
            ))}
          </ListBox>
        ) : <Empty>No hay regalos.</Empty>}
        <p className="mt-3 text-xs text-faint">Abrí el link con un usuario de prueba (entrando como esa persona) para reclamarlo y canjearlo en "Mis beneficios". Para crear más, usá Beneficios y premios.</p>
      </Card>

      {data.blocked.length > 0 && (
        <Card className="mt-4">
          <CardTitle>Personas bloqueadas</CardTitle>
          <ListBox>
            {data.blocked.map((b) => (
              <ListRow key={b.dni} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="min-w-0">{b.name}</span><span className="num text-sm text-muted">DNI {b.dni}</span>
              </ListRow>
            ))}
          </ListBox>
          <p className="mt-3 text-xs text-faint">Probá comprar con uno de estos DNI: la compra no pasa y en la puerta sale en rojo.</p>
        </Card>
      )}

      <Card className="mt-4">
        <CardTitle>Mails que se hubieran mandado</CardTitle>
        {data.mails.length ? (
          <ListBox>
            {data.mails.map((m) => (
              <ListRow key={m.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="min-w-0 break-all"><b>{MAIL_KIND[m.kind] ?? m.kind}</b> <span className="text-muted">a {m.to}</span></span>
                <span className="num text-sm text-muted">{dateTime(m.at)}</span>
              </ListRow>
            ))}
          </ListBox>
        ) : <Empty>Ningún mail todavía. Cuando alguien compre, aparece acá (y no sale).</Empty>}
      </Card>

      <Card className="mt-4">
        <CardTitle>Atajos</CardTitle>
        <div className="flex flex-wrap gap-3">
          <LinkButton href="/">Ver la web de la prueba</LinkButton>
          <LinkButton href="/staff/puerta">Puerta</LinkButton>
          <LinkButton href="/staff/barra">Barra</LinkButton>
          <LinkButton href="/panel/ventas">Ventas de la prueba</LinkButton>
        </div>
        <p className="mt-3 text-xs text-faint">Para empezar de cero, salí de la prueba (franja amarilla) y volvé a esta sección.</p>
      </Card>
    </>
  );
}

export default function Pruebas() {
  return sandbox.inSandbox ? <InsideSandbox /> : <OutsideSandbox />;
}
