/**
 * Contenido editorial de la web pública. Se edita acá (o, más adelante, desde el panel).
 * Todo lo que dice "a confirmar" está pendiente de la producción.
 */
export const EVENT_CONTENT = {
  name: 'Mala Costumbre',
  by: 'by TTF',
  tagline: 'La noche se nos hizo mala costumbre…',
  dateLabel: 'VIE 20 · NOV',
  dateLong: 'Viernes 20 de noviembre',
  /** Para la cuenta regresiva. Ajustar cuando se confirme el horario. */
  startsAt: '2026-11-21T02:00:00.000Z',
  venue: 'Sucht',
  address: 'Dirección a confirmar',
  doors: 'Horario a confirmar',
  genres: ['Reggaetón', 'Perreo', 'Bellakeo'],
  lineup: [
    { name: 'Camitty', role: '3 sets distintos en la noche', instagram: 'camittyyy' },
  ],
  instagram: 'malacostumbre.fest',
  /** Mail de contacto del proyecto (ayuda y botón de arrepentimiento). Vacío = a definir (plan maestro §11). */
  contactEmail: 'hola@malacostumbrefest.com.ar',
  /** `bar`: solo se muestra si la barra de esa fecha la manejamos nosotros. `free`: solo si la fecha tiene QR gratis. */
  faq: [
    { q: '¿Cómo pago?', a: 'Con Mercado Pago o por transferencia, al mismo precio. Si elegís transferencia, te guardamos el lugar 2 horas: transferí al alias que te mostramos con el código de tu compra en el concepto, y cuando la confirmamos te llega la entrada.' },
    { q: '¿Cómo recibo mi entrada?', a: 'Te llega por mail con un QR fijo: podés guardarlo en el celular y entrar mostrando ese QR y tu DNI físico, sin registrarte. Si tenés cuenta, también aparece en “Mis entradas”, con el mismo QR. Si la entrada se transfiere, el QR anterior deja de servir.' },
    { q: '¿Hasta qué hora vale el QR gratis?', a: 'Depende de la fecha: si tiene hora límite, figura en la entrada (por ejemplo, “válido hasta 2.30”). Pasada esa hora no se puede entrar con el QR gratis. Es uno por persona y a tu nombre.', free: true },
    { q: '¿Qué es la entrada con consumición?', a: 'Tu entrada con saldo para gastar en la barra. Mostrás el mismo QR y te lo descuentan. El saldo vale solo durante la fiesta y no se devuelve. La barra también acepta efectivo y transferencia.', bar: true },
    { q: 'Compré para varios, ¿cómo entramos?', a: 'Todo lo que comprás junto (entradas, mesas o vouchers) viene en un solo QR para el grupo: en la puerta dicen cuántos entran y pueden llegar de a partes. Si alguien llega por su cuenta, en “Mis entradas” tocá “Repartir lugares” y recibe su propio QR.' },
    { q: '¿Puedo pasarle mi entrada a otra persona?', a: 'Sí, desde “Mis entradas”, con el nombre, DNI y mail de la otra persona. Recibe su QR por mail y entra con DNI, sin necesitar una cuenta. Tu QR anterior deja de valer. Si tu QR es de varias personas, se pasa el grupo entero; para pasar solo algunos lugares, usá “Repartir lugares”. Transferir y repartir se puede hasta 24 horas antes de la fiesta.' },
    { q: '¿Qué necesito para entrar?', a: 'Ser mayor de 18, tu DNI físico y tu entrada. El nombre de la entrada tiene que coincidir con tu DNI.' },
    { q: '¿Hay reembolsos?', a: 'Podés arrepentirte de la compra hasta 10 días después de recibir la entrada (avisando al menos 24 horas antes de la fiesta) desde malacostumbrefest.com.ar/arrepentimiento. Si el evento se suspende, se devuelve el total.' },
  ],
} as const;

/** ¿Es una de las preguntas de siempre que hablan de la barra? (si el dueño la reescribió, ya no) */
export const isBarFaq = (f: { a: string }) => EVENT_CONTENT.faq.some((x) => 'bar' in x && x.a === f.a);
/** Lo mismo, para la que habla del QR gratis. */
export const isFreeFaq = (f: { a: string }) => EVENT_CONTENT.faq.some((x) => 'free' in x && x.a === f.a);
/** Preguntas para esta fecha: sin barra propia o sin QR gratis, las de siempre que hablan de eso no van (las que escribió el dueño quedan). */
export const faqFor = <T extends { a: string; hidden?: boolean }>(items: readonly T[], on: { bar: boolean; free: boolean }): T[] =>
  items.filter((f) => !f.hidden && (on.bar || !isBarFaq(f)) && (on.free || !isFreeFaq(f)));
