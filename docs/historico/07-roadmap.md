> **Histórico.** Este documento es de una etapa anterior y no describe el sistema actual. Lo vigente está en [docs/README.md](../README.md).

# 7 · Roadmap

Hoy: 13/10/2026. Fiesta: 20/11/2026. **5 semanas.**

## Estado actual: prototipo completo ✅

Toda la interfaz funciona de punta a punta con datos de ejemplo (`PUBLIC_DATA_SOURCE=mock`): web, compra, mis entradas, panel por rol, puerta y barra. Además ya están el esquema de base con RLS y las RPC, probados contra un Postgres real. Lo que falta es **conectar** (Supabase, Mercado Pago, mails) y **operar**.

## Plan por semana

| Semana | Fechas | Entregable | Terminado cuando… |
|---|---|---|---|
| **1** | 13–19 oct | Cuentas (Cloudflare, Supabase prod + staging, Gmail, Brevo). Deploy de la web en `pages.dev`. Migración aplicada. Auth real (registro, login, magic link). Landing con contenido real | La landing está online con el contenido final y se puede crear una cuenta real |
| **2** | 20–26 oct | Adaptador Supabase para lecturas y escrituras. Edge Functions `mp-create-preference`, `mp-webhook`, `send-mail`, `qr-token`. Checkout con MP sandbox. Mails de entrada | Una compra sandbox llega por mail con QR y aparece en el panel en vivo. **Abre Preventa 1** (con MP real) |
| **3** | 27 oct–2 nov | Panel de públicas y organizador sobre datos reales: venta en efectivo, listas, rendiciones. Turnstile. 2FA del staff | Las públicas venden en efectivo y el organizador recibe la plata en el sistema |
| **4** | 3–9 nov | Owner: tablero en vivo (Realtime), caja, reembolsos por MP, exportes. Backups + restauración probada | El owner opera todo sin tocar la base |
| **5** | 10–16 nov | Puerta (cámara, sin señal con lista descargada) y barra sobre datos reales. Pruebas de carga. **Simulacro** con el equipo y celulares reales | Simulacro de 50 ingresos y 50 consumos sin errores, con y sin señal |
| **Evento** | 17–20 nov | Code freeze, recordatorios, precarga offline, guardia técnica | — |

**Si el tiempo aprieta**, este es el orden: venta + QR + mail → links de pública → efectivo + listas → puerta → barra → panel completo → transferencias.

## Lo que necesito de ustedes

| Para | Qué | Cuándo |
|---|---|---|
| Semana 1 | Crear las cuentas gratis (Cloudflare, Supabase, Gmail dedicado, Brevo) y darme acceso | Ya |
| Semana 1 | Line-up, horarios, dirección, preguntas frecuentes, fotos; logos en PNG/SVG | Ya |
| Semana 2 | Credenciales de Mercado Pago (primero de prueba, después productivas) | Antes del 24/10 |
| Semana 2 | Precios y cupos finales de cada tanda; mesas | Antes del 24/10 |
| Semana 3 | Esquema de comisiones y topes de efectivo | Antes del 30/10 |
| Semana 4 | Carta y precios de barra; política de reembolsos; términos revisados | Antes del 6/11 |
| Opcional | Dominio `.com.ar` | Cuando quieran |

## Fase 2 (después del 20/11)

Wallet de Apple/Google · lista de espera con reventa a precio original · combos con canje · stock de barra · facturación automática (ARCA) · mapa de mesas · seguir la fiesta / próximas ediciones · reportes post-evento.
