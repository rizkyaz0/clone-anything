/**
 * Functions in this file run INSIDE the page: Playwright serializes them with
 * Function.prototype.toString(), so every function must be fully self-contained
 * (no imports, no closure over module scope). They share state through window.__ck.
 */

export function installHelpers() {
  const esc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/[^\w-]/g, '\\$&'));
  const cssPath = (el) => {
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement && parts.length < 5) {
      let part = cur.tagName.toLowerCase();
      if (cur.id && !/^\d|[:.\s]/.test(cur.id)) {
        parts.unshift(part + '#' + esc(cur.id));
        break;
      }
      const cls = [...cur.classList].filter((c) => c.length < 40 && !/^\d/.test(c)).slice(0, 2);
      if (cls.length) part += '.' + cls.map(esc).join('.');
      const parent = cur.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === cur.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
      }
      parts.unshift(part);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  };
  const text = (el) => (el.innerText || '').replace(/\s+/g, ' ').trim();
  window.__ck = { cssPath, rect, visible, text };
}

// ------------------------------------------------------------------ motion sampling

export function pickMotionCandidates() {
  const { cssPath } = window.__ck;
  const skip = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'PATH', 'BR']);
  const picked = [];
  const all = document.body.querySelectorAll('*');
  const n = Math.min(all.length, 8000);
  for (let i = 0; i < n && picked.length < 160; i++) {
    const el = all[i];
    if (skip.has(el.tagName.toUpperCase())) continue;
    const cs = getComputedStyle(el);
    const inline = el.getAttribute('style') || '';
    const hit =
      cs.position === 'fixed' ||
      cs.position === 'sticky' ||
      /transform|opacity/.test(cs.willChange) ||
      // initial hidden/offset state of reveal-on-scroll elements (class-driven, not inline)
      (cs.display !== 'none' && (cs.opacity !== '1' || cs.transform !== 'none') && /opacity|transform|all/.test(cs.transitionProperty) && cs.transitionDuration !== '0s') ||
      /transform|opacity|clip-path|filter/.test(inline) ||
      el.hasAttribute('data-aos') ||
      [...el.attributes].some((a) => /^data-(framer-appear|scroll|animate|reveal|gsap)/.test(a.name));
    if (hit) picked.push(el);
  }
  window.__ck.motion = picked;
  window.__ck.motionPaths = picked.map(cssPath);
  return window.__ck.motionPaths;
}

export function sampleMotion() {
  return (window.__ck.motion || []).map((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return [cs.transform, cs.opacity, Math.round(r.top), Math.round(r.height), cs.clipPath, cs.filter];
  });
}

// ------------------------------------------------------------------ hover states

export function pickInteractive() {
  const { cssPath, visible } = window.__ck;
  const seen = new Set();
  const list = [];
  for (const el of document.querySelectorAll('a[href],button,[role=button],summary,[role=tab],input[type=submit]')) {
    if (!visible(el)) continue;
    const sig = el.tagName + '|' + [...el.classList].slice(0, 4).join('.');
    if (seen.has(sig)) continue;
    seen.add(sig);
    list.push(el);
    if (list.length >= 30) break;
  }
  window.__ck.interactive = list;
  return list.map((el) => cssPath(el));
}

export function styleSnapshot(i) {
  const el = window.__ck.interactive[i];
  const pick = (cs, props) => Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
  const SELF = ['color', 'background-color', 'border-color', 'box-shadow', 'transform', 'opacity', 'text-decoration-line', 'filter', 'outline-color', 'letter-spacing', 'background-image', 'scale'];
  const KID = ['color', 'background-color', 'transform', 'opacity', 'box-shadow', 'width', 'height'];
  const cs = getComputedStyle(el);
  const o = { self: pick(cs, SELF), kids: {}, pseudo: {} };
  o.transition = cs.transitionProperty + ' | ' + cs.transitionDuration + ' | ' + cs.transitionTimingFunction;
  o.cursor = cs.cursor;
  [...el.querySelectorAll('*')].slice(0, 8).forEach((k, n) => {
    o.kids[n + ':' + k.tagName.toLowerCase() + (k.className && typeof k.className === 'string' ? '.' + k.className.split(' ')[0] : '')] = pick(getComputedStyle(k), KID);
  });
  for (const ps of ['::before', '::after']) {
    const pcs = getComputedStyle(el, ps);
    if (pcs.content && pcs.content !== 'none' && pcs.content !== 'normal') o.pseudo[ps] = pick(pcs, KID);
  }
  return o;
}

// ------------------------------------------------------------------ full page extraction

export function extractPage({ detail }) {
  const { cssPath, rect, visible, text } = window.__ck;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'META']);
  const doc = {
    width: document.documentElement.scrollWidth,
    height: document.documentElement.scrollHeight,
    viewport: { w: innerWidth, h: innerHeight },
  };
  // children, flattening `display: contents` wrappers (they have no box of their own)
  const kids = (el) =>
    [...el.children].flatMap((k) => {
      if (SKIP.has(k.tagName)) return [];
      const d = getComputedStyle(k).display;
      if (d === 'none') return [];
      return d === 'contents' ? kids(k) : [k];
    });

  // ---- sections: descend through single-child wrappers, then expand <main>/tall wrappers once
  let root = document.body;
  for (let i = 0; i < 6; i++) {
    const k = kids(root);
    if (k.length === 1) root = k[0];
    else break;
  }
  // Expand tall wrappers once. Builders such as Framer nest every section inside one or two single-child
  // wrappers, so first descend through single-child chains that cover most of the page.
  const SEMANTIC = ['HEADER', 'FOOTER', 'NAV', 'SECTION', 'ASIDE'];
  const tallWrapper = (el) => !SEMANTIC.includes(el.tagName) && el.tagName !== 'MAIN' && el.getBoundingClientRect().height > doc.height * 0.6;
  let expanded = kids(root);
  for (let pass = 0; pass < 4; pass++) {
    const next = [];
    let changed = false;
    for (const k of expanded) {
      let cur = k;
      for (let d = 0; d < 6 && tallWrapper(cur) && kids(cur).length === 1; d++) cur = kids(cur)[0];
      if (cur.tagName === 'MAIN' || (tallWrapper(cur) && kids(cur).length >= 2)) {
        next.push(...kids(cur));
        changed = true;
      } else next.push(k);
    }
    expanded = next;
    if (!changed) break;
  }
  const sectionEls = expanded.filter((el) => el.getBoundingClientRect().height >= 8).slice(0, 60);
  window.__ck.sections = sectionEls;

  const pick = (cs, props) => Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]));
  const LAYOUT = ['display', 'position', 'flex-direction', 'justify-content', 'align-items', 'flex-wrap', 'grid-template-columns', 'gap', 'padding', 'margin', 'max-width', 'width', 'min-height', 'text-align', 'overflow', 'z-index'];
  const VISUAL = ['background-color', 'background-image', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'border-top', 'border-radius', 'box-shadow'];

  const sections = sectionEls.map((el, index) => {
    const cs = getComputedStyle(el);
    const s = {
      index,
      selector: cssPath(el),
      tag: el.tagName.toLowerCase(),
      id: el.id || null,
      className: (el.getAttribute('class') || '').slice(0, 160),
      rect: rect(el),
      layout: pick(cs, LAYOUT),
    };
    if (detail === 'full') {
      s.visual = pick(cs, VISUAL);
      s.headings = [...el.querySelectorAll('h1,h2,h3')].filter(visible).slice(0, 4).map((h) => ({ tag: h.tagName.toLowerCase(), text: text(h).slice(0, 140) }));
      s.counts = {
        img: el.querySelectorAll('img,picture').length,
        svg: el.querySelectorAll('svg').length,
        a: el.querySelectorAll('a').length,
        button: el.querySelectorAll('button').length,
        video: el.querySelectorAll('video').length,
        canvas: el.querySelectorAll('canvas').length,
        form: el.querySelectorAll('form,input,textarea,select').length,
      };
    }
    return s;
  });

  const result = { doc, sections };
  if (detail !== 'full') return result;

  const abs = (u) => {
    try {
      return new URL(u, document.baseURI).href;
    } catch {
      return null;
    }
  };
  const sectionOf = (el) => sectionEls.findIndex((s) => s.contains(el));
  const m = (sel, attr = 'content') => document.querySelector(sel)?.getAttribute(attr) || null;

  // ---- meta
  result.meta = {
    url: location.href,
    title: document.title,
    lang: document.documentElement.lang || null,
    description: m('meta[name=description]'),
    themeColor: m('meta[name=theme-color]'),
    viewport: m('meta[name=viewport]'),
    canonical: m('link[rel=canonical]', 'href'),
    og: Object.fromEntries([...document.querySelectorAll('meta[property^="og:"],meta[name^="twitter:"]')].map((e) => [e.getAttribute('property') || e.getAttribute('name'), e.content])),
    icons: [...document.querySelectorAll('link[rel~=icon],link[rel=apple-touch-icon],link[rel=manifest]')].map((l) => ({ rel: l.rel, href: l.href, sizes: l.sizes?.value || null, type: l.type || null })),
    htmlClass: document.documentElement.className,
    htmlStyle: document.documentElement.getAttribute('style') || '',
    bodyClass: document.body.className,
  };

  // ---- technology hints
  const w = window;
  const tech = [];
  const has = (cond, name) => cond && tech.push(name);
  has(w.__NEXT_DATA__ || document.querySelector('#__next') || document.querySelector('script[src*="/_next/"]'), 'Next.js');
  has(w.__NUXT__ || w.$nuxt, 'Nuxt');
  has(document.querySelector('[data-framer-name],[data-framer-component-type]') || /framer/i.test(m('meta[name=generator]') || ''), 'Framer');
  has(document.documentElement.hasAttribute('data-wf-site') || document.querySelector('[data-wf-page]'), 'Webflow');
  const first = [...document.querySelectorAll('body *')].slice(0, 400);
  has(
    document.querySelector('astro-island,script[src*="/_astro/"],link[href*="/_astro/"]') ||
      first.some((e) => [...e.attributes].some((a) => a.name.startsWith('data-astro-cid'))),
    'Astro',
  );
  has(document.querySelector('.splide__track,.splide__list'), 'Splide');
  has(document.querySelector('.slick-slider'), 'Slick');
  has(document.querySelector('[ng-version]'), 'Angular');
  has(w.__SVELTEKIT_DATA__ || document.querySelector('[class*="svelte-"]'), 'Svelte');
  has(w.React || document.querySelector('[data-reactroot]'), 'React');
  has(document.querySelector('[data-v-app],[data-server-rendered]') || w.__VUE__, 'Vue');
  has(document.querySelector('link[href*="wp-content"],script[src*="wp-content"]'), 'WordPress');
  has(w.Shopify, 'Shopify');
  has(w.gsap, 'GSAP');
  has(w.ScrollTrigger, 'GSAP ScrollTrigger');
  has(w.Lenis || document.documentElement.classList.contains('lenis'), 'Lenis smooth scroll');
  has(w.locomotive || document.querySelector('[data-scroll-container]'), 'Locomotive Scroll');
  has(w.THREE, 'three.js');
  has(w.Swiper || document.querySelector('.swiper'), 'Swiper');
  has(w.jQuery, 'jQuery');
  has(w.Alpine, 'Alpine.js');
  has(w.lottie || document.querySelector('lottie-player,dotlottie-player'), 'Lottie');
  const classBlob = [...document.querySelectorAll('[class]')].slice(0, 400).map((e) => e.getAttribute('class')).join(' ');
  const utility = (classBlob.match(/(^|\s)(flex|grid|px-\d|py-\d|text-(xs|sm|base|lg|xl)|bg-\w+|rounded(-\w+)?|gap-\d)(\s|$)/g) || []).length;
  has(utility > 40, 'Tailwind-style utility classes');
  has(m('meta[name=generator]'), 'generator: ' + m('meta[name=generator]'));
  result.tech = tech;

  // ---- design tokens
  const bump = (map, key) => key && map.set(key, (map.get(key) || 0) + 1);
  const colors = new Map(), bgs = new Map(), radii = new Map(), shadows = new Map(), families = new Map(), sizes = new Map();
  const typo = {};
  const all = document.body.querySelectorAll('*');
  const n = Math.min(all.length, 5000);
  const transitions = new Map();
  const fixedSticky = [];
  const scrollTimeline = [];
  for (let i = 0; i < n; i++) {
    const el = all[i];
    if (SKIP.has(el.tagName) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (hasText) {
      bump(colors, cs.color);
      bump(families, cs.fontFamily);
      bump(sizes, cs.fontSize);
      const t = el.tagName.toLowerCase();
      if (/^(h[1-6]|p|a|button|li|label|span)$/.test(t)) {
        const key = [cs.fontFamily.split(',')[0].trim(), cs.fontSize, cs.fontWeight, cs.lineHeight, cs.letterSpacing, cs.color, cs.textTransform].join('|');
        const mp = (typo[t] ||= new Map());
        mp.set(key, (mp.get(key) || 0) + 1);
      }
    }
    if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)') bump(bgs, cs.backgroundColor);
    if (cs.borderRadius !== '0px') bump(radii, cs.borderRadius);
    if (cs.boxShadow !== 'none') bump(shadows, cs.boxShadow);
    if (cs.transitionDuration && cs.transitionDuration !== '0s') bump(transitions, cs.transitionProperty + ' | ' + cs.transitionDuration + ' | ' + cs.transitionTimingFunction);
    if ((cs.position === 'fixed' || cs.position === 'sticky') && fixedSticky.length < 30) {
      fixedSticky.push({ selector: cssPath(el), position: cs.position, top: cs.top, bottom: cs.bottom, zIndex: cs.zIndex, rect: rect(el), section: sectionOf(el) });
    }
    if (cs.animationTimeline && cs.animationTimeline !== 'auto' && scrollTimeline.length < 20) {
      scrollTimeline.push({ selector: cssPath(el), animationName: cs.animationName, animationTimeline: cs.animationTimeline, animationRange: cs.animationRange });
    }
  }
  const top = (map, k = 10) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([value, count]) => ({ value, count }));
  result.tokens = {
    textColors: top(colors),
    backgrounds: top(bgs),
    radii: top(radii),
    shadows: top(shadows, 6),
    fontFamilies: top(families, 6),
    fontSizes: top(sizes, 14),
    typography: Object.fromEntries(
      Object.entries(typo).map(([t, mp]) => [
        t,
        top(mp, 3).map(({ value, count }) => {
          const [fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, color, textTransform] = value.split('|');
          return { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, color, textTransform, count };
        }),
      ]),
    ),
  };
  const hcs = getComputedStyle(document.documentElement);
  const bcs = getComputedStyle(document.body);
  result.page = {
    htmlBackground: hcs.backgroundColor,
    bodyBackground: bcs.backgroundColor,
    bodyColor: bcs.color,
    bodyFont: bcs.fontFamily,
    bodyFontSize: bcs.fontSize,
    bodyLineHeight: bcs.lineHeight,
    scrollBehavior: hcs.scrollBehavior,
    scrollSnapType: hcs.scrollSnapType,
    bodyOverflow: bcs.overflow,
    colorScheme: hcs.colorScheme,
  };

  // ---- css variables, keyframes, stylesheets
  const vars = {};
  const keyframes = [];
  const walk = (rules) => {
    for (const r of rules) {
      if (r instanceof CSSKeyframesRule) {
        if (keyframes.length < 40) keyframes.push(r.cssText.slice(0, 1500));
      } else if (r.cssRules && !r.selectorText) {
        walk(r.cssRules);
      } else if (r.style && r.selectorText && /^(:root|html|body|\*|:host)\s*(,|$)/.test(r.selectorText.trim())) {
        for (let i = 0; i < r.style.length; i++) {
          const p = r.style[i];
          if (p.startsWith('--') && Object.keys(vars).length < 400) vars[p] = r.style.getPropertyValue(p).trim();
        }
      }
    }
  };
  const blockedSheets = [];
  for (const sheet of document.styleSheets) {
    try {
      walk(sheet.cssRules);
    } catch {
      if (sheet.href) blockedSheets.push(sheet.href);
    }
  }
  result.cssVars = vars;
  result.keyframes = keyframes;
  result.blockedSheets = blockedSheets;
  result.stylesheets = [...document.querySelectorAll('link[rel~=stylesheet]')].map((l) => l.href);
  result.styleTexts = [...document.querySelectorAll('style')].map((s) => (s.textContent || '').slice(0, 600000)).filter(Boolean);
  result.scripts = [...document.querySelectorAll('script[src]')].map((s) => s.src).slice(0, 60);
  result.baseURI = document.baseURI;
  result.fontsLoaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => ({ family: f.family.replace(/^['"]|['"]$/g, ''), weight: f.weight, style: f.style }));

  // ---- motion hints
  result.motion = {
    fixedSticky,
    scrollTimeline,
    transitions: top(transitions, 12),
    animations: (() => {
      const seen = new Set();
      const out = [];
      for (const a of document.getAnimations()) {
        const t = a.effect?.target;
        const timing = a.effect?.getTiming?.() || {};
        const name = a.animationName || a.transitionProperty || a.id || '(script)';
        const key = name + '|' + (t ? cssPath(t) : '');
        if (seen.has(key) || out.length >= 60) continue;
        seen.add(key);
        out.push({ kind: a.constructor.name, name, target: t ? cssPath(t) : null, duration: timing.duration, delay: timing.delay, iterations: timing.iterations, easing: timing.easing, playState: a.playState });
      }
      return out;
    })(),
    carousels: [...document.querySelectorAll('.swiper,.slick-slider,.splide,.embla,[class*=carousel],[class*=slider],[class*=marquee],[data-marquee]')].filter(visible).slice(0, 20).map(cssPath),
  };

  // ---- content outline (per section)
  const TEXTSEL = 'h1,h2,h3,h4,h5,h6,p,li,blockquote,figcaption,button,a,dt,dd,summary,label,th,td';
  result.content = sectionEls.map((sec, index) => {
    const items = [];
    let last = '';
    for (const el of sec.querySelectorAll(TEXTSEL)) {
      if (el.querySelector(TEXTSEL) || !visible(el)) continue;
      const t = text(el);
      if (!t || t === last) continue;
      last = t;
      const it = { tag: el.tagName.toLowerCase(), text: t.slice(0, 400) };
      if (el.tagName === 'A') it.href = el.href;
      items.push(it);
      if (items.length >= 120) break;
    }
    return { index, items };
  });

  // ---- links
  const linkSeen = new Set();
  result.links = [];
  for (const a of document.querySelectorAll('a[href]')) {
    const href = a.href;
    const key = href + '|' + text(a);
    if (linkSeen.has(key) || result.links.length >= 300) continue;
    linkSeen.add(key);
    result.links.push({ href, text: text(a).slice(0, 80), internal: new URL(href, location.href).origin === location.origin, section: sectionOf(a) });
  }

  // ---- asset references (images, backgrounds, video, svg)
  const refs = [];
  const addRef = (url, via, el) => {
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) return;
    const a = abs(url);
    if (a) refs.push({ url: a, via, selector: cssPath(el), section: sectionOf(el) });
  };
  result.images = [];
  for (const img of document.querySelectorAll('img')) {
    const r = img.getBoundingClientRect();
    const cs = getComputedStyle(img);
    const picture = img.closest('picture');
    result.images.push({
      src: img.currentSrc || img.src,
      alt: img.alt,
      srcset: img.getAttribute('srcset') || null,
      sizes: img.getAttribute('sizes') || null,
      picture: picture ? [...picture.querySelectorAll('source')].map((s) => ({ media: s.media || null, srcset: s.srcset, type: s.type || null })) : null,
      natural: [img.naturalWidth, img.naturalHeight],
      rendered: [Math.round(r.width), Math.round(r.height)],
      objectFit: cs.objectFit,
      objectPosition: cs.objectPosition,
      loading: img.loading,
      visible: visible(img),
      section: sectionOf(img),
      selector: cssPath(img),
    });
    addRef(img.currentSrc || img.src, 'img', img);
  }
  result.backgrounds = [];
  const nb = Math.min(all.length, 2500);
  for (let i = 0; i < nb; i++) {
    const el = all[i];
    if (SKIP.has(el.tagName)) continue;
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(el, pseudo);
      const bg = cs.backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) continue;
      for (const um of bg.matchAll(/url\(["']?(.*?)["']?\)/g)) {
        if (result.backgrounds.length >= 200) break;
        result.backgrounds.push({ url: abs(um[1]), selector: cssPath(el) + (pseudo || ''), size: cs.backgroundSize, position: cs.backgroundPosition, repeat: cs.backgroundRepeat, section: sectionOf(el) });
        addRef(um[1], 'background', el);
      }
    }
  }
  result.videos = [...document.querySelectorAll('video')].map((v) => {
    addRef(v.currentSrc || v.src, 'video', v);
    addRef(v.poster, 'poster', v);
    return {
      src: v.currentSrc || v.src || null,
      poster: v.poster || null,
      sources: [...v.querySelectorAll('source')].map((s) => ({ src: s.src, type: s.type })),
      autoplay: v.autoplay, loop: v.loop, muted: v.muted, playsInline: v.playsInline, controls: v.controls,
      rect: rect(v), section: sectionOf(v), selector: cssPath(v),
    };
  });
  result.canvases = [...document.querySelectorAll('canvas')].map((c) => ({ selector: cssPath(c), width: c.width, height: c.height, rect: rect(c), section: sectionOf(c) }));
  result.iframes = [...document.querySelectorAll('iframe')].map((f) => ({ src: f.src, rect: rect(f), section: sectionOf(f) }));

  const svgSeen = new Set();
  result.svgs = [];
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.parentElement?.closest('svg') || result.svgs.length >= 120) continue;
    const clone = svg.cloneNode(true);
    let usesSprite = false;
    for (const u of clone.querySelectorAll('use')) {
      const href = u.getAttribute('href') || u.getAttribute('xlink:href') || '';
      if (href.startsWith('#')) {
        const target = document.getElementById(href.slice(1));
        if (target) {
          usesSprite = true;
          let defs = clone.querySelector('defs');
          if (!defs) {
            defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
            clone.insertBefore(defs, clone.firstChild);
          }
          defs.appendChild(target.cloneNode(true));
        }
      }
    }
    if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const markup = clone.outerHTML.slice(0, 40000);
    if (svgSeen.has(markup)) continue;
    svgSeen.add(markup);
    const r = svg.getBoundingClientRect();
    result.svgs.push({ markup, usesSprite, rendered: [Math.round(r.width), Math.round(r.height)], insideLink: !!svg.closest('a'), insideButton: !!svg.closest('button'), section: sectionOf(svg), selector: cssPath(svg) });
  }
  for (const u of document.querySelectorAll('use')) {
    const href = u.getAttribute('href') || u.getAttribute('xlink:href') || '';
    if (href && !href.startsWith('#') && href.includes('#')) addRef(href.split('#')[0], 'svg-sprite', u);
  }
  result.assetRefs = refs;

  // ---- stateful widgets worth exercising by hand
  result.interactiveHints = [];
  for (const el of document.querySelectorAll('[aria-expanded],[role=tab],[role=tablist],[aria-haspopup],details,dialog,[role=dialog],[role=menu],[role=combobox],form,input,select,textarea')) {
    if (result.interactiveHints.length >= 80) break;
    if (!visible(el) && el.tagName !== 'DIALOG') continue;
    result.interactiveHints.push({ selector: cssPath(el), tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), expanded: el.getAttribute('aria-expanded'), controls: el.getAttribute('aria-controls'), type: el.type || null, text: text(el).slice(0, 60), section: sectionOf(el) });
  }
  return result;
}
