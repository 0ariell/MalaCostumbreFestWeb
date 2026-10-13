import { afterEach, describe, expect, it, vi } from 'vitest';
import { auth } from '../auth';
import { remoteStore } from './store';
afterEach(() => vi.unstubAllGlobals());
describe('Supabase connection', () => {
  it('sends the publishable key as apikey without treating it as a JWT', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ user: { id: 'new-user' } }) });
    vi.stubGlobal('fetch', fetcher);
    await auth.register({name:'Test',dni:'123',email:'test@example.com',password:'long-password',birthDate:'2000-01-01'});
    const headers = fetcher.mock.calls[0][1].headers;
    expect(headers.apikey).toMatch(/^sb_publishable_/);
    expect(headers.Authorization).toBeUndefined();
  });
  it('fails closed without demo data when the schema is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ok:false,status:404}));
    await remoteStore.refresh(true);
    expect(remoteStore.status().ready).toBe(false);
    expect(remoteStore.status().error).toContain('base de datos');
    expect(remoteStore.get().orders).toEqual([]);
    expect(remoteStore.get().tickets).toEqual([]);
    expect(remoteStore.get().event.id).toBe('');
  });
});
