import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Modal } from './primitives';

interface Ask { title: string; text: ReactNode; ok: string; danger?: boolean }

/**
 * Confirmación dentro de la app (no la ventana del navegador, que se ve ajena y en la app instalada puede no abrirse).
 * const { confirm, dialog } = useConfirm();  if (!await confirm({ title, text, ok })) return;  …  y se dibuja {dialog}.
 */
export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((resolve) => { resolver.current = resolve; setAsk(a); }), []);
  const close = (v: boolean) => { resolver.current?.(v); resolver.current = null; setAsk(null); };
  const dialog: ReactNode = (
    <Modal open={!!ask} onClose={() => close(false)} title={ask?.title ?? ''}>
      <div className="text-[15px] text-muted">{ask?.text}</div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => close(false)}>Cancelar</Button>
        <Button variant={ask?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{ask?.ok}</Button>
      </div>
    </Modal>
  );
  return { confirm, dialog };
}

/** Pedir un texto corto dentro de la app (reemplaza prompt()). Devuelve null si cancela o lo deja vacío. */
export function usePrompt() {
  const [ask, setAsk] = useState<{ title: string; label: string } | null>(null);
  const [value, setValue] = useState('');
  const resolver = useRef<((v: string | null) => void) | null>(null);
  const prompt = useCallback((title: string, label: string, initial = '') => new Promise<string | null>((resolve) => { resolver.current = resolve; setValue(initial); setAsk({ title, label }); }), []);
  const close = (v: string | null) => { resolver.current?.(v && v.trim() ? v.trim() : null); resolver.current = null; setAsk(null); };
  const dialog: ReactNode = (
    <Modal open={!!ask} onClose={() => close(null)} title={ask?.title ?? ''}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); close(value); }}>
        <label className="flex flex-col gap-1.5 text-sm">{ask?.label}
          <input autoFocus className="input" value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => close(null)}>Cancelar</Button>
          <Button type="submit" variant="primary">Guardar</Button>
        </div>
      </form>
    </Modal>
  );
  return { prompt, dialog };
}
