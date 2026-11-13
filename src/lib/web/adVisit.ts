/**
 * Visita que llega desde una publicidad (Instagram, Facebook): el link del anuncio lleva `?desde=ig`
 * (o el `utm_source` que agrega Meta). Solo cambia la primera pantalla: fecha, precio y botón de compra
 * arriba de todo, que es lo único que entra en la vista previa del anuncio. La web normal no cambia.
 */
const AD_SOURCE = /^(ig|instagram|fb|facebook|meta|anuncio)$/i;

export function isAdVisit(search: string): boolean {
  const q = new URLSearchParams(search);
  return AD_SOURCE.test(q.get('desde') ?? '') || AD_SOURCE.test(q.get('utm_source') ?? '');
}
