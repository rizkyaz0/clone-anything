/** Compact, agent-readable summary of a scan. The JSON files hold the full evidence. */
export function buildBrief({ url, scannedAt, viewports, data, responsive, manifest, fonts, scrollEffects, hover, motionCount, consoleErrors }) {
  const L = [];
  const d = data;
  L.push(`# Page brief — ${d.meta.title || url}`, '');
  L.push(`- Source: ${url}`, `- Scanned: ${scannedAt}`, `- Viewports: ${viewports.join(', ')} px`, `- Document height @${viewports[0]}: ${d.doc.height}px`);
  L.push(`- Detected: ${d.tech.length ? d.tech.join(', ') : 'nothing recognisable (likely hand-written or compiled)'}`);
  L.push(`- Lang: ${d.meta.lang ?? '?'} · theme-color: ${d.meta.themeColor ?? '—'} · page bg: ${d.page.bodyBackground} · text: ${d.page.bodyColor}`);
  L.push(`- Body font: ${d.page.bodyFont} ${d.page.bodyFontSize}/${d.page.bodyLineHeight} · scroll-behavior: ${d.page.scrollBehavior}`, '');

  L.push('## Sections (top to bottom)', '');
  L.push('| # | tag | y | h | headings / first text | notes |', '|---|-----|---|---|----------------------|-------|');
  for (const s of d.sections) {
    const c = d.content[s.index]?.items?.[0]?.text ?? '';
    const heads = s.headings.map((h) => h.text).join(' · ') || c;
    const heights = viewports.slice(1).map((v) => responsive[v]?.sections?.[s.index]?.rect?.h).filter((x) => x != null);
    const notes = [
      s.layout.position !== 'static' ? s.layout.position : null,
      s.layout.display === 'grid' ? 'grid' : s.layout.display === 'flex' ? `flex ${s.layout['flex-direction']}` : null,
      s.counts.video ? `${s.counts.video} video` : null,
      s.counts.canvas ? 'canvas' : null,
      s.counts.img ? `${s.counts.img} img` : null,
      s.counts.form ? 'form' : null,
      heights.length ? `h@other: ${heights.join('/')}` : null,
    ].filter(Boolean).join(', ');
    L.push(`| ${s.index} | ${s.tag}${s.id ? '#' + s.id : ''} | ${s.rect.y} | ${s.rect.h} | ${heads.replace(/\|/g, '/').slice(0, 90)} | ${notes} |`);
  }

  const t = d.tokens;
  L.push('', '## Design tokens (measured, most frequent first)', '');
  L.push(`- Text colors: ${t.textColors.slice(0, 6).map((x) => `${x.value} ×${x.count}`).join(' · ')}`);
  L.push(`- Backgrounds: ${t.backgrounds.slice(0, 6).map((x) => `${x.value} ×${x.count}`).join(' · ')}`);
  L.push(`- Radii: ${t.radii.slice(0, 5).map((x) => x.value).join(' · ') || 'none'}`);
  L.push(`- Shadows: ${t.shadows.slice(0, 3).map((x) => x.value.slice(0, 70)).join(' · ') || 'none'}`);
  L.push(`- Font families: ${t.fontFamilies.map((x) => x.value).join(' · ')}`);
  L.push(`- Font sizes: ${t.fontSizes.map((x) => x.value).join(' · ')}`, '');
  L.push('Typography by element (top style each):', '');
  for (const [tag, list] of Object.entries(t.typography)) {
    const x = list[0];
    if (x) L.push(`- \`${tag}\`: ${x.fontFamily} ${x.fontSize}/${x.lineHeight} w${x.fontWeight} ls ${x.letterSpacing} ${x.color}${x.textTransform !== 'none' ? ' ' + x.textTransform : ''}`);
  }
  const vars = Object.entries(d.cssVars);
  if (vars.length) {
    L.push('', `CSS variables on :root (${vars.length}; first 25):`, '');
    for (const [k, v] of vars.slice(0, 25)) L.push(`- \`${k}\`: ${v.slice(0, 80)}`);
  }

  L.push('', '## Fonts', '');
  const used = fonts.filter((f) => f.loaded);
  if (!used.length) L.push('- No @font-face file was loaded (system fonts, or CORS hid the stylesheet — check `fonts.json`).');
  for (const f of used) L.push(`- ${f.family} ${f.weight} ${f.style}${f.unicodeRange ? ' (subset)' : ''} → ${f.sources.filter((s) => s.file).map((s) => s.file).join(', ') || 'not saved'}`);

  const ok = manifest.filter((m) => m.file);
  const bad = manifest.filter((m) => m.error);
  const byKind = ok.reduce((a, m) => ((a[m.kind] = (a[m.kind] || 0) + 1), a), {});
  L.push('', '## Assets', '');
  L.push(`- Saved ${ok.length} (${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(', ')}); ${d.svgs.length} inline SVG(s) in \`assets/svg/\`; ${bad.length} failed.`);
  const mism = ok.filter((m) => m.extMismatch);
  if (mism.length) L.push(`- ⚠ ${mism.length} file(s) are not the type their URL claims (see \`extMismatch\` in manifest.json); the saved extension is the real one.`);
  if (d.videos.length) L.push(`- ${d.videos.length} <video> element(s): ${d.videos.map((v) => (v.autoplay ? 'autoplay' : 'manual') + (v.loop ? '+loop' : '')).join(', ')}`);
  if (d.canvases.length) L.push(`- ⚠ ${d.canvases.length} <canvas> (WebGL/2D drawing is NOT captured as an asset — inspect it by hand).`);
  if (d.iframes.length) L.push(`- ${d.iframes.length} <iframe>: ${d.iframes.map((f) => f.src).join(', ')}`);

  L.push('', '## Motion & state hints (verify with real input)', '');
  L.push(`- Fixed/sticky elements: ${d.motion.fixedSticky.length ? d.motion.fixedSticky.map((f) => `${f.selector.split(' > ').pop()} (${f.position})`).join(', ') : 'none'}`);
  L.push(`- Scroll-linked changes seen while wheel-scrolling: ${scrollEffects.length}${scrollEffects.length ? ' — see scroll-effects.json' : ''}`);
  if (d.motion.scrollTimeline.length) L.push(`- CSS scroll-driven animations (animation-timeline): ${d.motion.scrollTimeline.length}`);
  L.push(`- Running CSS/Web animations: ${motionCount}; @keyframes captured: ${d.keyframes.length}`);
  L.push(`- Common transitions: ${d.motion.transitions.slice(0, 4).map((x) => x.value).join(' ; ') || 'none'}`);
  L.push(`- Hover-state diffs captured: ${hover.filter((h) => Object.keys(h.changed).length).length} of ${hover.length} sampled controls`);
  if (d.motion.carousels.length) L.push(`- Carousel/marquee-like elements: ${d.motion.carousels.length}`);
  L.push(`- Widgets to exercise by hand (menus, tabs, accordions, forms): ${d.interactiveHints.length}`);
  if (consoleErrors.length) L.push(`- Source page console errors: ${consoleErrors.length} (ignore unless relevant)`);

  const internal = [...new Set(d.links.filter((l) => l.internal).map((l) => new URL(l.href).pathname))].slice(0, 25);
  L.push('', '## Route candidates (internal links)', '');
  L.push(internal.length ? internal.map((p) => `- \`${p}\``).join('\n') : '- none found');

  L.push('', '## Not captured — the agent must check these with a real browser', '');
  L.push('- Click/tap states: menus, modals, tabs, accordions, form validation, carousels.', '- Scroll-pinned or time-driven scenes (compare screenshots at several scroll positions).', '- Behaviour behind login, cookies, or geolocation.', '');
  return L.join('\n');
}
