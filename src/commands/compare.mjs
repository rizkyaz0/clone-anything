import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import pixelmatch from 'pixelmatch';
import pngjs from 'pngjs';
import { contextOptions, launch, scrollThrough, scrollToY, settle } from '../lib/browser.mjs';
import { ensureDir, normalizeUrl, pad, parseViewports, readConfig, writeJson } from '../lib/util.mjs';

const { PNG } = pngjs;

export const help = `clone-kit compare <sourceUrl> [localUrl] [options]

Open the source and your clone at the SAME viewport, scroll positions and settle time,
then write screenshots, pixel diffs and an HTML report you (or an agent) can read.
The percentage is a locator for where to look, not a quality score.

  --app <dir>         App folder with .clone-kit.json (supplies localUrl = devUrl + source path, and output dir)
  --out <dir>         Output folder (default: <app>/../research/compare, else ./compare-out)
  --viewports <list>  Widths (default: 1440,390)
  --max-slices <n>    Scroll-position screenshots per width (default: 6)
  --band <px>         Height of diff bands used to rank problem areas (default: 800)
`;

export default async function compare(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      app: { type: 'string' },
      out: { type: 'string' },
      viewports: { type: 'string', default: '1440,390' },
      'max-slices': { type: 'string', default: '6' },
      band: { type: 'string', default: '800' },
    },
  });
  const sourceUrl = normalizeUrl(positionals[0]);
  let localUrl = positionals[1];
  let outDir = values.out;
  if (values.app) {
    const cfg = await readConfig(values.app);
    if (!localUrl && !cfg.devUrl) throw new Error(`Stack ${cfg.stack} has no URL (native UI): compare the app window with research/*/screenshots by eye.`);
    if (!localUrl) localUrl = new URL(new URL(sourceUrl).pathname + new URL(sourceUrl).search, cfg.devUrl).href;
    outDir ??= path.join(cfg._dir, '..', 'research', 'compare');
  }
  if (!localUrl) throw new Error('Give a local URL, or --app <dir> so it can be derived from the stack config.');
  localUrl = normalizeUrl(localUrl);
  outDir = path.resolve(outDir ?? 'compare-out');
  const viewports = parseViewports(values.viewports);
  const maxSlices = parseInt(values['max-slices'], 10) || 6;
  const band = parseInt(values.band, 10) || 800;
  await ensureDir(outDir);

  console.log(`Source: ${sourceUrl}\nLocal:  ${localUrl}\nOutput: ${path.relative(process.cwd(), outDir)}\n`);
  const browser = await launch();
  const report = { sourceUrl, localUrl, at: new Date().toISOString(), viewports: [] };
  try {
    for (const width of viewports) {
      const dir = path.join(outDir, String(width));
      await ensureDir(dir);
      const src = await shoot(browser, sourceUrl, width, 'source', dir, null, maxSlices);
      const loc = await shoot(browser, localUrl, width, 'local', dir, src.positions, maxSlices);

      const full = diff(path.join(dir, 'source-full.png'), path.join(dir, 'local-full.png'), path.join(dir, 'diff-full.png'), band);
      const slices = [];
      for (const y of src.positions) {
        const k = `y${pad(y, 5)}`;
        const d = diff(path.join(dir, `source-${k}.png`), path.join(dir, `local-${k}.png`), path.join(dir, `diff-${k}.png`), 0);
        slices.push({ y, mismatchPct: d.mismatchPct, files: ['source', 'local', 'diff'].map((p) => `${width}/${p}-${k}.png`) });
      }
      const entry = {
        width,
        sourceHeight: src.height,
        localHeight: loc.height,
        heightDeltaPx: loc.height - src.height,
        fullMismatchPct: full.mismatchPct,
        worstBands: [...full.bands].sort((a, b) => b.pct - a.pct).slice(0, 6),
        bands: full.bands,
        slices,
        full: ['source', 'local', 'diff'].map((p) => `${width}/${p}-full.png`),
        sourceHorizontalOverflow: src.overflowX,
        localHorizontalOverflow: loc.overflowX,
        localConsoleErrors: loc.errors,
        localFailedRequests: loc.failed,
      };
      report.viewports.push(entry);

      console.log(`── ${width}px`);
      console.log(`   height   source ${src.height}  local ${loc.height}  (${entry.heightDeltaPx >= 0 ? '+' : ''}${entry.heightDeltaPx})`);
      console.log(`   mismatch ${full.mismatchPct.toFixed(1)}% of pixels in the full page`);
      console.log(`   worst    ${entry.worstBands.filter((b) => b.pct > 0.5).map((b) => `y${b.y}-${b.y + b.h} ${b.pct.toFixed(0)}%`).join(' · ') || 'none above 0.5%'}`);
      if (loc.overflowX) console.log('   ⚠ local page scrolls horizontally');
      if (loc.errors.length) console.log(`   ⚠ ${loc.errors.length} console error(s) on local: ${loc.errors[0]}`);
      if (loc.failed.length) console.log(`   ⚠ ${loc.failed.length} failed request(s) on local: ${loc.failed[0]}`);
    }
  } finally {
    await browser.close();
  }
  await writeJson(path.join(outDir, 'report.json'), report);
  await writeFile(path.join(outDir, 'report.html'), html(report));
  console.log(`\nOpen ${path.relative(process.cwd(), path.join(outDir, 'report.html'))} for side-by-side + diff images.`);
}

async function shoot(browser, url, width, label, dir, positions, maxSlices) {
  const ctx = await browser.newContext(contextOptions(width));
  const page = await ctx.newPage();
  const errors = [];
  const failed = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  page.on('response', (r) => r.status() >= 400 && failed.push(`${r.status()} ${r.url()}`.slice(0, 200)));
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await settle(page);
  await scrollThrough(page);
  await scrollToY(page, 0);
  await settle(page, 500);
  const m = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  const vh = page.viewportSize().height;
  if (!positions) {
    const total = Math.max(1, Math.ceil(m.height / vh));
    const n = Math.min(total, maxSlices);
    const maxY = Math.max(0, m.height - vh);
    positions = [...new Set(Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((i * maxY) / (n - 1)))))];
  }
  for (const y of positions) {
    await scrollToY(page, y);
    await page.screenshot({ path: path.join(dir, `${label}-y${pad(y, 5)}.png`) });
  }
  await scrollToY(page, 0);
  await page.screenshot({ path: path.join(dir, `${label}-full.png`), fullPage: true });
  await ctx.close();
  return { height: m.height, positions, overflowX: m.sw > m.iw + 1, errors, failed };
}

function toCanvas(png, w, h) {
  const out = new PNG({ width: w, height: h });
  out.data.fill(255);
  PNG.bitblt(png, out, 0, 0, Math.min(png.width, w), Math.min(png.height, h), 0, 0);
  return out;
}

/** Pixel diff of two PNGs (padded to the same size). band>0 also reports per-band mismatch. */
function diff(aFile, bFile, outFile, band) {
  const MAX_H = 16000;
  const a = PNG.sync.read(readFileSync(aFile));
  const b = PNG.sync.read(readFileSync(bFile));
  const w = Math.max(a.width, b.width);
  const h = Math.min(MAX_H, Math.max(a.height, b.height));
  const A = toCanvas(a, w, h);
  const B = toCanvas(b, w, h);
  const D = new PNG({ width: w, height: h });
  const opts = { threshold: 0.1, includeAA: false };
  let bad = 0;
  const bands = [];
  if (band > 0) {
    for (let y = 0; y < h; y += band) {
      const bh = Math.min(band, h - y);
      const s = y * w * 4;
      const e = (y + bh) * w * 4;
      const n = pixelmatch(A.data.subarray(s, e), B.data.subarray(s, e), D.data.subarray(s, e), w, bh, opts);
      bad += n;
      bands.push({ y, h: bh, pct: (n / (w * bh)) * 100 });
    }
  } else {
    bad = pixelmatch(A.data, B.data, D.data, w, h, opts);
  }
  writeFileSync(outFile, PNG.sync.write(D));
  return { mismatchPct: (bad / (w * h)) * 100, bands };
}

function html(r) {
  const img = (f, cls = '') => `<a href="${f}" target="_blank"><img class="${cls}" loading="lazy" src="${f}"></a>`;
  const rows = r.viewports
    .map(
      (v) => `
<h2>${v.width}px — mismatch ${v.fullMismatchPct.toFixed(1)}% · height ${v.sourceHeight} → ${v.localHeight} (${v.heightDeltaPx >= 0 ? '+' : ''}${v.heightDeltaPx})</h2>
<p>Worst bands: ${v.worstBands.filter((b) => b.pct > 0.5).map((b) => `y${b.y}–${b.y + b.h} (${b.pct.toFixed(0)}%)`).join(', ') || 'none above 0.5%'}
${v.localHorizontalOverflow ? ' · <b>local scrolls horizontally</b>' : ''}${v.localConsoleErrors.length ? ` · <b>${v.localConsoleErrors.length} console error(s)</b>` : ''}${v.localFailedRequests.length ? ` · <b>${v.localFailedRequests.length} failed request(s)</b>` : ''}</p>
<div class="g3"><div><h3>source</h3>${img(v.full[0])}</div><div><h3>local</h3>${img(v.full[1])}</div><div><h3>diff</h3>${img(v.full[2])}</div></div>
<h3>Scroll positions</h3>
${v.slices.map((s) => `<h4>y=${s.y} — ${s.mismatchPct.toFixed(1)}%</h4><div class="g3">${s.files.map((f) => `<div>${img(f)}</div>`).join('')}</div>`).join('')}`,
    )
    .join('\n');
  return `<!doctype html><meta charset="utf-8"><title>clone-kit compare</title>
<style>body{font:14px system-ui;margin:24px;background:#111;color:#eee}a{color:#8cf}.g3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:start}img{width:100%;border:1px solid #333;background:#fff}h2{margin-top:48px}</style>
<h1>clone-kit compare</h1><p>source: ${r.sourceUrl}<br>local: ${r.localUrl}<br>${r.at}</p>${rows}`;
}
