import { test, expect } from '@playwright/test';
import { install, login, USERS } from './mock';
import { realCatalog, EVENT_ID, EVENT_ROW, TYPES } from './fixtures/catalog';

const headers = { 'access-control-allow-origin': '*' };
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
const token = '99999999-1111-4111-8111-111111111111';
const preview = { token, total: 500000, payNow: 200000, balance: 300000, promoterCode: 'ariel', items: [{ ticketTypeId: 't-cor', quantity: 1, name: 'LA MALA', fullAmount: 500000 }] };

test('el resumen aparece al elegir y la seña se guarda en el servidor antes de compartir', async ({page,context}) => {
  await login(context,'rrpp');
  await install(page,{persona:'rrpp',latency:0});
  await realCatalog(page);
  let input: any;
  await page.route(/rpc\/create_sales_link/,async (route) => { input=route.request().postDataJSON(); await route.fulfill(json(token)); });
  await page.goto('/panel/links');
  await expect(page.getByText('El cliente recibe esto')).toHaveCount(0);
  await page.getByRole('button',{name:'Mesas y VIP',exact:true}).click();
  await page.getByRole('button',{name:'Agregar LA MALA',exact:true}).click();
  await expect(page.getByText('El cliente recibe esto')).toBeVisible();
  await page.getByLabel('Cobrar una seña').check();
  await expect(page.getByLabel(/A cobrar ahora por unidad/)).toHaveValue('200.000');
  await page.getByRole('button',{name:'Generar link de reserva',exact:true}).click();
  await expect(page.getByLabel('Link de compra')).toHaveValue(new RegExp(`reserva=${token}`));
  expect(input.p_promoter).toBe(USERS.rrpp.id);
  expect(input.p_items).toEqual([{ticketTypeId:'t-cor',quantity:1,deposit:200000}]);
  if (process.env.REVIEW_CAPTURE) {
    for (const viewport of [{width:390,height:844},{width:1440,height:1000}]) {
      await page.setViewportSize(viewport);
      await page.screenshot({path:`.impeccable/review/senas-${viewport.width}.png`,fullPage:true});
    }
  }
  await page.getByRole('button',{name:'Limpiar selección',exact:true}).click();
  await expect(page.getByText('El cliente recibe esto')).toHaveCount(0);
});

test('el comprador paga la seña validada y conserva el token al ingresar', async ({page,context}) => {
  await install(page,{persona:'cliente',latency:0}); await realCatalog(page);
  await page.route(/rpc\/sales_link_preview/,r=>r.fulfill(json(preview)));
  await page.goto(`/checkout?reserva=${token}`);
  await expect(page.getByText('Seña a pagar ahora').first()).toBeVisible();
  await expect(page.getByText(/El QR se habilita al confirmar la seña/).first()).toBeVisible();
  const next=await page.getByRole('link',{name:'Ingresar',exact:true}).getAttribute('href');
  expect(new URL(next!,'https://test.local').searchParams.get('next')).toBe(`/checkout?reserva=${token}`);
  await login(context,'cliente');
  await page.reload();
  let input: any;
  await page.route(/functions\/v1\/crear-pago/,async r=>{input=r.request().postDataJSON(); await r.fulfill({...json({error:'Prueba finalizada'}),status:400});});
  await page.check('#co-terms');
  await page.getByRole('radio', { name: /^Tarjeta/ }).click(); await page.getByRole('button', { name: 'Sigo con tarjeta' }).click();
  await page.getByRole('button',{name:/Pagar.*200.000.*con tarjeta/}).click();
  await expect.poll(()=>input?.salesLinkToken).toBe(token);
  expect(input).not.toHaveProperty('payNow');
  expect(input.eventId).toBe(EVENT_ID);
});

test('la mesa señada muestra QR válido, avance, saldo y vencimiento', async ({page,context}) => {
  await login(context,'cliente');
  await install(page,{persona:'cliente',latency:0}); await realCatalog(page);
  const orderId='88888888-1111-4111-8111-111111111111';
  const lead='77777777-1111-4111-8111-111111111111';
  const due='2026-11-21T07:00:00.000Z';
  const order={id:orderId,event_id:EVENT_ID,buyer_id:USERS.cliente.id,buyer_name:'Lucía Fernández',buyer_dni:'40123456',buyer_email:USERS.cliente.email,channel:'online',status:'pagada',subtotal:200000,fees:0,total:200000,contract_total:500000,balance_paid:0,balance_due_at:due,created_at:'2026-11-20T22:00:00.000Z',paid_at:'2026-11-20T22:01:00.000Z',created_by:USERS.cliente.id,items:[{order_id:orderId,batch_id:'t-cor-b0',ticket_type_id:'t-cor',quantity:1,unit_price:500000,unit_fee:0}]};
  const tickets=Array.from({length:25},(_,i)=>({id:i===0?lead:`77777777-1111-4111-8111-${String(i).padStart(12,'0')}`,order_id:orderId,event_id:EVENT_ID,ticket_type_id:'t-cor',batch_id:'t-cor-b0',owner_id:USERS.cliente.id,holder_name:i?'Acompañante':'Lucía Fernández',holder_dni:i?'—':'40123456',status:'valida',transfers:0,pass_id:i?lead:null,wallet_id:null,updated_at:'2026-11-20T22:01:00.000Z'}));
  await page.route(/rpc\/my_bootstrap/,r=>r.fulfill(json({event:{...EVENT_ROW,settings:{...EVENT_ROW.settings,deposit_due_time:'04:00'}},ticket_types:TYPES.map(({batches,...t})=>t),batches:TYPES.flatMap((t)=>t.batches),orders:[order],tickets,wallets:[],secrets:{[lead]:'secret-deposito'},roles:[]})));
  await page.goto('/mi-cuenta');
  await expect(page.getByText('Lista para entrar')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Faltan $300.000' })).toBeVisible();
  await expect(page.getByRole('progressbar',{name:'Pago de la mesa'})).toHaveAttribute('aria-valuenow','200000');
  await expect(page.getByText('$200.000 abonados')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Saldo de la reserva' }).getByText(/sábado.*21\/11.*04:00/)).toBeVisible();
  await expect(page.getByText(/Este QR ya está activo/)).toBeVisible();
  if (process.env.REVIEW_CAPTURE) {
    await page.screenshot({path:'.impeccable/review/mesa-senada-mobile.png',fullPage:true});
    await page.setViewportSize({width:1440,height:1000});
    await page.screenshot({path:'.impeccable/review/mesa-senada-desktop.png',fullPage:true});
  }
});

test('el menú del dueño va plano, con subtítulos y sin opciones ocultas', async ({page,context})=>{
  await login(context,'owner'); await install(page,{persona:'owner',latency:0});
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/panel/ventas');
  const menu=page.locator('aside');
  await expect(menu.getByRole('button',{name:'Dueño',exact:true})).toHaveCount(0);
  for (const group of ['Ventas','Entradas y web','Equipo','Gente','La noche','La fecha','Sistema']) await expect(menu.getByText(group,{exact:true})).toBeVisible();
  await expect(menu.getByRole('link',{name:'Puesta en marcha',exact:true})).toBeVisible();
  await expect(menu.getByRole('link',{name:'Carta de la barra',exact:true})).toBeVisible();
  await expect(menu.getByRole('link',{name:'Todas las ventas',exact:true})).toHaveAttribute('aria-current','page');
  await expect(menu.getByRole('link',{name:'Datos del evento',exact:true})).toBeVisible();
});
