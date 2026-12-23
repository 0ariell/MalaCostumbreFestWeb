import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { STATIC_TOKEN } from '../../../supabase/functions/enviar-mails/email';
import { Flyer, Moment, Pill, Plate, WebPage } from './ui';
import { LoadingState } from '@/components/ui/LoadingState';

/** Solo renderiza el token firmado del fragmento: no consulta datos personales ni requiere sesión. */
export default function EmailQR() {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    let alive = true;
    async function render() {
      const token = location.hash.slice(1);
      if (!STATIC_TOKEN.test(token)) { setState({ error: 'El enlace del QR está incompleto. Abrí el enlace original del mail.' }); return; }
      try {
        const url = await QRCode.toDataURL(token, { width: 720, margin: 4, errorCorrectionLevel: 'M' });
        if (alive) setState({ url });
      } catch { if (alive) setState({ error: 'No pudimos mostrar el QR. Volvé a abrir el mail o usá la imagen adjunta.' }); }
    }
    void render();
    window.addEventListener('hashchange', render);
    return () => { alive = false; window.removeEventListener('hashchange', render); };
  }, []);
  return <WebPage><Moment>
    <Flyer size="lg">Tu QR para entrar</Flyer>
    {state.error ? <p role="alert" className="text-muted">{state.error}</p> : <>
      <Plate className="mx-auto w-full max-w-[360px] p-4">
        {state.url ? <img src={state.url} alt="QR de tu entrada para mostrar en la puerta" width={720} height={720} className="block h-auto w-full" /> : <LoadingState label="Preparando tu QR…" className="loading-on-paper aspect-square items-center text-center" />}
      </Plate>
      <p className="text-[17px] text-muted">Mostrá este QR y tu DNI físico en la puerta. Si es de un adicional (bus, estacionamiento, algo para retirar), mostralo al usarlo. No necesitás una cuenta. Subí el brillo de la pantalla.</p>
      {state.url && <Pill onClick={() => { const a = Object.assign(document.createElement('a'), { href: state.url, download: 'mala-costumbre-entrada.png' }); a.click(); }} className="w-full">Guardar QR en el celular</Pill>}
      <p className="text-sm text-muted">Si la entrada fue transferida o anulada, este QR deja de servir. La validez y los lugares disponibles se controlan en la puerta.</p>
    </>}
  </Moment></WebPage>;
}
