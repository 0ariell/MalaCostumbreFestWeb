// Cadena fija de controles (lámina 2): cada paso es una compuerta; si uno falla, se frena ahí.
// 1) pruebas  2) guías  3) tipos + build  4) base (si cambió supabase/)  5) pantallas (e2e)  6) revisión en paralelo.
// Uso: npm run listo   ·   npm run listo -- --completo (todos los controles, aunque no haya cambios; --todo es lo mismo)
//      ·   npm run listo -- --sin-e2e
// Pantallas: corre solo las pruebas de las páginas a las que llega el cambio (scripts/lib/impacto.mjs); lo que no se
// puede deducir corre todas. Todas, siempre, con --completo: antes de cada fiesta y una vez por semana.
// Las reglas de qué pasos corren están en stepsFor() y se prueban en src/lib/listo.test.ts.
import { execSync, spawnSync } from 'node:child_process';
import { e2eTargets } from './lib/impacto.mjs';

export function stepsFor({ changed, args = [], win = false, env = {}, impact = e2eTargets }) {
  const touches = (re) => changed.some((f) => re.test(f));
  const full = args.includes('--completo') || args.includes('--todo');
  const screens = full ? { mode: 'all', specs: [], reason: 'pedido --completo' } : impact(changed);
  const only = screens.mode === 'some' ? ` ${screens.specs.join(' ')}` : '';
  return [
  { name: 'Pruebas del código', cmd: 'npm test' },
  { name: 'Control de las guías', cmd: 'npm run check:docs' },
  { name: 'Tipos y build', cmd: 'npm run build' },
  { name: 'Pruebas de la base', cmd: win ? 'powershell -NoProfile -ExecutionPolicy Bypass -File scripts/test-db-local.ps1 -Repo .' : 'npm run test:db',
    skip: !touches(/^supabase\//) && 'no cambió supabase/' },
  // En Windows usa el Edge instalado (no hace falta bajar el navegador de Playwright); se cambia con PLAYWRIGHT_CHANNEL.
  // Menos pruebas a la vez y un reintento (como hacía CI): con todas en paralelo la compu se satura y fallan por tiempo.
  { name: 'Pruebas de pantallas', cmd: `npm run e2e -- --workers=3 --retries=1${only}`, why: screens.reason,
    env: win && !env.PLAYWRIGHT_CHANNEL ? { PLAYWRIGHT_CHANNEL: 'msedge' } : {},
    skip: (args.includes('--sin-e2e') && 'pedido --sin-e2e') || (screens.mode === 'none' && screens.reason) },
  { name: 'Revisión en paralelo', cmd: 'npm run revisar',
    skip: !touches(/^(supabase\/|src\/lib\/data\/|src\/lib\/door\/|src\/lib\/domain\/permissions|worker\/|src\/components\/web\/Checkout|scripts\/hooks\/|scripts\/lib\/|scripts\/(listo|revisar)\.mjs|\.claude\/settings\.json|public\/_headers)/) && 'no toca plata, permisos, base, pagos ni las trabas' },
  ];
}

/** Corre un comando de git; si falla, corta todo con error (un control que no pudo mirar no puede dar verde). */
function git(cmd) {
  try { return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { console.error(`listo: falló "git ${cmd}": ${String(e.stderr || e.message).trim()}\nNO ESTÁ LISTO: sin git no se puede saber qué controlar.`); process.exit(1); }
}

const isMain = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/listo.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  try { execSync('git fetch -q origin main', { stdio: 'ignore' }); } catch { /* sin red: compara con lo que haya */ }
  // Contra el punto donde la rama salió de main (no contra main de hoy). MC_LISTO_BASE lo cambia (para las pruebas).
  const base = (process.env.MC_LISTO_BASE || git('merge-base origin/main HEAD')).trim();
  const changed = (git(`diff ${base} --name-only`) + git('ls-files --others --exclude-standard')).split('\n').filter(Boolean);
  if (!changed.length && !args.includes('--todo') && !args.includes('--completo')) { console.log('listo: no hay cambios contra main. Para correr igual todos los controles: npm run listo -- --completo'); process.exit(0); }
  const steps = stepsFor({ changed, args, win: process.platform === 'win32', env: process.env });
  // MC_LISTO_SOLO_PLAN=1: muestra qué correría y sale (para las pruebas de listo).
  if (process.env.MC_LISTO_SOLO_PLAN === '1') { for (const s of steps) console.log(`${s.skip ? '–' : '▶'} ${s.name}`); process.exit(0); }

  const summary = [];
  for (const s of steps) {
    if (s.skip) { summary.push(`– ${s.name}: salteado (${s.skip})`); continue; }
    process.stdout.write(`\n▶ ${s.name}${s.why ? ` (${s.why})` : ''}: ${s.cmd}\n`);
    const t = Date.now();
    const r = spawnSync(s.cmd, { shell: true, stdio: 'inherit', env: { ...process.env, ...(s.env || {}) } });
    const secs = Math.round((Date.now() - t) / 1000);
    if (r.status !== 0) {
      summary.push(`✘ ${s.name} (${secs} s)`);
      console.log(`\n${summary.join('\n')}\n\nNO ESTÁ LISTO: falló "${s.name}". Corregilo y volvé a correr npm run listo.`);
      process.exit(1);
    }
    summary.push(`✔ ${s.name} (${secs} s${s.why ? ` · ${s.why}` : ''})`);
  }
  console.log(`\n${summary.join('\n')}\n\nLISTO: todos los controles en verde.`);

}
