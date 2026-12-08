# Plantilla: revisión independiente (Claude, solo lectura)

Lo normal es `npm run revisar`, que lanza tres revisores en paralelo con este mismo criterio. Esta plantilla es para
una revisión a mano de algo puntual.

Para todo cambio que toca plata, permisos, autenticación o SQL de producción ([AGENTS.md](../../../AGENTS.md)).

```
claude -p "<pedido>" --model opus --effort high --tools Read,Grep,Glob --permission-mode default --output-format json
```

## Pedido (completar)
Sos revisor independiente de seguridad y correctitud de la ticketera Mala Costumbre. Solo podés leer.
Leé `AGENTS.md`. Revisá el cambio de la rama `<rama>` en `<ruta>`: archivos `<lista>`.
Qué hace el cambio: <resumen>. Qué no puede pasar: <invariantes: nadie cobra dos veces, un QR no entra dos veces,
nadie ve datos de otra fecha o de otra persona, nadie sin rol de dueño puede…>.
Buscá: errores que cuesten plata o dejen entrar a alguien, permisos de más (`security definer`, RLS, `grant`), carreras
entre dos pedidos simultáneos, datos personales expuestos, y si la vuelta atrás anotada funciona.
Respondé con una lista ordenada por gravedad (crítico, alto, medio, bajo), cada hallazgo con `archivo:línea`, el caso
concreto que lo rompe y el arreglo sugerido. Si no encontrás nada grave, decilo.
