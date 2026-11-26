import { useSyncExternalStore } from 'react';
import { SITE_SEED } from '@/config/siteIdentity';

let current = { name: SITE_SEED.identity.name, contactEmail: SITE_SEED.contactEmail };
const subscriptions = new Set<() => void>();
const subscribe = (change: () => void) => { subscriptions.add(change); return () => { subscriptions.delete(change); }; };
const read = () => current;

export function publishPublicIdentity(name: string, contactEmail: string) {
  if (name === current.name && contactEmail === current.contactEmail) return;
  current = { name, contactEmail };
  for (const change of subscriptions) change();
}
export const usePublicIdentity = () => useSyncExternalStore(subscribe, read, read);
