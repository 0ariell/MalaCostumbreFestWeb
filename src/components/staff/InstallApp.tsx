import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
declare global {
  interface Window { __mcInstallPrompt?: InstallPrompt; __mcAppInstalled?: boolean }
}

/** Escucha antes de resolver la sesión: el aviso puede llegar durante la carga. */
export function useAppInstall() {
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState(false);
  const [platform, setPlatform] = useState<'android' | 'ios'>('android');
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    const display = matchMedia('(display-mode: standalone)');
    const fullscreen = matchMedia('(display-mode: fullscreen)');
    const sync = () => setInstalled(!!window.__mcAppInstalled || !!(navigator as Navigator & { standalone?: boolean }).standalone || display.matches || (fullscreen.matches && !document.fullscreenElement));
    const done = () => { window.__mcAppInstalled = true; delete window.__mcInstallPrompt; setGuide(false); setFeedback(''); sync(); };
    const ready = (e: Event) => { e.preventDefault(); window.__mcInstallPrompt = e as InstallPrompt; };
    if (/iPhone|iPad|iPod|Macintosh.*Mobile/.test(navigator.userAgent)) setPlatform('ios');
    sync();
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', done);
    display.addEventListener('change', sync);
    fullscreen.addEventListener('change', sync);
    return () => { window.removeEventListener('beforeinstallprompt', ready); window.removeEventListener('appinstalled', done); display.removeEventListener('change', sync); fullscreen.removeEventListener('change', sync); };
  }, []);

  async function install() {
    const prompt = window.__mcInstallPrompt;
    setFeedback('');
    if (!prompt) { setGuide(!guide); return; }
    // El navegador solo permite usar este aviso una vez.
    delete window.__mcInstallPrompt;
    setBusy(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') setFeedback('Terminá la instalación en el aviso del navegador.');
      else { setGuide(true); setFeedback('Podés instalarla después desde el menú del navegador.'); }
    } catch { setGuide(true); setFeedback('El aviso no se pudo abrir. Usá estos pasos para instalarla.'); }
    finally { setBusy(false); }
  }
  return { installed, busy, guide, platform, feedback, install, setPlatform, close: () => setGuide(false) };
}

export function InstallApp({ appName, state }: { appName: string; state: ReturnType<typeof useAppInstall> }) {
  if (state.installed) return null;
  const id = 'staff-install-guide';
  return <section aria-label={`Instalación de ${appName}`} className="mb-5 border-b border-line pb-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">{appName} en tu celular</p>
      <Button type="button" onClick={state.install} loading={state.busy} aria-expanded={state.guide} aria-controls={id} className="min-h-12">
        <Icon name="download" size={18} />Instalar app de {appName}
      </Button>
    </div>
    {state.feedback && <p role="status" className="mt-3 text-sm text-muted">{state.feedback}</p>}
    {state.guide && <div id={id} className="mt-4 rounded-[var(--radius-ctl)] bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Agregar {appName} al celular</h2>
        <Button type="button" onClick={state.close} size="sm" className="min-h-11" aria-label="Cerrar instrucciones"><Icon name="close" size={16} />Cerrar</Button>
      </div>
      <div role="group" aria-label="Tu celular" className="mt-3 flex gap-2">
        <Button type="button" size="sm" className="min-h-11" variant={state.platform === 'android' ? 'primary' : 'secondary'} aria-pressed={state.platform === 'android'} onClick={() => state.setPlatform('android')}>Android</Button>
        <Button type="button" size="sm" className="min-h-11" variant={state.platform === 'ios' ? 'primary' : 'secondary'} aria-pressed={state.platform === 'ios'} onClick={() => state.setPlatform('ios')}>iPhone / iPad</Button>
      </div>
      {state.platform === 'ios' ? <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink">
        <li>Abrí esta sección en Safari.</li>
        <li>Tocá Compartir y elegí “Agregar a pantalla de inicio”.</li>
        <li>Si aparece “Abrir como app”, activalo. Tocá Agregar.</li>
      </ol> : <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink">
        <li>Abrí esta sección en Chrome en tu celular.</li>
        <li>Abrí el menú de los tres puntos y elegí “Agregar a la pantalla principal” o “Instalar app”.</li>
        <li>Confirmá Instalar o Agregar.</li>
      </ol>}
      <p className="mt-4 text-sm leading-relaxed text-muted">Vas a tener un ícono de {appName} para abrirla directamente. Abrila con internet antes del evento para cargar los datos que necesitás sin señal.</p>
    </div>}
  </section>;
}
