import { parseArgs } from 'node:util';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { contextOptions, launch, scrollThrough, scrollToY, settle } from '../lib/browser.mjs';
import * as X from '../lib/extract.mjs';
import { downloadAssets } from '../lib/assets.mjs';
import { buildBrief } from '../lib/brief.mjs';
import { ensureDir, normalizeUrl, pad, pageName, parseViewports, siteName, writeJson } from '../lib/util.mjs';

export const help = `clone-kit scan <url> [options]

Capture everything measurable about one page: screenshots, sections, design tokens,
fonts, assets (verified), content, hover states, scroll effects, responsive layout.
Stack-independent — the output is evidence, not code.

  --out <dir>         Output folder (default: clones/<site>/research/<page>)
  --viewports <list>  Widths, comma separated (default: 1440,768,390). The first is the reference.
  --max-slices <n>    Viewport screenshots per width while scrolling (default: 10)
  --no-hover          Skip hover-state sampling
  --no-assets         Skip downloading assets
  --timeout <ms>      Navigation timeout (default: 45000)
`;

export default async function scan(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      viewports: { type: 'string', default: '1440,768,390' },
      'max-slices': { type: 'string', default: '10' },
      'no-hover': { type: 'boolean', default: false },
      'no-assets': { type: 'boolean', default: false },
      timeout: { type: 'string', default: '45000' },
    },
  });
  const url = normalizeUrl(positionals[0]);
  const viewports = parseViewports(values.viewports);
  const maxSlices = Math.max(1, parseInt(values['max-slices'], 10) || 10);
  const timeout = parseInt(values.timeout, 10) || 45000;
  const out = path.resolve(values.out ?? path.join('clones', siteName(url), 'research', pageName(url)));
  await ensureDir(out);

  console.log(`Scanning ${url}\n  viewports: ${viewports.join(', ')}  →  ${path.relative(process.cwd(), out) || '.'}`);
  const browser = await launch();
  const net = new Map(); // url -> { contentType, resourceType }
  const responsive = {};
  const consoleErrors = [];
  let data;
  let scrollEffects = [];
  let hover = [];
  let motionCount = 0;
  const screenshots = {};

  try {
    for (const [vi, width] of viewports.entries()) {
      const primary = vi === 0;
      const ctx = await browser.newContext(contextOptions(width));
      const page = await ctx.newPage();
      page.on('response', (r) => {
        const u = r.url();
        if (u.startsWith('data:')) return;
        const type = r.request().resourceType();
        if (!net.has(u)) net.set(u, { contentType: r.headers()['content-type'] || '', resourceType: type });
      });
      if (primary) {
        page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text().slice(0, 200)));
        page.on('pageerror', (e) => consoleErrors.push(String(e.message).slice(0, 200)));
      }

      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
      if (primary && resp) {
        await writeFile(path.join(out, 'source.html'), await resp.text().catch(() => ''));
      }
      await settle(page);
      await page.evaluate(X.installHelpers);

      let candidates = 0;
      if (primary) candidates = (await page.evaluate(X.pickMotionCandidates)).length;

      // Scroll like a visitor: triggers lazy media + reveal animations, and samples scroll-linked changes.
      const samples = [];
      await scrollThrough(page, {
        onStep: async (_i, y) => {
          if (primary && candidates) samples.push({ y, s: await page.evaluate(X.sampleMotion) });
        },
      });
      await scrollToY(page, 0);
      await settle(page, 400);

      const extracted = await page.evaluate(X.extractPage, { detail: primary ? 'full' : 'layout' });
      const vh = page.viewportSize().height;
      const dir = path.join(out, 'screenshots', String(width));
      await ensureDir(dir);

      // Viewport screenshots at scroll positions (sticky/pinned content shows up here, not in full-page shots).
      const total = Math.max(1, Math.ceil(extracted.doc.height / vh));
      const n = Math.min(total, maxSlices);
      const maxY = Math.max(0, extracted.doc.height - vh);
      const positions = [...new Set(Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((i * maxY) / (n - 1)))))];
      screenshots[width] = [];
      for (const y of positions) {
        await scrollToY(page, y);
        const file = `scroll-${pad(Math.round(y), 5)}.png`;
        await page.screenshot({ path: path.join(dir, file) });
        screenshots[width].push(`screenshots/${width}/${file}`);
      }
      await scrollToY(page, 0);

      if (primary) {
        data = extracted;
        if (!values['no-hover']) hover = await sampleHover(page);
        await scrollToY(page, 0);
        scrollEffects = diffMotion(await page.evaluate(() => window.__ck.motionPaths || []), samples);
        motionCount = data.motion.animations.length;
        await writeFile(path.join(out, 'rendered.html'), await page.content());
      } else {
        responsive[width] = extracted;
      }

      await page.screenshot({ path: path.join(dir, 'full.png'), fullPage: true });
      screenshots[width].unshift(`screenshots/${width}/full.png`);
      console.log(`  ✓ ${width}px  height ${extracted.doc.height}px  ${screenshots[width].length} screenshots`);
      await ctx.close();
    }

    // ---------------------------------------------------------------- assets
    let manifest = [];
    let fonts = [];
    if (!values['no-assets']) {
      const extra = [
        ...data.meta.icons.map((i) => ({ url: i.href, via: 'icon:' + i.rel })),
        ...(data.meta.og['og:image'] ? [{ url: data.meta.og['og:image'], via: 'og:image' }] : []),
      ];
      const res = await downloadAssets({
        browser,
        pageUrl: url,
        outDir: out,
        net,
        refs: data.assetRefs,
        extra,
        styleTexts: data.styleTexts,
        baseURI: data.baseURI,
      });
      manifest = res.manifest;
      fonts = res.fonts;

      // inline SVGs
      await ensureDir(path.join(out, 'assets', 'svg'));
      for (const [i, s] of data.svgs.entries()) {
        s.file = `assets/svg/inline-${pad(i, 3)}.svg`;
        await writeFile(path.join(out, s.file), s.markup);
      }
    }

    // ---------------------------------------------------------------- write evidence
    const scannedAt = new Date().toISOString();
    const slim = { ...data };
    for (const k of ['styleTexts', 'assetRefs', 'svgs']) delete slim[k];
    await writeJson(path.join(out, 'scan.json'), { url, scannedAt, viewports, screenshots, ...slim, svgs: data.svgs.map(({ markup, ...s }) => s), consoleErrors });
    await writeJson(path.join(out, 'sections.json'), data.sections);
    await writeJson(path.join(out, 'tokens.json'), { page: data.page, tokens: data.tokens, cssVars: data.cssVars });
    await writeJson(path.join(out, 'content.json'), data.content);
    await writeFile(path.join(out, 'content.md'), contentMarkdown(data));
    await writeJson(path.join(out, 'links.json'), data.links);
    await writeJson(path.join(out, 'images.json'), { images: data.images, backgrounds: data.backgrounds, videos: data.videos, canvases: data.canvases, iframes: data.iframes });
    await writeJson(path.join(out, 'motion.json'), { ...data.motion, keyframes: data.keyframes });
    await writeJson(path.join(out, 'scroll-effects.json'), scrollEffects);
    await writeJson(path.join(out, 'hover.json'), hover);
    await writeJson(path.join(out, 'responsive.json'), responsive);
    await writeJson(path.join(out, 'interactive.json'), data.interactiveHints);
    if (!values['no-assets']) {
      await writeJson(path.join(out, 'fonts.json'), fonts);
      await writeJson(path.join(out, 'assets', 'manifest.json'), manifest);
    }
    const brief = buildBrief({ url, scannedAt, viewports, data, responsive, manifest, fonts, scrollEffects, hover, motionCount, consoleErrors });
    await writeFile(path.join(out, 'brief.md'), brief);

    const ok = manifest.filter((m) => m.file).length;
    console.log(`\nDone. ${data.sections.length} sections · ${ok} assets (${manifest.length - ok} failed) · ${data.svgs.length} inline SVG · ${scrollEffects.length} scroll effects`);
    console.log(`Start with: ${path.relative(process.cwd(), path.join(out, 'brief.md'))}`);
  } finally {
    await browser.close();
  }
}

// -------------------------------------------------------------------- helpers

async function sampleHover(page) {
  const selectors = await page.evaluate(X.pickInteractive);
  const results = [];
  for (let i = 0; i < selectors.length; i++) {
    try {
      const handle = (await page.evaluateHandle((n) => window.__ck.interactive[n], i)).asElement();
      await handle.scrollIntoViewIfNeeded({ timeout: 1500 });
      const before = await page.evaluate(X.styleSnapshot, i);
      await handle.hover({ timeout: 1500 });
      await page.waitForTimeout(450);
      const after = await page.evaluate(X.styleSnapshot, i);
      await page.mouse.move(0, 0);
      const changed = {};
      const diffProps = (a, b, label) => {
        for (const k of Object.keys(b)) if (a?.[k] !== b[k]) (changed[label] ??= {})[k] = { from: a?.[k], to: b[k] };
      };
      diffProps(before.self, after.self, 'self');
      for (const k of Object.keys(after.kids)) diffProps(before.kids[k], after.kids[k], 'child ' + k);
      for (const k of Object.keys(after.pseudo)) diffProps(before.pseudo[k], after.pseudo[k], k);
      // border/outline colors that merely follow currentColor are noise
      const own = changed.self;
      if (own) {
        for (const k of ['border-color', 'outline-color']) {
          if (own.color && own[k] && own[k].from === own.color.from && own[k].to === own.color.to) delete own[k];
        }
        if (!Object.keys(own).length) delete changed.self;
      }
      results.push({ selector: selectors[i], transition: after.transition, cursor: after.cursor, changed });
    } catch {
      results.push({ selector: selectors[i], skipped: true, changed: {} });
    }
  }
  return results;
}

/** Which tracked elements changed transform/opacity/position while scrolling. */
function diffMotion(paths, samples) {
  const out = [];
  for (let i = 0; i < paths.length; i++) {
    const series = samples.map((s) => ({ y: s.y, v: s.s[i] })).filter((x) => x.v);
    if (series.length < 2) continue;
    const uniq = (idx) => [...new Set(series.map((x) => x.v[idx]))];
    const transform = uniq(0);
    const opacity = uniq(1);
    const clip = uniq(4);
    const filter = uniq(5);
    // top relative to scroll: a pinned element has constant top; a normal one moves 1:1
    const tops = series.map((x) => x.v[2] + x.y);
    const pinned = new Set(series.map((x) => x.v[2])).size <= 2 && series.length > 3;
    if (transform.length > 1 || opacity.length > 1 || clip.length > 1 || filter.length > 1 || pinned) {
      out.push({
        selector: paths[i],
        pinnedWhileScrolling: pinned,
        transform: transform.length > 1 ? transform.slice(0, 8) : undefined,
        opacity: opacity.length > 1 ? opacity.slice(0, 8) : undefined,
        clipPath: clip.length > 1 ? clip.slice(0, 4) : undefined,
        filter: filter.length > 1 ? filter.slice(0, 4) : undefined,
        scrollYRange: [series[0].y, series.at(-1).y],
        absoluteTopRange: [Math.min(...tops), Math.max(...tops)],
      });
    }
  }
  return out.slice(0, 80);
}

function contentMarkdown(d) {
  const L = [`# Content — ${d.meta.title}`, '', 'Real text in reading order, per section. Use verbatim.', ''];
  for (const s of d.sections) {
    L.push(`## Section ${s.index} — \`${s.selector.split(' > ').pop()}\``, '');
    for (const it of d.content[s.index].items) {
      const t = it.text.replace(/\n/g, ' ');
      if (/^h[1-6]$/.test(it.tag)) L.push(`${'#'.repeat(Math.min(6, +it.tag[1] + 2))} ${t}`);
      else if (it.tag === 'a') L.push(`- [${t}](${it.href})`);
      else if (it.tag === 'button') L.push(`- (button) ${t}`);
      else L.push(it.tag === 'li' ? `- ${t}` : t, '');
    }
    L.push('');
  }
  return L.join('\n');
}
