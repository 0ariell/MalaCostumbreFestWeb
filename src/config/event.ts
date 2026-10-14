/**
 * Contenido editorial de la web pública. Se edita acá (o, más adelante, desde el panel).
 * Todo lo que dice "a confirmar" está pendiente de la producción.
 */
export const EVENT_CONTENT = {
  name: 'Mala Costumbre',
  by: 'by TTF',
  tagline: 'La fiesta que no se explica',
  dateLabel: 'VIE 20 · NOV',
  dateLong: 'Viernes 20 de noviembre',
  /** Para la cuenta regresiva. Ajustar cuando se confirme el horario. */
  startsAt: '2026-11-21T02:00:00.000Z',
  venue: 'Sucht',
  address: 'Dirección a confirmar',
  doors: 'Horario a confirmar',
  genres: ['Reggaetón', 'Trap', 'Perreo'],
  vibes: ['Buenas vibras', 'Buena gente', 'Mala costumbre'],
  lineup: [
    { name: 'TBA', role: 'Headliner' },
    { name: 'TBA', role: 'Invitado especial' },
    { name: 'TBA', role: 'DJ residente' },
    { name: 'TBA', role: 'Warm-up' },
  ],
  instagram: 'malacostumbre.ttf',
  /** Mail de contacto del proyecto (ayuda y botón de arrepentimiento). Vacío = a definir (plan maestro §11). */
  contactEmail: (import.meta.env.PUBLIC_CONTACT_EMAIL as string | undefined) || '',
  faq: [
    { q: '¿Cómo recibo mi entrada?', a: 'Queda en tu cuenta, en “Mis entradas”, y te llega por mail. El día de la fiesta el QR cambia cada 30 segundos, así que una captura de pantalla no sirve para entrar: abrí la entrada desde la web.' },
    { q: '¿Puedo pasarle mi entrada a otra persona?', a: 'Sí, desde “Mis entradas”, con el nombre, DNI y mail de la otra persona, hasta 24 horas antes. La entrada pasa a su cuenta y tu QR deja de valer.' },
    { q: '¿Qué es “Entrada + Barra”?', a: 'Tu entrada con saldo para consumir. En la barra muestran el mismo QR y te descuentan del saldo. El saldo vale solo durante la fiesta y no se reintegra.' },
    { q: '¿Puedo pagar en efectivo?', a: 'Sí, a través de las públicas. Te cargan la entrada en el momento y te llega por mail.' },
    { q: '¿Qué necesito para entrar?', a: 'Ser mayor de 18, tu DNI físico y tu entrada. El nombre de la entrada tiene que coincidir con tu DNI.' },
    { q: '¿Hay reembolsos?', a: 'Política a definir por la producción. Si el evento se suspende, se reintegra el total.' },
  ],
} as const;
