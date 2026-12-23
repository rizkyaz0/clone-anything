// Zero-dependency static server + link checker.  node serve.mjs [--check]
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.cwd());
const port = Number(process.env.PORT) || 5173;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.webm': 'video/webm' };

async function resolveFile(urlPath) {
  const p = path.join(root, decodeURIComponent(urlPath.split('?')[0].split('#')[0]));
  if (!p.startsWith(root)) return null;
  try {
    const s = await stat(p);
    return s.isDirectory() ? path.join(p, 'index.html') : p;
  } catch {
    return null;
  }
}

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(f);
    else yield f;
  }
}

if (process.argv.includes('--check')) {
  let bad = 0;
  for await (const f of walk(root)) {
    if (!f.endsWith('.html')) continue;
    const html = await readFile(f, 'utf8');
    for (const m of html.matchAll(/(?:src|href|poster)=["']([^"']+)["']/g)) {
      const ref = m[1];
      if (/^(https?:|mailto:|tel:|data:|#|\/\/)/.test(ref)) continue;
      const target = ref.startsWith('/') ? ref : '/' + path.relative(root, path.resolve(path.dirname(f), ref));
      const file = await resolveFile(target);
      try { if (!file) throw 0; await stat(file); } catch { console.error(`missing: ${ref}  (in ${path.relative(root, f)})`); bad++; }
    }
  }
  console.log(bad ? `${bad} broken reference(s)` : 'all local references resolve');
  process.exit(bad ? 1 : 0);
}

createServer(async (req, res) => {
  const file = await resolveFile(req.url || '/');
  try {
    if (!file) throw new Error('nf');
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('404');
  }
}).listen(port, () => console.log(`http://localhost:${port}`));
