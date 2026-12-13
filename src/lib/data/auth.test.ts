import { beforeEach,afterEach,describe,expect,it,vi } from 'vitest';
function response(data: unknown,status=200) { return {ok:status<400,status,json:async()=>data}; }
function deferred<T>() { let resolve!: (value:T)=>void; const promise=new Promise<T>(r=>resolve=r); return {promise,resolve}; }
beforeEach(()=>{ vi.resetModules(); const values=new Map<string,string>(); vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k) || null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)}); });
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('session races',()=>{
  it('does not restore a session when a refresh finishes after logout',async()=>{
    const refresh=deferred<any>();
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=refresh_token')) return refresh.promise;
      if(url.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user',email:'u@example.invalid'}});
      return response([]);
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    const refreshing=auth.refresh();
    await auth.logout();
    refresh.resolve(response({access_token:'new',refresh_token:'next',expires_in:3600,user:{id:'user'}}));
    expect(await refreshing).toBe(false);
    expect(authStore.snapshot()).toBeNull();
    expect(localStorage.getItem('mc-auth-session')).toBeNull();
  });
  it('does not restore owner permissions when a role response finishes after logout',async()=>{
    const roles=deferred<any>();
    const fetcher=vi.fn(async(url:string)=>url.includes('event_roles') ? roles.promise : url.includes('grant_type=password') ? response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}}) : response({}));
    vi.stubGlobal('fetch',fetcher);
    const {auth,authStore}=await import('./auth');
    const login=auth.login('u@example.invalid','password');
    const rejected=expect(login).rejects.toThrow('reemplazada');
    await vi.waitFor(()=>expect(fetcher.mock.calls.some(([url])=>url.includes('event_roles'))).toBe(true));
    await auth.logout();
    roles.resolve(response([{role:'owner'}]));
    await rejected;
    expect(authStore.rolesSnapshot()).toEqual([]);
    expect(authStore.snapshot()).toBeNull();
  });
  it('preserves the saved session after a transient refresh network failure',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=refresh_token')) throw new TypeError('offline');
      if(url.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}});
      return response([]);
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(await auth.refresh()).toBe(false);
    expect(authStore.snapshot()?.id).toBe('user');
    expect(localStorage.getItem('mc-auth-session')).not.toBeNull();
  });
  it('clears a server-rejected session when GoTrue responds with 403',async()=>{
    let rejectSession=false;
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}});
      if(url.includes('/auth/v1/user') && rejectSession) return response({message:'Session not found',code:'session_not_found'},403);
      return response([]);
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    rejectSession=true;
    await auth.bootstrap(true);
    expect(authStore.snapshot()).toBeNull();
    expect(localStorage.getItem('mc-auth-session')).toBeNull();
  });
});
describe('puerta y barra sin señal',()=>{
  it('con el token vencido y sin internet sigue reconociendo a la persona y sus permisos',async()=>{
    vi.useFakeTimers();
    let offline=false;
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(offline) throw new TypeError('offline');
      if(url.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}});
      if(url.includes('event_roles')) return response([{role:'puerta'}]);
      return response({});
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(authStore.rolesSnapshot()).toEqual(['puerta']);
    offline=true;
    vi.setSystemTime(Date.now()+3*3600e3);            // el token venció hace 2 horas
    await auth.bootstrap(true);
    expect(authStore.snapshot()?.id).toBe('user');
    expect(authStore.rolesSnapshot()).toEqual(['puerta']);
    expect(await auth.accessToken()).toBeNull();      // no hay token válido: se trata como falta de señal
    vi.useRealTimers();
  });
  it('pasado el margen de 48 horas deja de reconocerla',async()=>{
    vi.useFakeTimers();
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('grant_type=password') ? response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}}) : response([])));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    vi.setSystemTime(Date.now()+50*3600e3);
    expect(authStore.snapshot()).toBeNull();
    vi.useRealTimers();
  });
  it('si el servidor rechaza la sesión, los permisos se borran',async()=>{
    let reject=false;
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}});
      if(url.includes('event_roles')) return response([{role:'puerta'}]);
      if(url.includes('/auth/v1/user') && reject) return response({message:'x',code:'session_not_found'},401);
      return response({});
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    reject=true;
    await auth.bootstrap(true);
    expect(authStore.rolesSnapshot()).toEqual([]);
    expect(authStore.snapshot()).toBeNull();
  });
});
describe('verified callbacks and event permissions',()=>{
  it.each(['signup','magiclink'])('verifies a %s callback with the server and clears tokens from the URL',async(type)=>{
    vi.stubGlobal('window',{addEventListener:vi.fn(),setInterval:vi.fn()});
    vi.stubGlobal('document',{visibilityState:'visible'});
    const location={origin:'https://site.example.org',pathname:'/login',search:'',hash:`#type=${type}&access_token=confirmed&refresh_token=refresh&expires_in=3600`};
    vi.stubGlobal('location',location);
    const replaceState=vi.fn(()=>{location.hash='';});
    vi.stubGlobal('history',{replaceState});
    const fetcher=vi.fn(async(url:string)=>url.includes('/auth/v1/user') ? response({id:'verified',email:'verified@example.invalid'}) : response([]));
    vi.stubGlobal('fetch',fetcher);
    const {auth,authStore}=await import('./auth');
    await auth.bootstrap();
    expect(authStore.snapshot()?.id).toBe('verified');
    expect(replaceState).toHaveBeenCalledWith(null,'','/login');
    expect(fetcher.mock.calls[0][0]).toContain('/auth/v1/user');
  });
  it('requests staff permissions only for the configured event',async()=>{
    const {activeEventId}=await import('@/config/supabase');
    const fetcher=vi.fn(async(input:string)=>{
      if(input.includes('grant_type=password')) return response({access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'user'}});
      const query=new URL(input).searchParams;
      return response(query.get('event_id')===`eq.${activeEventId}` ? [] : [{role:'owner'}]);
    });
    vi.stubGlobal('fetch',fetcher);
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(authStore.rolesSnapshot()).toEqual([]);
  });
});
describe('mensajes de error de cuentas',()=>{
  it('traduce los errores de Supabase a qué pasó y qué hacer',async()=>{
    const {humanAuthError}=await import('./auth');
    expect(humanAuthError(400,'Invalid login credentials')).toMatch(/no coinciden/);
    expect(humanAuthError(400,'Email not confirmed')).toMatch(/confirmaste/);
    expect(humanAuthError(422,'User already registered')).toMatch(/Ya hay una cuenta/);
    expect(humanAuthError(422,'Password is known to be weak','weak_password')).toMatch(/muy común/);
    expect(humanAuthError(429,'email rate limit exceeded','over_email_send_rate_limit')).toMatch(/límite de mails por hora/);
    expect(humanAuthError(429,'request rate limit reached')).toMatch(/demasiados intentos/);
    expect(humanAuthError(500,'boom')).toMatch(/no responde/);
    expect(humanAuthError(400,'some_internal_code happened')).toMatch(/No se pudo completar/);
  });
});
describe('F9.3 · renovación de la sesión',()=>{
  const login=(refresh='refresh',expires=3600)=>response({access_token:'access',refresh_token:refresh,expires_in:expires,user:{id:'user'}});
  const other=(expiresIn=3600)=>JSON.stringify({access_token:'otra',refresh_token:'otra-r',expires_at:Math.floor(Date.now()/1000)+expiresIn,user:{id:'user'}});
  it('si otra pestaña ya la renovó, usa esa sin pedir otra',async()=>{
    const fetcher=vi.fn(async(url:string)=>url.includes('grant_type=password') ? login() : response([]));
    vi.stubGlobal('fetch',fetcher);
    const {auth}=await import('./auth');
    await auth.login('u@example.invalid','password');
    localStorage.setItem('mc-auth-session',other());
    expect(await auth.refresh()).toBe(true);
    expect(await auth.accessToken()).toBe('otra');
    expect(fetcher.mock.calls.some(([u])=>String(u).includes('grant_type=refresh_token'))).toBe(false);
  });
  it('clave ya usada por otra pestaña: se queda con la renovada en vez de cerrar la sesión',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=password')) return login();
      if(url.includes('grant_type=refresh_token')) { localStorage.setItem('mc-auth-session',other()); return response({message:'Invalid Refresh Token: Already Used',code:'refresh_token_already_used'},400); }
      return response([]);
    }));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(await auth.refresh()).toBe(true);
    expect(authStore.snapshot()?.id).toBe('user');
    expect(await auth.accessToken()).toBe('otra');
  });
  it('clave rechazada y nadie la renovó: cierra la sesión',async()=>{
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('grant_type=password') ? login() : url.includes('grant_type=refresh_token') ? response({message:'Invalid Refresh Token'},400) : response([])));
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(await auth.refresh()).toBe(false);
    expect(authStore.snapshot()).toBeNull();
  });
  it('con varias pestañas, renueva una a la vez (candado del navegador)',async()=>{
    const request=vi.fn(async(_name:string,fn:()=>Promise<boolean>)=>fn());
    vi.stubGlobal('navigator',{locks:{request},onLine:true});
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('grant_type=password') ? login() : url.includes('grant_type=refresh_token') ? login('nueva') : response([])));
    const {auth}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(await auth.refresh()).toBe(true);
    expect(request).toHaveBeenCalledWith('mc-auth-refresh',expect.any(Function));
    expect(JSON.parse(localStorage.getItem('mc-auth-session')!).refresh_token).toBe('nueva');
  });
  it('dos pestañas a la vez: con el candado, una sola pide la renovación y la otra usa esa',async()=>{
    let chain=Promise.resolve();
    const request=vi.fn((_n:string,fn:()=>Promise<boolean>)=>{ const run=chain.then(fn); chain=run.then(()=>undefined,()=>undefined); return run; });
    vi.stubGlobal('navigator',{locks:{request},onLine:true});
    let renewals=0;
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
      if(url.includes('grant_type=password')) return login();
      if(url.includes('grant_type=refresh_token')) { renewals++; await new Promise(r=>setTimeout(r,5)); return renewals===1 ? login('nueva') : response({message:'Invalid Refresh Token: Already Used'},400); }
      return response([]);
    }));
    const tabA=await import('./auth');
    await tabA.auth.login('u@example.invalid','password');
    vi.resetModules();
    const tabB=await import('./auth');               // otra pestaña: lee la misma sesión guardada
    expect(await Promise.all([tabA.auth.refresh(),tabB.auth.refresh()])).toEqual([true,true]);
    expect(renewals).toBe(1);
    expect(tabB.authStore.snapshot()?.id).toBe('user');
  });
  it('si el navegador no da el candado, renueva igual sin él',async()=>{
    vi.stubGlobal('navigator',{locks:{request:()=>Promise.reject(new DOMException('no','SecurityError'))},onLine:true});
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url.includes('grant_type=password') ? login() : url.includes('grant_type=refresh_token') ? login('nueva') : response([])));
    const {auth}=await import('./auth');
    await auth.login('u@example.invalid','password');
    expect(await auth.refresh()).toBe(true);
    expect(JSON.parse(localStorage.getItem('mc-auth-session')!).refresh_token).toBe('nueva');
  });
  it('si cerró sesión mientras esperaba su turno, no la vuelve a abrir',async()=>{
    let release!:()=>void;
    const gate=new Promise<void>(r=>release=r);
    vi.stubGlobal('navigator',{locks:{request:async(_n:string,fn:()=>Promise<boolean>)=>{ await gate; return fn(); }},onLine:true});
    const fetcher=vi.fn(async(url:string)=>url.includes('grant_type=password') ? login() : url.includes('grant_type=refresh_token') ? login('nueva') : response([]));
    vi.stubGlobal('fetch',fetcher);
    const {auth,authStore}=await import('./auth');
    await auth.login('u@example.invalid','password');
    const refreshing=auth.refresh();
    await auth.logout();
    release();
    expect(await refreshing).toBe(false);
    expect(authStore.snapshot()).toBeNull();
    expect(fetcher.mock.calls.some(([u])=>String(u).includes('grant_type=refresh_token'))).toBe(false);
  });
  async function withTimer(expires:number,onLine=true,visible='visible',trigger:'timer'|'online'|'visibilitychange'='timer'){
    let tick!:()=>void;
    const on:Record<string,()=>void>={};
    vi.stubGlobal('window',{addEventListener:vi.fn((name:string,fn:()=>void)=>{ on[name]=fn; }),setInterval:vi.fn((fn:()=>void,ms:number)=>{ if(ms===60e3) tick=fn; })});
    vi.stubGlobal('document',{visibilityState:visible});
    vi.stubGlobal('navigator',{onLine});
    vi.stubGlobal('location',{origin:'https://site.example.org',pathname:'/panel',search:'',hash:''});
    const fetcher=vi.fn(async(url:string)=>url.includes('grant_type=password') ? login('refresh',expires) : url.includes('grant_type=refresh_token') ? login('nueva') : response([]));
    vi.stubGlobal('fetch',fetcher);
    const {auth}=await import('./auth');
    await auth.login('u@example.invalid','password');
    (trigger==='timer' ? tick : on[trigger])();
    await Promise.resolve(); await Promise.resolve();
    return fetcher.mock.calls.filter(([u])=>String(u).includes('grant_type=refresh_token')).length;
  }
  it('renueva sola 5 minutos antes de vencer',async()=>{ expect(await withTimer(200)).toBe(1); });
  it('al volver la señal o la pestaña, renueva si está por vencer',async()=>{
    expect(await withTimer(200,true,'visible','online')).toBe(1);
    vi.resetModules(); localStorage.removeItem('mc-auth-session');
    expect(await withTimer(200,true,'visible','visibilitychange')).toBe(1);
  });
  it('lejos del vencimiento no pide nada',async()=>{ expect(await withTimer(3600)).toBe(0); });
  it('sin señal o con la pestaña escondida no insiste',async()=>{
    expect(await withTimer(200,false)).toBe(0);
    vi.resetModules(); localStorage.removeItem('mc-auth-session');
    expect(await withTimer(200,true,'hidden')).toBe(0);
  });
});
