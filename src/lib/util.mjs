import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const hash = (s, n = 6) => createHash('sha1').update(String(s)).digest('hex').slice(0, n);
export const pad = (n, w = 2) => String(n).padStart(w, '0');
export const slug = (s) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';

export function normalizeUrl(input) {
  if (!input) throw new Error('A URL is required.');
  return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`).href;
}

/** roofix-phi.vercel.app -> roofix-phi ; www.example.com -> example */
export function siteName(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  return slug(host.replace(/\.(vercel|netlify|pages|github)\.(app|io|dev)$|\.framer\.(website|app|ai|media)$|\.webflow\.io$|\.wixsite\.com$/, '').replace(/\.[a-z]{2,}$/, ''));
}

export function pageName(url) {
  const p = new URL(url).pathname.replace(/\/+$/, '');
  return p ? slug(p) : 'home';
}

export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
  return dir;
}
export async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}
export async function writeJson(file, data) {
  await ensureDir(path.dirname(file));
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
}
export async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export function parseViewports(input) {
  const list = [...new Set(String(input).split(',').map((x) => parseInt(x, 10)).filter((n) => n >= 200 && n <= 4000))];
  if (!list.length) throw new Error(`Invalid --viewports "${input}". Use widths like 1440,768,390.`);
  return list.sort((a, b) => b - a);
}

/** Next.js image proxy URLs -> the original asset URL. */
export function normalizeAssetUrl(u) {
  try {
    const url = new URL(u);
    if (url.pathname === '/_next/image' && url.searchParams.get('url')) {
      return new URL(url.searchParams.get('url'), url).href;
    }
    url.hash = '';
    return url.href;
  } catch {
    return u;
  }
}

// ---------------------------------------------------------------- binary sniffing

const ascii = (b, s, e) => b.toString('latin1', s, e);

/** Detect the REAL type from magic bytes (a ".png" URL can return AVIF). */
export function sniff(buf, declared = '') {
  if (buf.length >= 8 && buf[0] === 0x89 && ascii(buf, 1, 4) === 'PNG') return { type: 'image/png', ext: 'png' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8) return { type: 'image/jpeg', ext: 'jpg' };
  if (ascii(buf, 0, 4) === 'GIF8') return { type: 'image/gif', ext: 'gif' };
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (ascii(buf, 4, 8) === 'ftyp') {
    const brand = ascii(buf, 8, 12);
    if (brand === 'avif' || brand === 'avis') return { type: 'image/avif', ext: 'avif' };
    if (brand === 'heic' || brand === 'heix') return { type: 'image/heic', ext: 'heic' };
    return { type: 'video/mp4', ext: 'mp4' };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { type: 'video/webm', ext: 'webm' };
  if (ascii(buf, 0, 4) === 'wOF2') return { type: 'font/woff2', ext: 'woff2' };
  if (ascii(buf, 0, 4) === 'wOFF') return { type: 'font/woff', ext: 'woff' };
  if (ascii(buf, 0, 4) === 'OTTO') return { type: 'font/otf', ext: 'otf' };
  if ((buf[0] === 0 && buf[1] === 1 && buf[2] === 0 && buf[3] === 0) || ascii(buf, 0, 4) === 'true') return { type: 'font/ttf', ext: 'ttf' };
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return { type: 'image/x-icon', ext: 'ico' };
  const head = ascii(buf, 0, Math.min(buf.length, 512)).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return { type: 'image/svg+xml', ext: 'svg' };
  const d = declared.split(';')[0].trim().toLowerCase();
  const byDeclared = {
    'text/css': 'css', 'image/svg+xml': 'svg', 'application/json': 'json', 'text/html': 'html',
    'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'video/ogg': 'ogv',
    'application/x-font-woff': 'woff', 'application/font-woff': 'woff', 'application/vnd.ms-fontobject': 'eot',
  };
  if (byDeclared[d]) return { type: d, ext: byDeclared[d] };
  return { type: d || 'application/octet-stream', ext: 'bin' };
}

/** Intrinsic pixel size of common image formats, or null. */
export function dims(buf, type) {
  try {
    if (type === 'image/png') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    if (type === 'image/gif') return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
    if (type === 'image/jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
          return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
        }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      return null;
    }
    if (type === 'image/webp') {
      const chunk = ascii(buf, 12, 16);
      if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const b = buf.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      if (chunk === 'VP8X') {
        return { width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)) };
      }
      return null;
    }
    if (type === 'image/avif') {
      const idx = buf.subarray(0, Math.min(buf.length, 4096)).indexOf('ispe');
      if (idx > 0) return { width: buf.readUInt32BE(idx + 8), height: buf.readUInt32BE(idx + 12) };
      return null;
    }
    if (type === 'image/svg+xml') {
      const s = buf.toString('utf8', 0, Math.min(buf.length, 4096));
      const vb = s.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (vb) return { width: parseFloat(vb[1]), height: parseFloat(vb[2]) };
      const w = s.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/i);
      const h = s.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)/i);
      if (w && h) return { width: parseFloat(w[1]), height: parseFloat(h[1]) };
    }
  } catch {
    /* truncated file */
  }
  return null;
}

// ---------------------------------------------------------------- CSS helpers

/** Parse @font-face blocks out of CSS text. Source URLs are resolved against `base`. */
export function parseFontFaces(css, base) {
  const faces = [];
  for (const block of css.matchAll(/@font-face\s*{([^}]*)}/gi)) {
    const props = {};
    for (const m of block[1].matchAll(/([\w-]+)\s*:\s*([^;]+);?/g)) props[m[1].toLowerCase()] = m[2].trim();
    if (!props['font-family']) continue;
    const sources = [];
    for (const s of (props.src || '').matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)(?:\s*format\(\s*(['"]?)(.*?)\3\s*\))?/gi)) {
      if (s[2].startsWith('data:')) continue;
      try {
        sources.push({ url: new URL(s[2], base).href, format: s[4] || null });
      } catch {
        /* ignore malformed url */
      }
    }
    faces.push({
      family: props['font-family'].replace(/^['"]|['"]$/g, ''),
      weight: props['font-weight'] || '400',
      style: props['font-style'] || 'normal',
      display: props['font-display'] || null,
      unicodeRange: props['unicode-range'] || null,
      sources,
    });
  }
  return faces;
}

/** Tools from a stack's `requires` list that are not on PATH. */
export function missingTools(requires = []) {
  return requires.filter(({ bin }) => spawnSync(bin, ['--version'], { stdio: 'ignore' }).error?.code === 'ENOENT');
}

export async function readConfig(dir) {
  const file = path.join(path.resolve(dir), '.clone-kit.json');
  if (!(await exists(file))) throw new Error(`No .clone-kit.json in ${path.resolve(dir)}. Run "clone-kit init" first, or pass --app <dir>.`);
  return { ...(await readJson(file)), _file: file, _dir: path.resolve(dir) };
}
