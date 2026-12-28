import QRCode from 'qrcode';
import { flyerDate } from '@/components/web/NightPicker';

/**
 * Imagen vertical (1080×1920) para historias y estados: la foto de la fiesta, la fecha y el QR del link de la pública.
 * Se dibuja en el celular, sin servidor. Lo importante queda lejos de los bordes de arriba y de abajo, donde Instagram pone sus botones.
 */
export interface StoryInput { name: string; date: string; venue: string; url: string; code: string; cover?: string | null }

const W = 1080, H = 1920;
const TITLE = 'Anton', TEXT = 'Archivo';

function load(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';   // sin esto, una foto de otro dominio no deja exportar el dibujo
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Cubre el rectángulo sin deformar (como object-fit: cover). */
function cover(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  c.restore();
}

/** Achica la letra hasta que el texto entra en el ancho. */
function fit(c: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, max: number) {
  let s = size;
  do { c.font = font(s); s -= 4; } while (s > 28 && c.measureText(text).width > max);
}

export async function storyImage(input: StoryInput): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d')!;
  const [photo, smoke, logo] = await Promise.all([
    input.cover ? load(input.cover) : null, load('/brand/humo-1200.webp'), load('/brand/logo-alfa-840.webp'),
    document.fonts.load(`400 80px ${TITLE}`).catch(() => null), document.fonts.load(`700 40px ${TEXT}`).catch(() => null),
  ]);

  c.fillStyle = '#000000'; c.fillRect(0, 0, W, H);
  const back = photo ?? smoke;
  if (back) cover(c, back, 0, 0, W, 1240);
  // La foto se funde con el negro: el texto de abajo siempre se lee.
  const fade = c.createLinearGradient(0, 620, 0, 1240);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, '#000000');
  c.fillStyle = fade; c.fillRect(0, 620, W, 621);
  // La foto de la fecha ya suele traer el nombre de la fiesta: el logo va solo cuando no hay foto.
  if (!photo && logo) { const w = 820, h = w * logo.naturalHeight / logo.naturalWidth; c.drawImage(logo, (W - w) / 2, 380, w, h); }

  const title = (s: number) => `400 ${s}px ${TITLE}, Impact, sans-serif`;
  const text = (weight: number) => (s: number) => `${weight} ${s}px ${TEXT}, Arial, sans-serif`;
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = '#ffffff';
  fit(c, input.name, text(700), 46, W - 160); c.fillText(input.name, 80, 1010);
  const when = `${flyerDate(input.date)} ${input.venue}`.toUpperCase();
  fit(c, when, title, 150, W - 160); c.fillText(when, 80, 1180);

  // La placa blanca de la marca, con el QR y el código.
  c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(80, 1240, W - 160, 340, 36); c.fill();
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, input.url, { width: 280, margin: 0, color: { dark: '#0b0812', light: '#ffffff' } });
  c.drawImage(qr, 110, 1270, 280, 280);
  c.fillStyle = '#0b0812';
  const x = 430, room = W - 80 - 30 - x;
  fit(c, 'SACÁ TU ENTRADA', title, 76, room); c.fillText('SACÁ TU ENTRADA', x, 1372);
  c.font = text(500)(34); c.fillStyle = '#4a4454'; c.fillText('Con mi link o con el código', x, 1430);
  c.fillStyle = '#0b0812'; fit(c, input.code, text(800), 64, room); c.fillText(input.code, x, 1516);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('No se pudo armar la imagen.');
  return new File([blob], 'historia-mala-costumbre.jpg', { type: 'image/jpeg' });
}

/** Mensajes listos para mandar. Solo datos de la fecha: nada de "quedan pocas" ni precios que puedan cambiar. */
export function readyTexts({ name, day, venue, url }: { name: string; day: string; venue: string; url: string }) {
  return [
    { id: 'anuncio', label: 'Para anunciarla', text: `Se viene ${name}: ${day} en ${venue}. Sacá tu entrada con mi link y te llega el QR al mail: ${url}` },
    { id: 'grupo', label: 'Para armar grupo', text: `Estoy armando grupo para el ${day}, ${name} en ${venue}. Si venís, sacala por acá: ${url}` },
    { id: 'ultimo', label: 'Para los últimos días', text: `¿Ya tenés tu entrada para el ${day}? La sacás desde el celular y entrás con el QR y tu DNI: ${url}` },
  ];
}
