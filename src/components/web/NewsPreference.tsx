import { useEffect, useState } from 'react';
import { auth } from '@/lib/data/auth';
import { Check } from './ui';

/** Mi cuenta → Datos: aceptar o dejar de recibir novedades. Se guarda al tocar. */
export function NewsPreference() {
  const [on, setOn] = useState<boolean | null>(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { let live = true; void auth.news().then((v) => { if (live) setOn(v); }); return () => { live = false; }; }, []);
  if (on === null) return null;
  async function change(next: boolean) {
    setOn(next); setMsg('');
    if (await auth.setNews(next)) setMsg(next ? 'Listo, te avisamos de las próximas fechas.' : 'Listo, no te mandamos más novedades.');
    else { setOn(!next); setMsg('No se pudo guardar. Probá de nuevo.'); }
  }
  return (
    <div className="mt-3 flex flex-col gap-1">
      <h3 className="text-base font-semibold">Novedades</h3>
      <Check id="cuenta-news" checked={on} onChange={(v) => void change(v)}>Avisame por mail de las próximas fechas.</Check>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
