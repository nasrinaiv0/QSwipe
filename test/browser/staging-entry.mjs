// Preview builds (VITE_QSWIPE_STAGING_ENTRY=true) add entry links to the staging workspace. They must fit the app
// shell at every width: no horizontal scroll at 320px, a whole icon button in the sidebar's icon rail, and a named,
// touch-sized link everywhere. Run after `VITE_QSWIPE_STAGING_ENTRY=true npm run build`.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(`${process.env.QSWIPE_BROWSER_PACKAGE}/node_modules/playwright`);
const origin = 'http://127.0.0.1:4177';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4177', '--strictPort'], { stdio: 'inherit' });
let browser;

try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.QSWIPE_CHROME, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  assert.equal(await page.locator('.signin-card a[href="/staging/"]').count(), 1, 'a flag build offers staging on the sign-in screen');
  await page.locator('#si-name').fill('Alex Rivera');
  await page.locator('#si-pass').fill('fictional-pass');
  await page.locator('#si-pass2').fill('fictional-pass');
  await page.locator('form[data-submit=signin-submit] button[type=submit]').click();
  await page.locator('#ws-name').fill('Orion Team');
  await page.locator('#owner-name').fill('Alex Rivera');
  await page.locator('#owner-level').selectOption('3');
  await page.locator('#create-form button[type=submit]').click();
  await page.locator('.engage-summary').waitFor();

  const measure = () => page.evaluate(() => {
    const box = el => { if (!el || getComputedStyle(el).display === 'none') return null; const r = el.getBoundingClientRect(); return r.width ? { left: r.left, right: r.right, width: r.width, height: r.height } : null; };
    const top = document.querySelector('.secure-entry'), side = document.querySelector('.staging-link');
    const sideLabel = side?.querySelector('span');
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      actionsRight: document.querySelector('.top-actions')?.getBoundingClientRect().right ?? 0,
      top: box(top), side: box(side),
      sideClipped: !!side && !!sideLabel && getComputedStyle(sideLabel).display !== 'none' && side.scrollWidth > side.clientWidth + 1,
      topName: top?.getAttribute('aria-label') ?? '', sideName: side?.getAttribute('aria-label') ?? '',
    };
  });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.waitForTimeout(150);
    const m = await measure();
    assert.ok(m.overflow <= 0, `${width}px: no horizontal scroll (${m.overflow}px over)`);
    assert.ok(m.actionsRight <= width + 0.5, `${width}px: top bar actions stay on screen`);
    assert.ok(m.top, `${width}px: the top bar has a staging entry`);
    assert.ok(m.top.height >= 36, `${width}px: the top bar entry is button-sized (${m.top.height}px)`);
    assert.match(m.topName, /staging/i);
    if (width > 760) {
      assert.ok(m.side, `${width}px: the sidebar has a staging entry`);
      assert.equal(m.sideClipped, false, `${width}px: the sidebar entry's label is not cut off`);
      assert.match(m.sideName, /staging/i);
      if (width <= 1180) assert.ok(m.side.width >= 44 && m.side.height >= 44, `${width}px: the rail entry is a 44px icon button`);
    }
  }
  assert.deepEqual(errors, []);
  console.log('Staging entry browser passed: preview-build links fit the app shell at 320, 390, 768 and 1280px.');
} finally {
  await browser?.close();
  server.kill();
}
