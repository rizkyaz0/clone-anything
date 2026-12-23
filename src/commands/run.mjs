import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { missingTools, readConfig } from '../lib/util.mjs';

export const help = `clone-kit run <install|dev|web|check> [--app <dir>]

Run the stack's own commands from app/.clone-kit.json, whatever the stack is.
  install  dependency install
  dev      start the app (foreground; desktop stacks open a window)
  web      desktop stacks with a web UI: frontend only, in a browser (for compare)
  check    lint/typecheck/build — the production check used before declaring a clone done`;

export default async function run(argv) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { app: { type: 'string', default: '.' } } });
  const what = positionals[0];
  const cfg = await readConfig(values.app);
  const lists = { install: cfg.install, dev: [cfg.dev], web: cfg.web ? [cfg.web] : [], check: cfg.check };
  if (!lists[what]) throw new Error('Usage: clone-kit run <install|dev|web|check> [--app <dir>]');
  if (!lists[what].length) {
    console.log(`No "${what}" command configured for stack ${cfg.stack}. Edit ${cfg._file}.`);
    return;
  }
  if (what === 'dev' || what === 'check') {
    const missing = missingTools(cfg.requires);
    if (missing.length) throw new Error(`Missing tools:\n${missing.map((t) => `  ${t.bin} — ${t.hint}`).join('\n')}`);
  }
  for (const cmd of lists[what]) {
    console.log(`$ ${cmd.join(' ')}`);
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: cfg._dir, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.error) throw new Error(`Could not run "${cmd[0]}": ${r.error.message}`);
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
  if (what === 'check') console.log('\nProduction check passed.');
}
