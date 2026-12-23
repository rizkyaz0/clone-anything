import { chromium } from 'playwright-core';

/**
 * Launch a real Chrome/Edge that is already installed (no browser download).
 * Override with CLONE_KIT_BROWSER=/path/to/chrome-or-chromium.
 */
export async function launch() {
  const exe = process.env.CLONE_KIT_BROWSER;
  const attempts = exe ? [{ executablePath: exe }] : [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
  let last;
  for (const opts of attempts) {
    try {
      return await chromium.launch({ headless: true, ...opts });
    } catch (e) {
      last = e;
    }
  }
  throw new Error(
    'Could not launch a browser. Install Google Chrome, or set CLONE_KIT_BROWSER=/path/to/chrome.\n' + (last?.message ?? ''),
  );
}

export function contextOptions(width) {
  const mobile = width <= 480;
  return {
    viewport: { width, height: mobile ? 844 : width >= 1200 ? 900 : 1024 },
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'en-US',
  };
}

/** Wait for network + fonts to go quiet. */
export async function settle(page, extra = 800) {
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(extra);
}

/**
 * Scroll with real wheel input (not window.scrollTo) so smooth-scroll libraries,
 * lazy loaders and scroll-triggered animations behave like they do for a visitor.
 * Calls onStep(stepIndex, scrollY) after each step. Returns final scrollY.
 */
export async function scrollThrough(page, { step = 0.8, pause = 220, max = 80, onStep } = {}) {
  const { width, height } = page.viewportSize();
  await page.mouse.move(width / 2, height / 2);
  let last = -1;
  let stuck = 0;
  for (let i = 0; i < max; i++) {
    await page.mouse.wheel(0, Math.round(height * step));
    await page.waitForTimeout(pause);
    const y = await page.evaluate(() => Math.round(window.scrollY));
    if (onStep) await onStep(i, y);
    if (y === last) {
      if (++stuck >= 2) break;
    } else stuck = 0;
    last = y;
  }
  await page.waitForTimeout(400);
  return last;
}

/** Wait until window.scrollY stops changing (smooth-scroll libraries keep gliding after the wheel stops). */
async function settledY(page, max = 40) {
  let last = -1;
  let stable = 0;
  for (let i = 0; i < max; i++) {
    const y = await page.evaluate(() => window.scrollY);
    if (Math.abs(y - last) < 0.5) {
      if (++stable >= 3) return y;
    } else stable = 0;
    last = y;
    await page.waitForTimeout(40);
  }
  return last;
}

/**
 * Scroll to an absolute Y using wheel input. After every wheel event it waits for the scroll position to settle
 * before measuring the remaining distance, so smooth-scroll libraries (Lenis etc.) cannot make it overshoot.
 */
export async function scrollToY(page, y) {
  for (let i = 0; i < 60; i++) {
    const cur = await settledY(page);
    const d = y - cur;
    if (Math.abs(d) <= 2) break;
    await page.mouse.wheel(0, Math.max(-700, Math.min(700, d)));
    await page.waitForTimeout(60);
  }
  const cur = await settledY(page);
  if (Math.abs(y - cur) > 8) {
    await page.evaluate((t) => window.scrollTo({ top: t, behavior: 'instant' }), y);
    await settledY(page, 12);
  }
  await page.waitForTimeout(250);
}
