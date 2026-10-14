import { useEffect, useRef } from 'react';
import { TURNSTILE_SITE_KEY } from '@/lib/data/auth';

/**
 * Anti-bots de Cloudflare (plan 13 · B.5). Solo aparece si existe PUBLIC_TURNSTILE_SITE_KEY;
 * sin clave no carga nada. Casi siempre es invisible: solo pide un clic si duda.
 * El token sirve una vez: después de cada intento hay que llamar a `reset` (lo hace `useTurnstile`).
 */
type TurnstileApi = {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};
declare global { interface Window { turnstile?: TurnstileApi; __mcTurnstile?: Promise<void> } }

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function loadScript() {
  window.__mcTurnstile ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC; s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error('turnstile'));
    document.head.appendChild(s);
  });
  return window.__mcTurnstile;
}

export const turnstileOn = !!TURNSTILE_SITE_KEY;

export function useTurnstile() {
  const token = useRef<string>('');
  const widget = useRef<string>('');
  return {
    token,
    widget,
    /** Devuelve el token (o undefined si el anti-bots está apagado) y prepara uno nuevo para el próximo intento. */
    take(): string | undefined {
      if (!turnstileOn) return undefined;
      const t = token.current;
      token.current = '';
      if (widget.current) window.turnstile?.reset(widget.current);
      return t || undefined;
    },
  };
}

export function Turnstile({ state, action }: { state: ReturnType<typeof useTurnstile>; action: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!turnstileOn || !box.current) return;
    let id = '';
    let gone = false;
    loadScript().then(() => {
      if (gone || !box.current || !window.turnstile) return;
      id = window.turnstile.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY,
        action,
        appearance: 'interaction-only',
        language: 'es',
        callback: (t: string) => { state.token.current = t; },
        'expired-callback': () => { state.token.current = ''; },
      });
      state.widget.current = id;
    }).catch(() => { /* sin anti-bots: Supabase responde con un error claro si lo exige */ });
    return () => { gone = true; if (id) window.turnstile?.remove(id); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!turnstileOn) return null;
  return <div ref={box} className="min-h-0 empty:hidden" />;
}
