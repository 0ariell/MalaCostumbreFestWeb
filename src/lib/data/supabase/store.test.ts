import { afterEach,describe,expect,it,vi } from 'vitest';
import { remoteStore } from './store';
import { auth,authStore } from '../auth';
import { activeEventId } from '@/config/supabase';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function mockResponse(data: unknown) { return {ok:true,status:200,json:async()=>data}; }
describe('role scoped data',()=>{
  it('only requests customer data with ownership filters and related IDs',async()=>{
    vi.spyOn(auth,'bootstrap').mockResolvedValue();
    vi.spyOn(auth,'accessToken').mockResolvedValue('customer-jwt');
    vi.spyOn(authStore,'snapshot').mockReturnValue({id:'buyer',name:'Buyer',email:'b@example.invalid',dni:''});
    vi.spyOn(authStore,'rolesSnapshot').mockReturnValue([]);
    const calls: URL[]=[];
    vi.stubGlobal('fetch',vi.fn(async(input:string)=>{
      const url=new URL(input);calls.push(url);
      const table=url.pathname.split('/').pop();
      const data: Record<string,unknown>={events:[{id:activeEventId,status:'en_venta',starts_at:'2026-11-21T02:00:00Z',settings:{}}],ticket_types:[{id:'type'}],orders:[{id:'order',buyer_id:'buyer'}],tickets:[{id:'ticket',wallet_id:'wallet'}],wallets:[{id:'wallet'}]};
      return mockResponse(data[table!] || []);
    }));
    await remoteStore.refresh(true);
    expect(remoteStore.status().ready).toBe(true);
    expect(calls.some(u=>/audit_log|cash_ledger|blacklist|commission_rules|bar_sales/.test(u.pathname))).toBe(false);
    expect(calls.find(u=>u.pathname.endsWith('/orders'))?.searchParams.get('buyer_id')).toBe('eq.buyer');
    expect(calls.find(u=>u.pathname.endsWith('/tickets'))?.searchParams.get('owner_id')).toBe('eq.buyer');
    expect(calls.find(u=>u.pathname.endsWith('/order_items'))?.searchParams.get('order_id')).toBe('in.(order)');
    expect(calls.find(u=>u.pathname.endsWith('/events'))?.searchParams.get('id')).toBe(`eq.${activeEventId}`);
  });
  it('loads more than 500 related batches with stable ordering',async()=>{
    vi.spyOn(auth,'bootstrap').mockResolvedValue();
    vi.spyOn(auth,'accessToken').mockResolvedValue(null);
    vi.spyOn(authStore,'rolesSnapshot').mockReturnValue([]);
    const offsets: string[]=[];
    vi.stubGlobal('fetch',vi.fn(async(input:string)=>{
      const url=new URL(input);
      if(url.pathname.endsWith('/events')) return mockResponse([{id:activeEventId,settings:{}}]);
      if(url.pathname.endsWith('/ticket_types')) return mockResponse([{id:'type'}]);
      offsets.push(url.searchParams.get('offset')!);
      expect(url.searchParams.get('order')).toBe('id.asc');
      expect(url.searchParams.get('ticket_type_id')).toBe('in.(type)');
      return mockResponse(url.searchParams.get('offset')==='0' ? Array.from({length:500},(_,i)=>({id:String(i),ticket_type_id:'type'})) : [{id:'500',ticket_type_id:'type'}]);
    }));
    await remoteStore.refresh(true);
    expect(offsets).toEqual(['0','500']);
    expect(remoteStore.get().batches).toHaveLength(501);
  });
  it('treats a hidden draft event as presale, not as an error',async()=>{
    vi.spyOn(auth,'bootstrap').mockResolvedValue();
    vi.spyOn(auth,'accessToken').mockResolvedValue(null);
    vi.spyOn(authStore,'rolesSnapshot').mockReturnValue([]);
    vi.stubGlobal('fetch',vi.fn(async()=>mockResponse([])));
    await remoteStore.refresh(true);
    expect(remoteStore.status()).toMatchObject({ready:true,error:''});
    expect(remoteStore.get().ticketTypes).toHaveLength(0);
    expect(remoteStore.get().event.status).toBe('borrador');
  });
});
