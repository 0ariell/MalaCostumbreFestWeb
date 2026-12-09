// Cadena fija de controles (lámina 2): cada paso es una compuerta; si uno falla, se frena ahí.
// 1) pruebas  2) guías  3) tipos + build  4) base (si cambió supabase/)  5) pantallas (e2e)  6) revisión en paralelo.
// Uso: npm run listo   ·   npm run listo -- --sin-e2e   (más rápido, para cambios que no tocan pantallas)
import { execSync, spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
try { execSync('git fetch -q origin main', { stdio: 'ignore' }); } catch { /* sin red */ }
// Contra el punto donde la rama salió de main (no contra main de hoy): así un cambio ya unido igual se revisa entero.
const base = sh('git merge-base origin/main HEAD').trim() || 'origin/main';
const changed = (sh(`git diff ${base} --name-only`) + sh('git ls-files --others --exclude-standard')).split('\n').filter(Boolean);
if (!changed.length && !args.includes('--todo')) { console.log('listo: no hay cambios contra main. Para correr igual todos los controles: npm run listo -- --todo'); process.exit(0); }
const touches = (re) => changed.some((f) => re.test(f));
const win = process.platform === 'win32';

const steps = [
  { name: 'Pruebas del código', cmd: 'npm test' },
  { name: 'Control de las guías', cmd: 'npm run check:docs' },
  { name: 'Tipos y build', cmd: 'npm run build' },
  { name: 'Pruebas de la base', cmd: win ? 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-db-local.ps1 -Repo .' : 'npm run test:db',
    skip: !touches(/^supabase\//) && 'no cambió supabase/' },
  // En Windows usa el Edge instalado (no hace falta bajar el navegador de Playwright); se cambia con PLAYWRIGHT_CHANNEL.
  // Menos pruebas a la vez y un reintento (como hacía CI): con todas en paralelo la compu se satura y fallan por tiempo.
  { name: 'Pruebas de pantallas', cmd: 'npm run e2e -- --workers=3 --retries=1', env: win && !process.env.PLAYWRIGHT_CHANNEL ? { PLAYWRIGHT_CHANNEL: 'msedge' } : {},
    skip: args.includes('--sin-e2e') && 'pedido --sin-e2e' },
  { name: 'Revisión en paralelo', cmd: 'npm run revisar',
    skip: !touches(/^(supabase\/|src\/lib\/data\/|src\/lib\/door\/|src\/lib\/domain\/permissions|worker\/|src\/components\/web\/Checkout|scripts\/hooks\/|scripts\/lib\/|scripts\/(listo|revisar)\.mjs|\.claude\/settings\.json|public\/_headers)/) && 'no toca plata, permisos, base, pagos ni las trabas' },
];

const summary = [];
for (const s of steps) {
  if (s.skip) { summary.push(`– ${s.name}: salteado (${s.skip})`); continue; }
  process.stdout.write(`\n▶ ${s.name}: ${s.cmd}\n`);
  const t = Date.now();
  const r = spawnSync(s.cmd, { shell: true, stdio: 'inherit', env: { ...process.env, ...(s.env || {}) } });
  const secs = Math.round((Date.now() - t) / 1000);
  if (r.status !== 0) {
    summary.push(`✘ ${s.name} (${secs} s)`);
    console.log(`\n${summary.join('\n')}\n\nNO ESTÁ LISTO: falló "${s.name}". Corregilo y volvé a correr npm run listo.`);
    process.exit(1);
  }
  summary.push(`✔ ${s.name} (${secs} s)`);
}
console.log(`\n${summary.join('\n')}\n\nLISTO: todos los controles en verde.`);
