// Keyboard and screen-reader acceptance for the games: Enter on a focused answer or link does what it says (page
// shortcuts must not steal it), arrow keys move through radio groups, a finished run moves focus to its results, and
// memory cards that turn back over stop announcing their symbol. (The page clock is faked, so waits use locators,
// not waitForFunction, whose polling would run on the frozen clock.)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(`${process.env.QSWIPE_BROWSER_PACKAGE}/node_modules/playwright`);
const origin = 'http://127.0.0.1:4176';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4176', '--strictPort'], { stdio: 'inherit' });
let browser;

try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then(r => r.ok, () => false)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.QSWIPE_CHROME, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.install();
  await page.goto(origin);
  await page.locator('#si-name').waitFor();
  // A default (production) build carries no links to the staging workspace, which production disables by design.
  assert.equal(await page.locator('a[href="/staging/"]').count(), 0, 'no staging entry on the sign-in screen');
  await page.locator('#si-name').fill('Alex Rivera');
  await page.locator('#si-pass').fill('fictional-pass');
  await page.locator('#si-pass2').fill('fictional-pass');
  await page.locator('form[data-submit=signin-submit] button[type=submit]').click();
  await page.locator('#ws-name').fill('Orion Team');
  await page.locator('#owner-name').fill('Alex Rivera');
  await page.locator('#owner-level').selectOption('3');
  await page.locator('#create-form button[type=submit]').click();
  await page.locator('.engage-summary').waitFor();
  assert.equal(await page.locator('a[href="/staging/"]').count(), 0, 'no staging entry in the app shell');
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('qswipe-v3')); d.settings.sound = false; localStorage.setItem('qswipe-v3', JSON.stringify(d)); });
  const focused = () => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}.${[...a.classList].join('.')}` : ''; });

  /* Quiz: Enter on a focused answer answers it; Enter on the back link leaves the game. */
  await page.goto(`${origin}/#/play/math`);
  await page.locator('[data-action=qz-start]').click();
  const option = page.locator('.options .option').nth(2);
  await option.focus();
  await page.keyboard.press('Enter');
  await page.locator('.options .option.correct').waitFor();
  assert.ok(await page.locator('.options .option.wrong, .options .option.correct').count() >= 1, 'Enter on a focused option answers it');
  const back = page.locator('main a.back-link');
  await back.focus();
  await page.keyboard.press('Enter');
  await page.clock.runFor(500);
  assert.equal(await page.evaluate(() => location.hash), '#/play', 'Enter on the back link opens the games list');

  /* Radio groups: arrow keys move the selection (racer paint). */
  await page.goto(`${origin}/#/play/racer`);
  const paint = page.locator('.rc-colors [role=radio]');
  await paint.first().click();
  await paint.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await paint.nth(1).getAttribute('aria-checked'), 'true', 'ArrowRight selects the next paint');
  assert.equal(await paint.nth(1).evaluate(el => el === document.activeElement), true, 'focus follows the selection');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await paint.first().getAttribute('aria-checked'), 'true', 'ArrowLeft goes back');
  const box = await paint.first().boundingBox();
  assert.ok(box.width >= 36, 'paint swatches are at least 36px (44px with their touch pad)');

  /* Classic typing: when the clock runs out, focus lands on the results instead of the page body. */
  await page.goto(`${origin}/#/play/type`);
  await page.locator('[data-action=tr-start]').click();
  await page.clock.runFor(1500);
  await page.locator('.tr-text.live').waitFor();
  await page.keyboard.type('the ');
  await page.clock.runFor(61000);
  await page.locator('.tr-results').waitFor();
  assert.equal(await focused(), 'div.tr-results', 'results take focus after the run');

  /* Memory: a missed pair turns back over and its labels go back to "face down". */
  await page.goto(`${origin}/#/play/memory`);
  await page.locator('[data-action=mm-start]').click();
  const symbols = await page.evaluate(() => [...document.querySelectorAll('.mm-card')].map(c => c.querySelector('.mm-front')?.innerHTML ?? ''));
  const a = 0, b = symbols.findIndex((s, i) => i > 0 && s !== symbols[0]);
  await page.locator(`.mm-card[data-i="${a}"]`).click();
  await page.locator(`.mm-card[data-i="${b}"]`).click();
  assert.doesNotMatch(await page.locator(`.mm-card[data-i="${a}"]`).getAttribute('aria-label'), /face down/, 'a flipped card names its symbol');
  await page.clock.runFor(2500);
  await page.locator('.mm-card.up').first().waitFor({ state: 'detached' });
  assert.equal(await page.locator(`.mm-card[data-i="${a}"]`).getAttribute('aria-label'), `Card ${a + 1}, face down`);
  assert.equal(await page.locator(`.mm-card[data-i="${b}"]`).getAttribute('aria-label'), `Card ${b + 1}, face down`);
  assert.equal(await page.locator('.mm-board').getAttribute('role'), 'group');

  assert.deepEqual(errors, []);
  console.log('Game accessibility browser passed: Enter on answers and links, radio arrow keys, results focus, memory labels, no staging links in a default build.');
} finally {
  await browser?.close();
  server.kill();
}
