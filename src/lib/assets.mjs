import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dims, ensureDir, hash, normalizeAssetUrl, parseFontFaces, slug, sniff } from './util.mjs';

const MAX_BYTES = 80 * 1024 * 1024;

function kindOf(type) {
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('font/') || type.includes('font')) return 'font';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'text/css') return 'css';
  return 'other';
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/**
 * Download every asset the page actually used and verify it.
 *  - net:   Map(url -> { contentType, resourceType }) captured from page responses
 *  - refs:  [{ url, via, selector, section }] collected from the rendered DOM
 *  - extra: [{ url, via }] icons / og:image
 * Writes files into <outDir>/assets/<kind>/ and returns { manifest, fonts }.
 */
export async function downloadAssets({ browser, pageUrl, outDir, net, refs, extra = [], styleTexts = [], baseURI }) {
  const origin = new URL(pageUrl).origin;
  const wanted = new Map(); // normalized url -> entry

  const want = (rawUrl, via, meta = {}) => {
    if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return;
    const url = normalizeAssetUrl(rawUrl);
    if (!/^https?:/.test(url)) return;
    const e = wanted.get(url) ?? { url, sourceUrls: new Set(), via: new Set(), usedBy: [], declaredType: '' };
    e.sourceUrls.add(rawUrl);
    e.via.add(via);
    if (meta.selector && e.usedBy.length < 8) e.usedBy.push({ selector: meta.selector, section: meta.section ?? null });
    if (meta.contentType) e.declaredType = meta.contentType;
    wanted.set(url, e);
  };

  for (const [url, info] of net) {
    if (['image', 'font', 'media', 'stylesheet'].includes(info.resourceType)) want(url, 'network:' + info.resourceType, { contentType: info.contentType });
  }
  for (const r of refs) want(r.url, r.via, r);
  for (const x of extra) want(x.url, x.via);

  const ctx = await browser.newContext({ extraHTTPHeaders: { Referer: origin + '/' } });
  const entries = [...wanted.values()];
  const manifest = [];
  const cssTexts = [];

  await pool(entries, 6, async (e) => {
    try {
      const res = await ctx.request.get(e.url, { timeout: 30000, maxRedirects: 5 });
      if (!res.ok()) {
        manifest.push({ url: e.url, error: `HTTP ${res.status()}`, via: [...e.via] });
        return;
      }
      const buf = await res.body();
      if (buf.length > MAX_BYTES) {
        manifest.push({ url: e.url, error: `skipped: ${(buf.length / 1048576).toFixed(0)} MB`, via: [...e.via] });
        return;
      }
      const declared = res.headers()['content-type'] || e.declaredType || '';
      const s = sniff(buf, declared);
      const kind = kindOf(s.type);
      const u = new URL(e.url);
      const base = slug(path.basename(u.pathname).replace(/\.[a-z0-9]+$/i, '')) || 'asset';
      const file = `${kind}/${base.slice(0, 48)}-${hash(e.url)}.${s.ext}`;
      await ensureDir(path.join(outDir, 'assets', kind));
      await writeFile(path.join(outDir, 'assets', file), buf);
      const urlExt = (path.extname(u.pathname).slice(1) || '').toLowerCase();
      const entry = {
        url: e.url,
        file: `assets/${file}`,
        kind,
        type: s.type,
        bytes: buf.length,
        ...(dims(buf, s.type) ?? {}),
        via: [...e.via],
        usedBy: e.usedBy,
        // a ".png" URL that is really AVIF/WebP, etc.
        ...(urlExt && urlExt !== s.ext && !(urlExt === 'jpeg' && s.ext === 'jpg') && kind !== 'css' && urlExt.length <= 5 ? { extMismatch: `${urlExt} -> ${s.ext}` } : {}),
      };
      if (e.sourceUrls.size > 1 || [...e.sourceUrls][0] !== e.url) entry.originalUrls = [...e.sourceUrls].slice(0, 4);
      manifest.push(entry);
      if (kind === 'css') cssTexts.push({ base: e.url, text: buf.toString('utf8') });
    } catch (err) {
      manifest.push({ url: e.url, error: String(err.message || err).split('\n')[0], via: [...e.via] });
    }
  });
  await ctx.close();

  // inline <style> blocks are CSS too
  for (const [i, text] of styleTexts.entries()) {
    await ensureDir(path.join(outDir, 'assets', 'css'));
    await writeFile(path.join(outDir, 'assets', 'css', `inline-${i}.css`), text);
    cssTexts.push({ base: baseURI || pageUrl, text });
  }

  // fonts: every @font-face found in any stylesheet, flagged when the page really loaded the file
  const byUrl = new Map(manifest.filter((m) => m.file).map((m) => [m.url, m]));
  const loadedUrls = new Set([...net.entries()].filter(([, i]) => i.resourceType === 'font').map(([u]) => normalizeAssetUrl(u)));
  const fonts = [];
  for (const { base, text } of cssTexts) {
    for (const face of parseFontFaces(text, base)) {
      const sources = face.sources.map((s) => {
        const nu = normalizeAssetUrl(s.url);
        return { ...s, file: byUrl.get(nu)?.file ?? null, loaded: loadedUrls.has(nu) };
      });
      fonts.push({ ...face, sources, loaded: sources.some((s) => s.loaded) });
    }
  }

  manifest.sort((a, b) => (a.file ?? 'zzz').localeCompare(b.file ?? 'zzz'));
  return { manifest, fonts };
}
