/**
 * Supabase separa con `|` los secretos durante una rotación sin downtime.
 * standardwebhooks recibe solamente el valor base64, sin el prefijo de GoTrue.
 */
export function hookSecrets(value: string): string[] {
  return value.split('|').map(secret => secret.trim()).filter(Boolean)
    .map(secret => secret.replace(/^v1,whsec_/, ''));
}
