/**
 * mp-reporte: herramienta de diagnóstico para los reportes de Mercado Pago (liquidaciones y movimientos).
 * Se usó para ver qué datos trae cada transferencia (quién la mandó). Solo la llama la base, con la misma
 * clave interna que la conciliación. No mueve plata: configura o pide reportes y devuelve solo las filas pedidas.
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const ok = bearer.length === 64 && await fetch(`${SUPABASE_URL}/rest/v1/rpc/recon_worker_authorize`, {
    method: 'POST', headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_token: bearer }),
  }).then((r) => r.json()).catch(() => false) === true;
  if (!ok) return json({ error: 'Sin permiso.' }, 401);
  const token = Deno.env.get('MP_ACCESS_TOKEN');
  if (!token) return json({ error: 'sin token' }, 503);
  const mp = (path: string, init: RequestInit = {}) => fetch(`https://api.mercadopago.com${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(25000) });
  const body = await req.json().catch(() => ({})) as { action?: string; begin?: string; end?: string; file?: string; ids?: string[]; type?: string; columns?: string[] };
  const kind = body.type === 'release' ? 'release_report' : 'settlement_report';
  if (body.action === 'config') { const r = await mp(`/v1/account/${kind}/config`); return json({ status: r.status, body: await r.json().catch(() => null) }); }
  if (body.action === 'config_crear') {
    const cfg = { file_name_prefix: 'mala-costumbre', display_timezone: 'GMT-03', header_language: 'es', show_fee_prevision: false, show_chargeback_cancel: true,
      coupon_detailed: false, include_withdraw: true, shipping_detail: false, refund_detailed: true,
      frequency: { hour: 0, type: 'monthly', value: 1 },
      columns: ['SOURCE_ID', 'TRANSACTION_DATE', 'TRANSACTION_TYPE', 'TRANSACTION_AMOUNT', 'PAYMENT_METHOD_TYPE', 'PAYMENT_METHOD', 'DESCRIPTION', 'EXTERNAL_REFERENCE',
        'PAYER_NAME', 'PAYER_ID_TYPE', 'PAYER_ID_NUMBER', 'POI_BANK_NAME', 'POI_WALLET_NAME', 'PAY_BANK_TRANSFER_ID'].map((key) => ({ key })) };
    const r = await mp(`/v1/account/${kind}/config`, { method: 'POST', body: JSON.stringify(cfg) });
    return json({ status: r.status, body: await r.text() });
  }
  if (body.action === 'config_min' && Array.isArray(body.columns)) {
    const cfg = { file_name_prefix: 'mala-costumbre-movimientos', display_timezone: 'GMT-03', execute_after_withdrawal: false, scheduled: false, frequency: { hour: 0, type: 'monthly', value: 1 },
      columns: body.columns.filter((c) => /^[A-Z_]{2,40}$/.test(c)).map((key) => ({ key })) };
    const r = await mp(`/v1/account/${kind}/config`, { method: 'POST', body: JSON.stringify(cfg) });
    return json({ status: r.status, body: await r.text() });
  }
  if (body.action === 'crear') { const r = await mp(`/v1/account/${kind}`, { method: 'POST', body: JSON.stringify({ begin_date: body.begin, end_date: body.end }) }); return json({ status: r.status, body: await r.text() }); }
  if (body.action === 'lista') { const r = await mp(`/v1/account/${kind}/list`); const l = await r.json().catch(() => []); return json({ status: r.status, body: Array.isArray(l) ? l.slice(0, 8) : l }); }
  if (body.action === 'bajar' && body.file && /^[\w.\-]+$/.test(body.file)) {
    const r = await mp(`/v1/account/${kind}/${body.file}`);
    const text = await r.text();
    const lines = text.split(/\r?\n/);
    // Solo el encabezado y las filas de los pagos pedidos (no se trae el resto del reporte).
    const ids = (body.ids ?? []).filter((x) => /^\d+$/.test(x));
    return json({ status: r.status, header: lines[0], rows: lines.slice(1).filter((l) => ids.some((id) => l.includes(id))), total: lines.length - 1 });
  }
  return json({ error: 'acción' }, 400);
});
