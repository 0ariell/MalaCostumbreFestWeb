/**
 * Firma de QR (plan de escalado F7.2). QR nuevo: `MC2.<entrada>.<generación>.<firma>`, con firma Ed25519 de
 * "MC2.<entrada>.<generación>" en base64url. La puerta la comprueba sin señal con la clave pública.
 * La clave privada vive en la base (private.qr_signing, solo service_role la lee); la primera vez se genera acá.
 * La usan la función qr-firmar (la despierta la base al crear o transferir entradas) y enviar-mails (antes de mandar).
 */
export type SignRpc = <T = unknown>(name: string, body: Record<string, unknown>) => Promise<T>;

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const signedText = (ticketId: string, gen: string) => `MC2.${ticketId}.${gen}`;

async function signingKey(rpc: SignRpc): Promise<CryptoKey> {
  let key = await rpc<{ public_key: string; private_key: string } | null>('qr_worker_key', {});
  if (!key) {
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const priv = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
    // Si otra corrida guardó una antes, la base devuelve esa: se usa la que quedó guardada.
    key = await rpc<{ public_key: string; private_key: string }>('qr_worker_init_key', { p_public: b64url(pub), p_private: b64(priv) });
  }
  return crypto.subtle.importKey('pkcs8', unb64(key!.private_key), { name: 'Ed25519' }, false, ['sign']);
}

/** Firma lo pendiente (entradas nuevas o transferidas) de a tandas. Devuelve cuántas firmó. */
export async function signPending(rpc: SignRpc, rounds = 10): Promise<number> {
  let total = 0;
  let key: CryptoKey | null = null;
  for (let n = 0; n < rounds; n++) {
    const pending = await rpc<{ ticket_id: string; gen: string }[]>('qr_worker_pending', { p_limit: 500 });
    if (!pending.length) break;
    key ??= await signingKey(rpc);
    const items = [];
    for (const p of pending) {
      const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(signedText(p.ticket_id, p.gen))));
      items.push({ ticket_id: p.ticket_id, gen: p.gen, sig: b64url(sig) });
    }
    const saved = await rpc<number>('qr_worker_save', { p_items: items });
    total += saved;
    // Si nada se guardó (todas cambiaron de generación mientras tanto), se corta para no girar en vano.
    if (!saved) break;
  }
  return total;
}
