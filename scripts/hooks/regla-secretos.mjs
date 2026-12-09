// Regla de la traba de claves: qué rutas y comandos se bloquean. La usa scripts/hooks/secretos.mjs y la prueban
// las pruebas de src/lib/hooks.test.ts.

const SECRET_FILE = /(^|[\\/])(\.env(\.(?!example\b)[\w.-]+)?|\.dev\.vars|[\w.-]*\.(pem|key|p12|pfx)|credentials[\w.-]*\.json|service[-_]?account[\w.-]*\.json)$/i;
// .env seguido de nada, de otro nombre o de comodines (* ?), salvo el ejemplo (.env.example).
const SECRET_IN_COMMAND = /(^|[\s'"=\/\\<>|;&(])(\.env(?!\.example\b)[\w.*?-]*|\.dev\.vars[\w.*?-]*)(?=$|[\s'";|&)])|SERVICE_ROLE_KEY|MP_ACCESS_TOKEN|MP_WEBHOOK_SECRET|RESEND_API_KEY/i;

export function blockReason(input) {
  const t = input?.tool_input ?? {};
  const paths = [t.file_path, t.path, t.notebook_path].filter((p) => typeof p === 'string');
  for (const p of paths) if (SECRET_FILE.test(p)) return `"${p}" tiene claves secretas: no se lee ni se edita (AGENTS.md, regla 3).`;
  const cmd = typeof t.command === 'string' ? t.command : '';
  if (cmd && SECRET_IN_COMMAND.test(cmd)) return 'El comando toca un archivo o variable de claves secretas: bloqueado (AGENTS.md, regla 3).';
  // Patrones de búsqueda (Grep glob, Glob pattern) que apuntan a archivos de claves: .env, .env*, .dev.vars, *.pem…
  const secretGlob = (g) => (/(^|[\\/{,])\.env(\b|\*|$)|\.dev\.vars|\.(pem|key|p12|pfx)\b/i.test(g) || SECRET_FILE.test(g)) && !/\.env\.example$/i.test(g);
  if (typeof t.glob === 'string' && secretGlob(t.glob)) return 'Buscar dentro de archivos de claves está bloqueado (AGENTS.md, regla 3).';
  if (input?.tool_name === 'Glob' && typeof t.pattern === 'string' && secretGlob(t.pattern)) return 'Listar archivos de claves está bloqueado (AGENTS.md, regla 3).';
  return null;
}

