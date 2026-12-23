import test from 'node:test';
import assert from 'node:assert/strict';
import { dims, normalizeAssetUrl, pageName, parseFontFaces, parseViewports, siteName, slug, sniff } from '../src/lib/util.mjs';

test('siteName / pageName / slug', () => {
  assert.equal(siteName('https://roofix-phi.vercel.app/'), 'roofix-phi');
  assert.equal(siteName('https://www.example.com/x'), 'example');
  assert.equal(siteName('https://paysafe.framer.website/'), 'paysafe');
  assert.equal(pageName('https://a.com/'), 'home');
  assert.equal(pageName('https://a.com/About/Us/'), 'about-us');
  assert.equal(slug('  Héllo World!! '), 'h-llo-world');
});

test('parseViewports sorts desc and dedupes', () => {
  assert.deepEqual(parseViewports('390,1440,390,768'), [1440, 768, 390]);
  assert.throws(() => parseViewports('abc'));
});

test('sniff detects the real type, not the declared one', () => {
  const avif = Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif'), Buffer.alloc(32)]);
  assert.equal(sniff(avif, 'image/png').ext, 'avif');
  const png = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(640, 16);
  png.writeUInt32BE(480, 20);
  assert.equal(sniff(png).type, 'image/png');
  assert.deepEqual(dims(png, 'image/png'), { width: 640, height: 480 });
  assert.equal(sniff(Buffer.from('wOF2....'), '').ext, 'woff2');
  assert.equal(sniff(Buffer.from('<svg viewBox="0 0 24 12"></svg>')).ext, 'svg');
  assert.deepEqual(dims(Buffer.from('<svg viewBox="0 0 24 12"></svg>'), 'image/svg+xml'), { width: 24, height: 12 });
});

test('normalizeAssetUrl unwraps next/image', () => {
  assert.equal(normalizeAssetUrl('https://a.com/_next/image?url=%2Fimg%2Fhero.png&w=1080&q=75'), 'https://a.com/img/hero.png');
  assert.equal(normalizeAssetUrl('https://a.com/x.png#frag'), 'https://a.com/x.png');
});

test('parseFontFaces resolves relative urls and formats', () => {
  const css = `@font-face{font-family:"Inter";font-weight:400 700;font-style:normal;font-display:swap;src:url(/f/inter.woff2) format("woff2"),url(data:font/x;base64,AAA);unicode-range:U+0000-00FF}`;
  const [f] = parseFontFaces(css, 'https://a.com/css/main.css');
  assert.equal(f.family, 'Inter');
  assert.equal(f.weight, '400 700');
  assert.equal(f.sources.length, 1);
  assert.deepEqual(f.sources[0], { url: 'https://a.com/f/inter.woff2', format: 'woff2' });
  assert.equal(f.unicodeRange, 'U+0000-00FF');
});
