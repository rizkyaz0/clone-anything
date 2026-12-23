import { parseArgs } from 'node:util';
import { spawnSync } from 'node:child_process';
import { cp, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getStack } from '../lib/stacks.mjs';
import { ROOT, ensureDir, exists, missingTools, normalizeUrl, readJson, siteName, slug, writeJson } from '../lib/util.mjs';

export const help = `clone-kit init [url] --stack <id> [options]

With a URL:  clones/<name>/{research,app}   — rebuild that site in the chosen stack.
Without one: projects/<name>/{research,app} — a new project from scratch (--name required).
app/.clone-kit.json is the stack contract every other command reads.

  --stack <id>     One of: clone-kit stacks   (default: html)
  --name <name>    Folder and app name (default: derived from the URL)
  --no-install     Scaffold only, skip dependency install
  --no-scaffold    Create folders and config only (scaffold the app yourself)
`;

function run(cmd, cwd) {
  console.log(`  $ ${cmd.join(' ')}`);
  // Windows: npm, npx and composer are .cmd shims that only start through a shell
  const r = spawnSync(cmd[0], cmd.slice(1), { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.error) throw new Error(`Could not run "${cmd[0]}": ${r.error.message}`);
  if (r.status !== 0) throw new Error(`"${cmd.join(' ')}" exited with code ${r.status}`);
}

/** Give a freshly scaffolded Tauri app the project's name instead of "app". */
async function nameTauriApp(app, name) {
  const file = path.join(app, 'src-tauri', 'tauri.conf.json');
  if (!(await exists(file))) return;
  const conf = await readJson(file);
  conf.productName = name;
  if (conf.app?.windows?.[0]) conf.app.windows[0].title = name;
  await writeJson(file, conf);
}

export default async function init(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      stack: { type: 'string', default: 'html' },
      name: { type: 'string' },
      'no-install': { type: 'boolean', default: false },
      'no-scaffold': { type: 'boolean', default: false },
    },
  });
  const url = positionals[0] ? normalizeUrl(positionals[0]) : null;
  if (!url && !values.name) throw new Error('Give a URL to clone, or --name <name> to start a new project.');
  const stack = await getStack(values.stack);
  const name = slug(values.name ?? siteName(url));
  const base = path.resolve(url ? 'clones' : 'projects', name);
  const app = path.join(base, 'app');
  const research = path.join(base, 'research');

  if ((await exists(app)) && (await readdir(app)).length) {
    throw new Error(`${path.relative(process.cwd(), app)} already has files. Pick another --name or delete it.`);
  }
  const absent = values['no-scaffold'] ? [] : missingTools(stack.scaffold.requires);
  if (absent.length) throw new Error(`This stack needs tools to scaffold:\n${absent.map((t) => `  ${t.bin} — ${t.hint}`).join('\n')}`);

  await ensureDir(research);
  console.log(`Stack: ${stack.name}\n${url ? `Site:  ${url}  →  ` : 'New:   '}${path.relative(process.cwd(), base)}/`);

  if (!values['no-scaffold']) {
    const { type } = stack.scaffold;
    if (type === 'files') {
      await cp(path.join(ROOT, stack.scaffold.from), app, { recursive: true });
    } else if (type === 'git') {
      // official template repository, without its history
      run(['git', 'clone', '--depth', '1', stack.scaffold.repo, 'app'], base);
      await rm(path.join(app, '.git'), { recursive: true, force: true });
    } else if (type === 'command') {
      // relative to cwd=base: some scaffolders (create-vite) treat absolute paths as relative ones
      const cmd = stack.scaffold.cmd.map((c) => c.replaceAll('{dir}', 'app').replaceAll('{name}', name));
      run(cmd, base);
    }
    await nameTauriApp(app, name);
  }
  await ensureDir(app);

  const config = {
    kit: 'clone-kit',
    source: url,
    createdAt: new Date().toISOString(),
    stack: stack.id,
    name: stack.name,
    ui: stack.ui ?? 'web',
    dev: stack.dev,
    web: stack.web ?? null,
    devUrl: stack.devUrl,
    install: stack.install,
    check: stack.check,
    requires: stack.requires ?? [],
    layout: stack.layout,
    notes: stack.notes,
  };
  await writeJson(path.join(app, '.clone-kit.json'), config);

  await writeFile(
    path.join(base, 'PROJECT.md'),
    `# ${name}\n\n- Reference: ${url ?? '(none — new project)'}\n- Stack: ${stack.name} (\`${stack.id}\`)\n- App: \`app/\` · Evidence: \`research/\`\n\n## Views / routes\n\n| Source | Local | Status |\n|---|---|---|\n| ${url ? '\`/\`' : '—'} | ${stack.layout.entry} | todo |\n\n## Decisions & gaps\n\n- (what was reused, what is out of scope, remaining differences)\n`,
  );

  // install last, so a failed install still leaves a usable project
  if (!values['no-scaffold'] && !values['no-install']) for (const c of stack.install) run(c, app);

  const rel = path.relative(process.cwd(), base);
  console.log('\nReady.');
  const missing = missingTools(stack.requires);
  if (missing.length) console.log(`Before running the app, install:\n${missing.map((t) => `  ${t.bin} — ${t.hint}`).join('\n')}`);
  const steps = url
    ? [`clone-kit scan ${url} --out ${rel}/research/home`, `read ${rel}/research/home/brief.md`, `clone-kit sync-assets ${rel}/research/home ${rel}/app`, `clone-kit run dev --app ${rel}/app`]
    : [`clone-kit run dev --app ${rel}/app`, `(optional design reference) clone-kit scan <url> --out ${rel}/research/ref`];
  console.log(steps.map((t, i) => `  ${i + 1}. ${t}`).join('\n'));
}
