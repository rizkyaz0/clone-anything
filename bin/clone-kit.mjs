#!/usr/bin/env node
const commands = {
  stacks: () => import('../src/commands/stacks.mjs'),
  init: () => import('../src/commands/init.mjs'),
  scan: () => import('../src/commands/scan.mjs'),
  'sync-assets': () => import('../src/commands/sync-assets.mjs'),
  compare: () => import('../src/commands/compare.mjs'),
  run: () => import('../src/commands/run.mjs'),
};

const usage = `clone-kit — rebuild any website in any stack

  clone-kit stacks                          list stack profiles
  clone-kit init <url> --stack <id>         clone a site into clones/<name> with that stack
  clone-kit init --name <n> --stack <id>    new project (no URL) in projects/<name>
  clone-kit scan <url> [--out dir]          capture screenshots, tokens, fonts, assets, content, motion hints
  clone-kit sync-assets <research> <app>    copy verified assets + generate fonts.css + asset-map.json
  clone-kit run <install|dev|web|check>     run the stack's own commands (--app <dir>)
  clone-kit compare <url> [local-url]       same-viewport screenshots, pixel diff, HTML report (--app <dir>)

Run "clone-kit <command> --help" for options.`;

const [name, ...rest] = process.argv.slice(2);
if (!name || name === '--help' || name === '-h' || !commands[name]) {
  console.log(usage);
  process.exit(name && !['--help', '-h'].includes(name) ? 1 : 0);
}
try {
  const mod = await commands[name]();
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(mod.help);
  } else {
    await mod.default(rest);
  }
} catch (err) {
  console.error(`\nclone-kit ${name}: ${err.message}`);
  if (process.env.CLONE_KIT_DEBUG) console.error(err.stack);
  process.exit(1);
}
