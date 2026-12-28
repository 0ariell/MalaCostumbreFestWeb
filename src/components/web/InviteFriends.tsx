import { useState } from 'react';
import { useDB } from '@/lib/data';
import { activeEventId } from '@/config/supabase';
import { getRef } from '@/lib/data/cart';
import { longDate } from '@/lib/data/supabase/events';
import { Pill } from './ui';

/** Recién compró: el mejor momento para traer a sus amigos. Si llegó por una pública, el link la sigue nombrando a ella. */
export function InviteFriends() {
  const db = useDB();
  const [msg, setMsg] = useState('');
  if (!db.event.id) return null;
  const ref = getRef();
  const url = `${location.origin}/?fecha=${activeEventId}${ref ? `&r=${encodeURIComponent(ref)}` : ''}`;
  const text = `Ya tengo mi entrada para ${db.event.name}: ${longDate(db.event.date).toLowerCase()} en ${db.event.venue}. ¿Venís? Sacá la tuya acá:`;
  async function invite() {
    setMsg('');
    if (navigator.share) {
      try { await navigator.share({ text, url }); return; }
      catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setMsg('Invitación copiada. Pegala en el grupo.'); }
    catch { setMsg(`Copiá este link: ${url}`); }
  }
  return (
    <>
      <Pill tone="outline" className="w-full" onClick={() => void invite()}>Invitar a mis amigos</Pill>
      {msg && <p role="status" className="text-[15px] break-words text-muted">{msg}</p>}
    </>
  );
}
